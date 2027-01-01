using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using Prime.Api.Controllers;
using Prime.Api.Data;
using Prime.Api.DTOs;
using Prime.Api.Models;
using Prime.Api.Services;

namespace Prime.Api.Tests;

public sealed class AdminControllerTests : IDisposable
{
    private readonly SqliteConnection _connection;
    private readonly PrimeDbContext _db;
    private readonly AdminController _controller;

    public AdminControllerTests()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        _connection.Open();
        var options = new DbContextOptionsBuilder<PrimeDbContext>()
            .UseSqlite(_connection)
            .Options;
        _db = new PrimeDbContext(options);
        _db.Database.EnsureCreated();

        var loggerFactory = new LoggerFactory();
        var logger = loggerFactory.CreateLogger<AdminController>();
        _controller = new AdminController(
            _db,
            new DatabaseBackupService(_db, loggerFactory.CreateLogger<DatabaseBackupService>()),
            logger,
            new ConfigurationBuilder().Build())
        {
            ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext
                {
                    User = new ClaimsPrincipal(new ClaimsIdentity(
                        new[] { new Claim(ClaimTypes.Role, "Admin") },
                        "test"))
                }
            }
        };
    }

    [Fact]
    public async Task GetSystemHealth_ReturnsTableCountsFromSingleRawAggregate()
    {
        var result = await _controller.GetSystemHealth();

        var health = Assert.IsType<SystemHealthDto>(
            Assert.IsType<OkObjectResult>(result.Result).Value);
        Assert.Equal(0, health.TableCounts.Users);
        Assert.Equal(0, health.TableCounts.ActiveUsers);
        Assert.Equal(0, health.TableCounts.Clients);
        Assert.Equal(0, health.TableCounts.Requisitions);
        Assert.Equal(0, health.TableCounts.RequisitionSequences);
        Assert.Equal(0, health.TableCounts.RolePermissions);
        Assert.Equal(0, health.TableCounts.UserPermissions);
        Assert.Equal(0, health.TableCounts.BackupRecords);
        Assert.Equal("PostgreSQL", health.DatabaseProvider);
    }

    [Fact]
    public async Task GetSystemHealth_ReportsNeonProviderFromConnectionHost()
    {
        var loggerFactory = new LoggerFactory();
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["DATABASE_URL"] =
                    "postgresql://user:secret@ep-cool.us-east-1.aws.neon.tech/neondb"
            })
            .Build();
        var controller = new AdminController(
            _db,
            new DatabaseBackupService(
                _db,
                loggerFactory.CreateLogger<DatabaseBackupService>()),
            loggerFactory.CreateLogger<AdminController>(),
            configuration);

        var result = await controller.GetSystemHealth();

        var health = Assert.IsType<SystemHealthDto>(
            Assert.IsType<OkObjectResult>(result.Result).Value);
        Assert.Equal("Neon PostgreSQL", health.DatabaseProvider);
    }

    [Fact]
    public async Task GetSystemHealth_CountsPermissionAndBackupRecords()
    {
        var user = new AppUser
        {
            Username = "admin",
            DisplayName = "Admin",
            PasswordHash = "hash",
            Role = "Admin",
            IsActive = true
        };
        var permission = new Permission
        {
            Key = "admin:test",
            Description = "Test permission",
            Category = "Admin"
        };
        _db.Users.Add(user);
        _db.Permissions.Add(permission);
        _db.RequisitionSequences.Add(new RequisitionSequence
        {
            SectorCode = "GEN",
            CurrentValue = 1
        });
        _db.RolePermissions.Add(new RolePermission { Role = "Admin", Permission = permission });
        _db.UserPermissions.Add(new UserPermission { User = user, Permission = permission });
        _db.DatabaseBackupRecords.Add(new DatabaseBackupRecord
        {
            CreatedBy = user,
            Notes = "Manual backup",
            FileSize = 128
        });
        await _db.SaveChangesAsync();

        var result = await _controller.GetSystemHealth();

        var health = Assert.IsType<SystemHealthDto>(
            Assert.IsType<OkObjectResult>(result.Result).Value);
        Assert.Equal(1, health.TableCounts.Users);
        Assert.Equal(1, health.TableCounts.ActiveUsers);
        Assert.Equal(0, health.TableCounts.RequisitionSequences);
        Assert.Equal(1, health.TableCounts.RolePermissions);
        Assert.Equal(1, health.TableCounts.UserPermissions);
        Assert.Equal(1, health.TableCounts.BackupRecords);
    }

    [Fact]
    public async Task GetSystemHealth_DoesNotExposeRequisitionDerivedCounts()
    {
        var client = new Client { Name = "Plant", CompanyName = "Company" };
        _db.Clients.Add(client);
        await _db.SaveChangesAsync();
        var requisition = new PurchaseRequisition
        {
            Identifier = "PL-03-00001",
            ExternalRef = "REF-1",
            ClientId = client.Id,
            SectorCode = "03",
            Title = "Requisition",
            DueDate = DateTime.UtcNow.AddDays(5),
        };
        _db.PurchaseRequisitions.Add(requisition);
        await _db.SaveChangesAsync();
        _db.RequisitionAttachments.Add(new RequisitionAttachment
        {
            RequisitionId = requisition.Id,
            FileName = "file.pdf",
            StoredFileName = "stored.pdf",
            ContentType = "application/pdf",
            SizeBytes = 10,
        });
        _db.RequisitionAuditLogs.Add(new RequisitionAuditLog
        {
            RequisitionId = requisition.Id,
            Action = "Created",
            CreatedAt = DateTime.UtcNow,
        });
        _db.ClientResponseRounds.Add(new ClientResponseRound
        {
            RequisitionId = requisition.Id,
            Status = nameof(ClientResponseStatus.Pending),
            SubmittedAt = DateTime.UtcNow,
        });
        _db.RequisitionSequences.Add(new RequisitionSequence
        {
            SectorCode = "PL",
            CurrentValue = 1,
        });
        await _db.SaveChangesAsync();

        var result = await _controller.GetSystemHealth();

        var health = Assert.IsType<SystemHealthDto>(
            Assert.IsType<OkObjectResult>(result.Result).Value);
        Assert.Equal(0, health.TableCounts.Requisitions);
        Assert.Equal(0, health.TableCounts.Attachments);
        Assert.Equal(0, health.TableCounts.AuditLogs);
        Assert.Equal(0, health.TableCounts.ClientResponseRounds);
        Assert.Equal(0, health.TableCounts.RequisitionSequences);
    }

    [Fact]
    public async Task ExportBackup_ReturnsJsonAndAddsHistoryRecord()
    {
        _db.Notifications.Add(new Notification
        {
            Type = "Test",
            Title = "Backup test",
            Message = "Backup contents must include notifications.",
            DedupKey = "backup-test"
        });
        await _db.SaveChangesAsync();

        var result = await _controller.ExportBackup();

        var file = Assert.IsType<FileStreamResult>(result);
        Assert.Equal("application/json", file.ContentType);
        Assert.EndsWith(".json", file.FileDownloadName);

        using var document = await JsonDocument.ParseAsync(file.FileStream);
        var counts = document.RootElement.GetProperty("tableCounts");
        Assert.Equal(1, counts.GetProperty("Notifications").GetInt32());
        Assert.Equal(0, counts.GetProperty("DatabaseBackupRecords").GetInt32());
        Assert.Equal(
            1,
            document.RootElement.GetProperty("tables")
                .GetProperty("Notifications")
                .GetArrayLength());

        var historyResult = await _controller.GetBackupHistory();
        var history = Assert.IsType<BackupHistoryResponseDto>(
            Assert.IsType<OkObjectResult>(historyResult.Result).Value);
        var record = Assert.Single(history.Items);
        Assert.Equal(file.FileStream.Length, record.FileSize);
        Assert.Equal("نسخة احتياطية لبيانات النظام بصيغة JSON", record.Notes);
    }

    [Fact]
    public async Task ExportBackup_IncludesOfferDrafts()
    {
        var client = new Client { Name = "Plant", CompanyName = "Company" };
        _db.Clients.Add(client);
        await _db.SaveChangesAsync();
        var requisition = new PurchaseRequisition
        {
            Identifier = "PL-03-00001",
            ExternalRef = "REF-1",
            ClientId = client.Id,
            SectorCode = "03",
            Title = "Requisition",
            DueDate = DateTime.UtcNow.AddDays(5),
        };
        _db.PurchaseRequisitions.Add(requisition);
        await _db.SaveChangesAsync();
        _db.OfferDrafts.Add(new OfferDraft
        {
            RequisitionId = requisition.Id,
            PartType = nameof(OfferPartType.Technical),
            Notes = "Draft technical notes",
        });
        await _db.SaveChangesAsync();

        var result = await _controller.ExportBackup();

        var file = Assert.IsType<FileStreamResult>(result);
        using var document = await JsonDocument.ParseAsync(file.FileStream);
        Assert.Equal(
            1,
            document.RootElement.GetProperty("tableCounts").GetProperty("OfferDrafts").GetInt32());
        var drafts = document.RootElement.GetProperty("tables").GetProperty("OfferDrafts");
        Assert.Equal(1, drafts.GetArrayLength());
        var draft = drafts[0];
        Assert.Equal(requisition.Id, draft.GetProperty("RequisitionId").GetInt32());
        Assert.Equal(nameof(OfferPartType.Technical), draft.GetProperty("PartType").GetString());
        Assert.Equal("Draft technical notes", draft.GetProperty("Notes").GetString());
    }

    public void Dispose()
    {
        _db.Dispose();
        _connection.Dispose();
    }
}
