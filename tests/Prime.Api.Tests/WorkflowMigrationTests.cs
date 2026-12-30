using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Prime.Api.Data;
using Prime.Api.Migrations;
using Prime.Api.Models;

namespace Prime.Api.Tests;

public sealed class WorkflowMigrationTests : IDisposable
{
    private readonly SqliteConnection _connection;
    private readonly PrimeDbContext _db;
    private readonly int _clientId;

    public WorkflowMigrationTests()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        _connection.Open();
        _db = new PrimeDbContext(new DbContextOptionsBuilder<PrimeDbContext>()
            .UseSqlite(_connection)
            .Options);
        _db.Database.EnsureCreated();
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
        string requestStatus,
        string workflowStatus,
        DateTime? completedAt = null,
        DateTime? cancelledAt = null,
        DateTime? archivedAt = null)
    {
        var requisition = new PurchaseRequisition
        {
            Identifier = $"TT-03-{_db.PurchaseRequisitions.Count() + 1:D4}",
            ExternalRef = "REF-1",
            ClientId = _clientId,
            SectorCode = "03",
            Title = "Request",
            DueDate = new DateTime(2026, 12, 30, 0, 0, 0, DateTimeKind.Utc),
            RequestStatus = requestStatus,
            Status = workflowStatus,
            CompletedAt = completedAt,
            CancelledAt = cancelledAt,
            ArchivedAt = archivedAt,
            UpdatedAt = new DateTime(2026, 10, 1, 0, 0, 0, DateTimeKind.Utc),
        };
        _db.PurchaseRequisitions.Add(requisition);
        await _db.SaveChangesAsync();
        return requisition;
    }

    private async Task AddPartResponseAsync(
        int requisitionId,
        OfferPartType partType,
        ClientResponseStatus status,
        DateTime submittedAt)
    {
        var round = new ClientResponseRound
        {
            RequisitionId = requisitionId,
            Status = nameof(ClientResponseStatus.Pending),
            SubmittedAt = submittedAt,
            Responses =
            {
                new ClientPartResponse
                {
                    PartType = partType.ToString(),
                    Status = status.ToString(),
                },
            },
        };
        _db.ClientResponseRounds.Add(round);
        await _db.SaveChangesAsync();
    }

    [Fact]
    public async Task MigrationConvertsArchivedRowsAndLegacyCompletedApprovedRowsIdempotently()
    {
        var archivedAt = new DateTime(2026, 11, 1, 0, 0, 0, DateTimeKind.Utc);
        var archivedApproved = await SeedAsync(
            "Cancelled", "Archived", archivedAt: archivedAt);
        await AddPartResponseAsync(
            archivedApproved.Id, OfferPartType.Technical,
            ClientResponseStatus.Approved, new DateTime(2026, 10, 1, 0, 0, 0, DateTimeKind.Utc));
        await AddPartResponseAsync(
            archivedApproved.Id, OfferPartType.Financial,
            ClientResponseStatus.Approved, new DateTime(2026, 10, 2, 0, 0, 0, DateTimeKind.Utc));

        var archivedNotApproved = await SeedAsync(
            "Completed", "Archived", archivedAt: archivedAt);
        await AddPartResponseAsync(
            archivedNotApproved.Id, OfferPartType.Technical,
            ClientResponseStatus.Approved, new DateTime(2026, 10, 1, 0, 0, 0, DateTimeKind.Utc));
        await AddPartResponseAsync(
            archivedNotApproved.Id, OfferPartType.Financial,
            ClientResponseStatus.Pending, new DateTime(2026, 10, 2, 0, 0, 0, DateTimeKind.Utc));

        var legacyCompletedApproved = await SeedAsync(
            "Completed", "SentToClient",
            completedAt: new DateTime(2026, 10, 3, 0, 0, 0, DateTimeKind.Utc));
        await AddPartResponseAsync(
            legacyCompletedApproved.Id, OfferPartType.Technical,
            ClientResponseStatus.Approved, new DateTime(2026, 10, 1, 0, 0, 0, DateTimeKind.Utc));
        await AddPartResponseAsync(
            legacyCompletedApproved.Id, OfferPartType.Financial,
            ClientResponseStatus.Approved, new DateTime(2026, 10, 2, 0, 0, 0, DateTimeKind.Utc));

        var legacyCompletedRejected = await SeedAsync(
            "Completed", "SentToClient",
            completedAt: new DateTime(2026, 10, 3, 0, 0, 0, DateTimeKind.Utc));
        await AddPartResponseAsync(
            legacyCompletedRejected.Id, OfferPartType.Technical,
            ClientResponseStatus.Rejected, new DateTime(2026, 10, 1, 0, 0, 0, DateTimeKind.Utc));
        await AddPartResponseAsync(
            legacyCompletedRejected.Id, OfferPartType.Financial,
            ClientResponseStatus.Approved, new DateTime(2026, 10, 2, 0, 0, 0, DateTimeKind.Utc));

        var activeInReview = await SeedAsync("Active", "InReview");
        var cancelled = await SeedAsync(
            "Cancelled", "InProgress",
            cancelledAt: new DateTime(2026, 10, 3, 0, 0, 0, DateTimeKind.Utc));
        var legacyCompletedNoParts = await SeedAsync(
            "Completed", "SentToClient",
            completedAt: new DateTime(2026, 10, 3, 0, 0, 0, DateTimeKind.Utc));

        await _db.Database.ExecuteSqlRawAsync(PostClientApprovalWorkflow.UpSql);
        await _db.Database.ExecuteSqlRawAsync(PostClientApprovalWorkflow.UpSql);

        _db.ChangeTracker.Clear();
        var rows = await _db.PurchaseRequisitions
            .OrderBy(requisition => requisition.Id)
            .ToListAsync();

        Assert.Equal(nameof(RequestStatus.Archived), rows[0].RequestStatus);
        Assert.Equal(nameof(WorkflowStatus.Supplied), rows[0].Status);
        Assert.Equal(archivedAt, rows[0].ArchivedAt);

        Assert.Equal(nameof(RequestStatus.Archived), rows[1].RequestStatus);
        Assert.Equal(nameof(WorkflowStatus.SentToClient), rows[1].Status);
        Assert.Equal(archivedAt, rows[1].ArchivedAt);

        Assert.Equal(nameof(RequestStatus.Completed), rows[2].RequestStatus);
        Assert.Equal(nameof(WorkflowStatus.Supplied), rows[2].Status);
        Assert.Equal(
            new DateTime(2026, 10, 3, 0, 0, 0, DateTimeKind.Utc),
            rows[2].CompletedAt);

        Assert.Equal(nameof(WorkflowStatus.SentToClient), rows[3].Status);
        Assert.Equal(nameof(RequestStatus.Active), rows[4].RequestStatus);
        Assert.Equal(nameof(WorkflowStatus.InReview), rows[4].Status);
        Assert.Equal(nameof(RequestStatus.Cancelled), rows[5].RequestStatus);
        Assert.Equal(nameof(WorkflowStatus.InProgress), rows[5].Status);
        Assert.Equal(nameof(WorkflowStatus.SentToClient), rows[6].Status);
    }
}
