using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Prime.Api.Controllers;
using Prime.Api.Data;
using Prime.Api.Models;
using Prime.Api.Services;

namespace Prime.Api.Tests;

public sealed class AttachmentsStorageTests : IDisposable
{
    private readonly string _contentRoot;
    private readonly string _storageRoot;
    private readonly SqliteConnection _connection;
    private readonly PrimeDbContext _db;
    private readonly LocalFileStorage _storage;
    private readonly PurchaseRequisition _requisition;

    public AttachmentsStorageTests()
    {
        _contentRoot = Path.Combine(Path.GetTempPath(), $"prime-attachment-tests-{Guid.NewGuid():N}");
        _storageRoot = Path.Combine(_contentRoot, "uploads");
        _storage = new LocalFileStorage(_storageRoot);
        _connection = new SqliteConnection("Data Source=:memory:");
        _connection.Open();
        _db = new PrimeDbContext(new DbContextOptionsBuilder<PrimeDbContext>()
            .UseSqlite(_connection)
            .Options);
        _db.Database.EnsureCreated();

        var user = new AppUser
        {
            Id = 1,
            Username = "owner",
            DisplayName = "Owner",
            Role = UserRoles.User,
            PasswordHash = "dummy",
            IsActive = true,
        };
        var client = new Client { Name = "عميل", CompanyName = "جهة" };
        _db.Users.Add(user);
        _db.Clients.Add(client);
        _db.SaveChanges();

        _requisition = new PurchaseRequisition
        {
            Identifier = "S-03-00001",
            ExternalRef = "REF-1",
            ClientId = client.Id,
            SectorCode = "03",
            Title = "طلب اختبار",
            DueDate = DateTime.UtcNow.AddDays(5),
            RequestStatus = nameof(RequestStatus.Active),
            Status = nameof(WorkflowStatus.Draft),
            CreatedById = user.Id,
        };
        _db.PurchaseRequisitions.Add(_requisition);
        _db.SaveChanges();
    }

    public void Dispose()
    {
        _db.Dispose();
        _connection.Dispose();
        if (Directory.Exists(_contentRoot))
        {
            Directory.Delete(_contentRoot, recursive: true);
        }
    }

    [Fact]
    public async Task Upload_DeletesStoredObjectWhenDatabaseSaveFails()
    {
        await _db.Database.ExecuteSqlRawAsync(
            "CREATE TRIGGER fail_attachment_insert BEFORE INSERT ON RequisitionAttachments " +
            "BEGIN SELECT RAISE(ABORT, 'forced attachment failure'); END;");
        var controller = CreateController();

        await Assert.ThrowsAsync<DbUpdateException>(
            () => controller.Upload(_requisition.Id, PdfFile("rollback.pdf")));

        Assert.Empty(Directory.EnumerateFiles(_storageRoot, "*", SearchOption.AllDirectories));
        _db.ChangeTracker.Clear();
        Assert.Empty(await _db.RequisitionAttachments.AsNoTracking().ToListAsync());
    }

    [Fact]
    public async Task Download_MissingStoredObjectReturnsNotFoundWithArabicMessage()
    {
        var attachment = new RequisitionAttachment
        {
            RequisitionId = _requisition.Id,
            FileName = "missing.pdf",
            StoredFileName = "missing-stored.pdf",
            ContentType = "application/pdf",
            SizeBytes = 8,
        };
        _db.RequisitionAttachments.Add(attachment);
        await _db.SaveChangesAsync();
        var controller = CreateController();

        var result = await controller.Download(attachment.Id);

        var notFound = Assert.IsType<NotFoundObjectResult>(result);
        var message = notFound.Value?.GetType().GetProperty("message")?.GetValue(notFound.Value) as string;
        Assert.Equal("الملف غير موجود.", message);
    }

    [Fact]
    public async Task Download_StreamsStoredObjectWithOriginalFileName()
    {
        var controller = CreateController();
        var upload = await controller.Upload(_requisition.Id, PdfFile("contract.pdf"));
        var created = Assert.IsType<CreatedAtActionResult>(upload.Result);
        var dto = Assert.IsType<DTOs.AttachmentDto>(created.Value);

        var result = await controller.Download(dto.Id);

        var file = Assert.IsType<FileStreamResult>(result);
        Assert.Equal("application/pdf", file.ContentType);
        Assert.Equal("contract.pdf", file.FileDownloadName);
        await using var stream = file.FileStream;
        using var reader = new StreamReader(stream);
        Assert.Equal("%PDF-1.4", await reader.ReadToEndAsync());
    }

    private AttachmentsController CreateController()
    {
        var controller = new AttachmentsController(
            _db,
            _storage,
            NullLogger<AttachmentsController>.Instance);
        controller.ControllerContext = new ControllerContext
        {
            HttpContext = new DefaultHttpContext
            {
                User = new ClaimsPrincipal(new ClaimsIdentity(new[]
                {
                    new Claim(ClaimTypes.NameIdentifier, "1"),
                    new Claim(ClaimTypes.Role, UserRoles.User),
                }, "tests")),
            },
        };
        return controller;
    }

    private static FormFile PdfFile(string fileName)
    {
        var bytes = "%PDF-1.4"u8.ToArray();
        return new FormFile(new MemoryStream(bytes), 0, bytes.Length, "file", fileName)
        {
            Headers = new HeaderDictionary { ["Content-Type"] = "application/pdf" },
            ContentType = "application/pdf",
        };
    }
}
