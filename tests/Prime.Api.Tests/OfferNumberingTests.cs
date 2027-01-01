using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Prime.Api.Controllers;
using Prime.Api.Data;
using Prime.Api.DTOs;
using Prime.Api.Models;
using Prime.Api.Services;

namespace Prime.Api.Tests;

public sealed class OfferNumberingTests : IDisposable
{
    private readonly string _dbPath =
        Path.Combine(Path.GetTempPath(), $"prime-offer-tests-{Guid.NewGuid():N}.db");
    private readonly string _storageRoot =
        Path.Combine(Path.GetTempPath(), $"prime-offer-storage-{Guid.NewGuid():N}");

    public void Dispose()
    {
        SqliteConnection.ClearAllPools();
        foreach (var suffix in new[] { "", "-wal", "-shm" })
        {
            var path = _dbPath + suffix;
            if (File.Exists(path)) File.Delete(path);
        }
        if (Directory.Exists(_storageRoot)) Directory.Delete(_storageRoot, recursive: true);
    }

    private PrimeDbContext CreateDb()
    {
        var options = new DbContextOptionsBuilder<PrimeDbContext>()
            .UseSqlite($"Data Source={_dbPath};Pooling=False;Default Timeout=30")
            .Options;
        return new PrimeDbContext(options);
    }

    [Fact]
    public async Task OfferSequenceResetsEachYear()
    {
        await using var db = CreateDb();
        await db.Database.EnsureCreatedAsync();

        Assert.Equal(1, await OfferNumbering.NextSequenceAsync(db, 2030));
        Assert.Equal(2, await OfferNumbering.NextSequenceAsync(db, 2030));
        Assert.Equal(1, await OfferNumbering.NextSequenceAsync(db, 2031));
        Assert.Equal(3, await OfferNumbering.NextSequenceAsync(db, 2030));
    }

    [Fact]
    public async Task CapIsCheckedBeforeIncrementingSequence()
    {
        await using var db = CreateDb();
        await db.Database.EnsureCreatedAsync();
        db.OfferSequences.Add(new OfferSequence
        {
            Year = 2030,
            CurrentValue = OfferNumbering.MaxSequence,
        });
        await db.SaveChangesAsync();

        await Assert.ThrowsAsync<InvalidOperationException>(
            () => OfferNumbering.NextSequenceAsync(db, 2030));

        Assert.Equal(
            OfferNumbering.MaxSequence,
            await db.OfferSequences.AsNoTracking()
                .Where(sequence => sequence.Year == 2030)
                .Select(sequence => sequence.CurrentValue)
                .SingleAsync());
    }

    [Fact]
    public void FormatReferenceHidesSuffixForOriginalRevisionAndFormatsRevisedRevisions()
    {
        Assert.Equal("OT-2030-0001", OfferNumbering.FormatReference("OT-2030-0001", 0));
        Assert.Equal("OT-2030-0001 rev. 01", OfferNumbering.FormatReference("OT-2030-0001", 1));
        Assert.Equal("OF-2030-0002 rev. 12", OfferNumbering.FormatReference("OF-2030-0002", 12));
    }

    [Fact]
    public async Task ConcurrentFirstSendsReceiveDistinctSharedNumbers()
    {
        var year = DateTime.UtcNow.Year;
        const int requisitionCount = 4;
        var requisitionIds = new List<int>();

        await using (var setup = CreateDb())
        {
            await setup.Database.EnsureCreatedAsync();
            setup.Users.Add(new AppUser
            {
                Id = 1,
                Username = "employee",
                DisplayName = "Employee",
                Role = UserRoles.User,
                PasswordHash = "dummy",
                IsActive = true,
            });
            var client = new Client { Name = "عميل", CompanyName = "جهة" };
            setup.Clients.Add(client);
            await setup.SaveChangesAsync();

            for (var i = 0; i < requisitionCount; i++)
            {
                setup.PurchaseRequisitions.Add(new PurchaseRequisition
                {
                    Identifier = $"S-03-{i + 1:D5}",
                    ExternalRef = $"REF-{i}",
                    ClientId = client.Id,
                    SectorCode = "03",
                    Title = $"طلب {i}",
                    DueDate = DateTime.UtcNow.AddDays(5),
                    RequestStatus = nameof(RequestStatus.Active),
                    Status = nameof(WorkflowStatus.InProgress),
                    OfferType = nameof(OfferType.Combined),
                    CreatedById = 1,
                });
            }
            await setup.SaveChangesAsync();
            requisitionIds = await setup.PurchaseRequisitions
                .OrderBy(requisition => requisition.Id)
                .Select(requisition => requisition.Id)
                .ToListAsync();
        }

        var tasks = requisitionIds.Select(async id =>
        {
            await using var db = CreateDb();
            var controller = new RequisitionsController(
                db,
                new LocalFileStorage(_storageRoot),
                NullLogger<RequisitionsController>.Instance,
                new ConfigurationBuilder().Build());
            controller.ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext
                {
                    User = new ClaimsPrincipal(new ClaimsIdentity(new[]
                    {
                        new Claim(ClaimTypes.NameIdentifier, "1"),
                        new Claim(ClaimTypes.Role, UserRoles.User),
                        new Claim("display_name", "Employee"),
                    }, "tests")),
                },
            };

            var result = await controller.SubmitToClient(id, new RequestSubmitRequest());
            return Assert.IsType<RequisitionDto>(
                Assert.IsAssignableFrom<ObjectResult>(result.Result).Value);
        }).ToList();

        var results = await Task.WhenAll(tasks);
        var technicalNumbers = results
            .Select(dto => dto.ClientResponses!
                .Single()
                .Responses!
                .Single(part => part.PartType == nameof(OfferPartType.Technical))
                .OfferNumber!)
            .OrderBy(number => number)
            .ToList();
        var expectedNumbers = Enumerable.Range(1, requisitionCount)
            .Select(sequence => $"OT-{year:D4}-{sequence:D4}")
            .ToList();

        Assert.Equal(expectedNumbers, technicalNumbers);
        Assert.All(results, dto =>
        {
            var parts = dto.ClientResponses!.Single().Responses!;
            var technical = parts.Single(part => part.PartType == nameof(OfferPartType.Technical));
            var financial = parts.Single(part => part.PartType == nameof(OfferPartType.Financial));
            Assert.Equal(0, technical.OfferRevision);
            Assert.Equal(0, financial.OfferRevision);
            Assert.Equal(
                technical.OfferNumber![2..],
                financial.OfferNumber![2..]);
        });
    }
}
