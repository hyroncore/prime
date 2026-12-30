using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Prime.Api.Data;
using Prime.Api.Models;
using Prime.Api.Services;

namespace Prime.Api.Tests;

public sealed class ArchivalServiceTests : IDisposable
{
    private readonly SqliteConnection _connection;
    private readonly PrimeDbContext _db;
    private readonly DateTime _now = new(2026, 12, 30, 2, 0, 0, DateTimeKind.Utc);
    private readonly int _clientId;

    public ArchivalServiceTests()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        _connection.Open();
        _db = new PrimeDbContext(new DbContextOptionsBuilder<PrimeDbContext>()
            .UseSqlite(_connection)
            .Options);
        _db.Database.EnsureCreated();
        _db.Users.AddRange(
            new AppUser
            {
                Id = 1,
                Username = "owner",
                DisplayName = "Owner",
                Role = UserRoles.User,
                PasswordHash = "dummy",
                IsActive = true,
                ManagerId = 2,
            },
            new AppUser
            {
                Id = 2,
                Username = "manager",
                DisplayName = "Manager",
                Role = UserRoles.Manager,
                PasswordHash = "dummy",
                IsActive = true,
            });
        var client = new Client { Name = "Client", CompanyName = "Company" };
        _db.Clients.Add(client);
        _db.SaveChanges();
        _clientId = client.Id;
    }

    public void Dispose()
    {
        _db.Dispose();
        _connection.Dispose();
    }

    private async Task<PurchaseRequisition> SeedAsync(
        RequestStatus requestStatus,
        WorkflowStatus workflowStatus,
        DateTime? completedAt = null,
        DateTime? cancelledAt = null,
        DateTime? updatedAt = null,
        DateTime? archivedAt = null)
    {
        var requisition = new PurchaseRequisition
        {
            Identifier = $"TT-03-{_db.PurchaseRequisitions.Count() + 1:D4}",
            ExternalRef = "REF-1",
            ClientId = _clientId,
            SectorCode = "03",
            Title = "Request",
            DueDate = _now.AddDays(5),
            RequestStatus = requestStatus.ToString(),
            Status = workflowStatus.ToString(),
            CreatedById = 1,
            CompletedAt = completedAt,
            CancelledAt = cancelledAt,
            UpdatedAt = updatedAt ?? _now,
            ArchivedAt = archivedAt,
        };
        _db.PurchaseRequisitions.Add(requisition);
        await _db.SaveChangesAsync();
        return requisition;
    }

    [Fact]
    public async Task ArchivesCompletedAndCancelledRowsOlderThanSixtyDaysAndPreservesWorkflowStatus()
    {
        var completedRecent = await SeedAsync(
            RequestStatus.Completed, WorkflowStatus.Supplied, completedAt: _now.AddDays(-59));
        var completedOld = await SeedAsync(
            RequestStatus.Completed, WorkflowStatus.Supplied, completedAt: _now.AddDays(-61));
        var cancelledOld = await SeedAsync(
            RequestStatus.Cancelled, WorkflowStatus.InProgress, cancelledAt: _now.AddDays(-61));
        var fallbackOld = await SeedAsync(
            RequestStatus.Completed, WorkflowStatus.SentToClient,
            completedAt: null, updatedAt: _now.AddDays(-61));
        var cancelledFallbackOld = await SeedAsync(
            RequestStatus.Cancelled, WorkflowStatus.InReview,
            cancelledAt: null, updatedAt: _now.AddDays(-61));

        var archivedCount = await ArchivalService.ArchiveOldRecordsAsync(
            _db, _now, notificationsEnabled: true);

        Assert.Equal(4, archivedCount);
        _db.ChangeTracker.Clear();
        var rows = await _db.PurchaseRequisitions
            .OrderBy(requisition => requisition.Id)
            .ToListAsync();
        Assert.Equal(nameof(RequestStatus.Completed), rows[0].RequestStatus);
        Assert.Null(rows[0].ArchivedAt);
        Assert.Equal(nameof(RequestStatus.Archived), rows[1].RequestStatus);
        Assert.Equal(nameof(WorkflowStatus.Supplied), rows[1].Status);
        Assert.Equal(_now, rows[1].ArchivedAt);
        Assert.Equal(nameof(RequestStatus.Archived), rows[2].RequestStatus);
        Assert.Equal(nameof(WorkflowStatus.InProgress), rows[2].Status);
        Assert.Equal(nameof(RequestStatus.Archived), rows[3].RequestStatus);
        Assert.Equal(nameof(WorkflowStatus.SentToClient), rows[3].Status);
        Assert.Equal(nameof(RequestStatus.Archived), rows[4].RequestStatus);
        Assert.Equal(nameof(WorkflowStatus.InReview), rows[4].Status);
        Assert.Equal(
            8,
            await _db.Notifications.CountAsync(notification =>
                notification.Type == NotificationTypes.RequestArchived));
        Assert.Contains(await _db.Notifications.ToListAsync(), notification =>
            notification.DedupKey == $"RequestArchived:{rows[1].Id}:1");
    }
}
