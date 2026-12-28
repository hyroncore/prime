using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Prime.Api.Controllers;
using Prime.Api.Data;
using Prime.Api.DTOs;
using Prime.Api.Models;
using Prime.Api.Services;

namespace Prime.Api.Tests;

public sealed class DashboardControllerTests : IDisposable
{
    private readonly SqliteConnection _connection;
    private readonly PrimeDbContext _db;
    private readonly DashboardController _controller;
    private readonly int _clientId;

    public DashboardControllerTests()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        _connection.Open();
        _db = new PrimeDbContext(new DbContextOptionsBuilder<PrimeDbContext>()
            .UseSqlite(_connection)
            .Options);
        _db.Database.EnsureCreated();
        var manager = new AppUser
        {
            Id = 1, Username = "manager", DisplayName = "Manager", Role = UserRoles.Manager,
            PasswordHash = "dummy", IsActive = true,
        };
        var userOne = new AppUser
        {
            Id = 2, Username = "user-one", DisplayName = "User One", Role = UserRoles.User,
            PasswordHash = "dummy", IsActive = true, ManagerId = manager.Id,
        };
        var userTwo = new AppUser
        {
            Id = 3, Username = "user-two", DisplayName = "User Two", Role = UserRoles.User,
            PasswordHash = "dummy", IsActive = true, ManagerId = manager.Id,
        };
        var unrelated = new AppUser
        {
            Id = 4, Username = "unrelated", DisplayName = "Unrelated", Role = UserRoles.User,
            PasswordHash = "dummy", IsActive = true,
        };
        _db.Users.AddRange(manager, userOne, userTwo, unrelated);
        var client = new Client { Name = "Test Client", CompanyName = "Test Company" };
        _db.Clients.Add(client);
        _db.SaveChanges();
        _clientId = client.Id;

        _controller = new DashboardController(
            _db,
            new LoggerFactory().CreateLogger<DashboardController>());
        SetCurrentUser(1, UserRoles.Manager);
        SeedRequisitionsAsync().GetAwaiter().GetResult();
    }

    public void Dispose()
    {
        _db.Dispose();
        _connection.Dispose();
    }

    private void SetCurrentUser(int id, string role)
    {
        _controller.ControllerContext = new ControllerContext
        {
            HttpContext = new DefaultHttpContext
            {
                User = new ClaimsPrincipal(new ClaimsIdentity(new[]
                {
                    new Claim(ClaimTypes.NameIdentifier, id.ToString()),
                    new Claim(ClaimTypes.Role, role),
                }, "tests")),
            },
        };
    }

    private async Task SeedRequisitionsAsync()
    {
        var requests = new[]
        {
            Req("TP-03-0001", RequestStatus.Active, 2,
                technicalStatus: OfferVersionStatus.InReview),
            Req("TP-03-0002", RequestStatus.Active, 2,
                technicalStatus: OfferVersionStatus.Approved,
                offerMode: OfferMode.Split),
            Req("TP-03-0003", RequestStatus.Active, 3,
                technicalStatus: OfferVersionStatus.InReview),
            Req("TP-03-0004", RequestStatus.Active, 4),
            Req("TP-03-0005", RequestStatus.Completed, 2,
                technicalStatus: OfferVersionStatus.Approved,
                financialStatus: OfferVersionStatus.Approved,
                offerMode: OfferMode.Combined,
                endReason: RequestEndReason.Completed),
            Req("TP-03-0006", RequestStatus.Cancelled, 3,
                technicalStatus: OfferVersionStatus.Approved,
                financialStatus: OfferVersionStatus.Approved,
                offerMode: OfferMode.Combined,
                endReason: RequestEndReason.ClientRejected),
            Req("TP-03-0007", RequestStatus.Cancelled, 2,
                technicalStatus: OfferVersionStatus.InReview,
                endReason: RequestEndReason.ManagerCancelled),
            Req("TP-03-0008", RequestStatus.Cancelled, 2,
                technicalStatus: OfferVersionStatus.InReview,
                endReason: RequestEndReason.ManagerCancelled,
                archivedAt: DateTime.UtcNow.AddDays(-1)),
        };
        _db.PurchaseRequisitions.AddRange(requests);
        await _db.SaveChangesAsync();
        await AddResponseAsync(requests[1], OfferPartType.Technical, ClientResponseStatus.Pending);
    }

    private PurchaseRequisition Req(
        string identifier,
        RequestStatus requestStatus,
        int createdById,
        OfferVersionStatus technicalStatus = OfferVersionStatus.Draft,
        OfferVersionStatus financialStatus = OfferVersionStatus.Draft,
        OfferMode? offerMode = null,
        RequestEndReason? endReason = null,
        DateTime? archivedAt = null)
    {
        var request = new PurchaseRequisition
        {
            Identifier = identifier,
            ExternalRef = identifier,
            ClientId = _clientId,
            SectorCode = "03",
            Title = identifier,
            DueDate = DateTime.UtcNow.AddDays(5),
            RequestStatus = requestStatus.ToString(),
            OfferMode = offerMode?.ToString(),
            EndReason = endReason?.ToString(),
            EndedAt = requestStatus == RequestStatus.Active ? null : DateTime.UtcNow,
            ArchivedAt = archivedAt,
            CreatedById = createdById,
        };
        request.Parts.Add(BuildPart(OfferPartType.Technical, technicalStatus));
        request.Parts.Add(BuildPart(OfferPartType.Financial, financialStatus));
        return request;
    }

    private static OfferPart BuildPart(OfferPartType type, OfferVersionStatus status) => new()
    {
        PartType = type.ToString(),
        Versions =
        {
            new OfferPartVersion
            {
                VersionNumber = 1,
                WorkflowStatus = status.ToString(),
            },
        },
    };

    private async Task AddResponseAsync(
        PurchaseRequisition requisition,
        OfferPartType partType,
        ClientResponseStatus status)
    {
        var version = requisition.Parts
            .Single(part => part.PartType == partType.ToString())
            .Versions.Single();
        var round = new ClientResponseRound
        {
            RequisitionId = requisition.Id,
            SubmittedAt = DateTime.UtcNow.AddDays(-1),
        };
        _db.ClientResponseRounds.Add(round);
        await _db.SaveChangesAsync();
        _db.ClientPartResponses.Add(new ClientPartResponse
        {
            ClientResponseRoundId = round.Id,
            OfferPartVersionId = version.Id,
            Status = status.ToString(),
            ResponseDate = status == ClientResponseStatus.Pending ? null : DateTime.UtcNow,
            RecordedById = status == ClientResponseStatus.Pending ? null : 1,
        });
        await _db.SaveChangesAsync();
    }

    [Fact]
    public async Task GetStatsSeparatesRequestLifecycleFromWorkflowAndResponses()
    {
        var response = Assert.IsType<DashboardStatsDto>(
            Assert.IsType<OkObjectResult>((await _controller.GetStats()).Result).Value);

        Assert.Equal(7, response.TotalCount);
        Assert.Equal(3, response.OpenCount);
        Assert.Equal(0, response.NewCount);
        Assert.Equal(2, response.ReviewCount);
        Assert.Equal(0, response.ProcessingCount);
        Assert.Equal(1, response.SubmittedCount);
        Assert.Equal(1, response.ArchivedCount);
        Assert.Equal(1, response.WonCount);
        Assert.Equal(1, response.LostCount);
        Assert.Equal(3, response.CancelledCount);
        Assert.Equal(50, response.WinRate);
    }

    [Fact]
    public async Task GetStats_UsesTheSameRoleScopeAsTheRequisitionsList()
    {
        var managerStats = Assert.IsType<DashboardStatsDto>(
            Assert.IsType<OkObjectResult>((await _controller.GetStats()).Result).Value);
        Assert.Equal(7, managerStats.TotalCount);
        Assert.Equal(3, managerStats.TotalUsers);
        Assert.Equal(3, managerStats.RecentUsers.Count);

        SetCurrentUser(2, UserRoles.User);
        var userStats = Assert.IsType<DashboardStatsDto>(
            Assert.IsType<OkObjectResult>((await _controller.GetStats()).Result).Value);
        Assert.Equal(5, userStats.TotalCount);
        Assert.Equal(2, userStats.OpenCount);
        Assert.Equal(1, userStats.WonCount);
        Assert.Equal(0, userStats.LostCount);
        Assert.Equal(1, userStats.TotalUsers);
        Assert.Equal(2, Assert.Single(userStats.RecentUsers).Id);

        SetCurrentUser(4, UserRoles.User);
        var unrelatedStats = Assert.IsType<DashboardStatsDto>(
            Assert.IsType<OkObjectResult>((await _controller.GetStats()).Result).Value);
        Assert.Equal(1, unrelatedStats.TotalCount);
        Assert.Equal(1, unrelatedStats.NewCount);

        SetCurrentUser(1, UserRoles.Admin);
        Assert.IsType<ForbidResult>((await _controller.GetStats()).Result);
    }

    [Fact]
    public async Task AdminGetsForbidOnEveryRequisitionDashboardEndpoint()
    {
        SetCurrentUser(1, UserRoles.Admin);

        Assert.IsType<ForbidResult>((await _controller.GetStats()).Result);
        Assert.IsType<ForbidResult>((await _controller.GetUserStats()).Result);
        Assert.IsType<ForbidResult>((await _controller.GetUserActivity()).Result);
        Assert.IsType<ForbidResult>((await _controller.GetManagerStats()).Result);
        Assert.IsType<ForbidResult>((await _controller.GetWorkflowCounts()).Result);
    }

    [Fact]
    public async Task GetAdminStatsDoesNotExposeRequisitionDerivedData()
    {
        SetCurrentUser(1, UserRoles.Admin);

        var response = Assert.IsType<AdminDashboardStatsDto>(
            Assert.IsType<OkObjectResult>((await _controller.GetAdminStats()).Result).Value);

        Assert.Equal(4, response.TotalUsers);
        Assert.Equal(0, response.ActiveClients);
        Assert.Empty(response.TopClients);
    }

    [Fact]
    public async Task GetManagerStatsScopesReviewAndOutcomeMetricsToAssignedTeam()
    {
        var response = Assert.IsType<ManagerDashboardStatsDto>(
            Assert.IsType<OkObjectResult>((await _controller.GetManagerStats()).Result).Value);

        Assert.Equal(7, response.TeamVolume);
        Assert.Equal(2, response.PendingReview);
        Assert.Equal(1, response.WonCount);
        Assert.Equal(1, response.LostCount);
        Assert.Equal(50, response.TeamWinRate);
        Assert.Equal(
            new[] { "TP-03-0001", "TP-03-0003" },
            response.PendingReviews.Select(request => request.Identifier).OrderBy(value => value));
        Assert.Equal(2, response.TeamPerformance.Count);
    }

    [Fact]
    public async Task GetUserStatsCountsTheNewWorkflowForTheCurrentEmployee()
    {
        SetCurrentUser(2, UserRoles.User);

        var response = Assert.IsType<UserDashboardStatsDto>(
            Assert.IsType<OkObjectResult>((await _controller.GetUserStats()).Result).Value);

        Assert.Equal(2, response.MyActiveRequisitions);
        Assert.Equal(1, response.AwaitingReview);
        Assert.Equal(1, response.AwaitingClientResponse);
        Assert.Equal(1, response.WonCount);
        Assert.Equal(0, response.LostCount);
    }

    [Fact]
    public async Task GetUserStatsOnlyListsActionsThatAreReadyForTheEmployee()
    {
        SetCurrentUser(2, UserRoles.User);
        var draft = Req("TP-03-0010", RequestStatus.Active, 2);
        var revision = Req("TP-03-0011", RequestStatus.Active, 2,
            technicalStatus: OfferVersionStatus.ChangesRequested);
        var approved = Req("TP-03-0012", RequestStatus.Active, 2,
            technicalStatus: OfferVersionStatus.Approved,
            financialStatus: OfferVersionStatus.Approved,
            offerMode: OfferMode.Combined);
        _db.PurchaseRequisitions.AddRange(draft, revision, approved);
        await _db.SaveChangesAsync();

        var response = Assert.IsType<UserDashboardStatsDto>(
            Assert.IsType<OkObjectResult>((await _controller.GetUserStats()).Result).Value);

        Assert.Equal(
            new[] { draft.Id, revision.Id, approved.Id }.OrderBy(id => id),
            response.ActionRequired.Select(request => request.Id).OrderBy(id => id));
        Assert.DoesNotContain(response.ActionRequired, request => request.Id == 2);
        Assert.Contains(response.ActionRequired, request =>
            request.Id == revision.Id &&
            request.NextAction == "نفّذ ملاحظات المدير أو تعديلات العميل ثم أرسل نسخة جديدة");
        Assert.Contains(response.ActionRequired, request =>
            request.Id == approved.Id &&
            request.NextAction == "أرسل النسخة المعتمدة إلى العميل");
    }

    [Fact]
    public async Task GetUserActivityReturnsOnlyAuditHistoryForTheCurrentEmployee()
    {
        SetCurrentUser(2, UserRoles.User);
        var ownRequest = await _db.PurchaseRequisitions
            .FirstAsync(request => request.CreatedById == 2);
        var anotherRequest = await _db.PurchaseRequisitions
            .FirstAsync(request => request.CreatedById == 3);
        _db.RequisitionAuditLogs.AddRange(
            new RequisitionAuditLog
            {
                RequisitionId = ownRequest.Id,
                Action = "SubmittedToClient",
                CreatedAt = DateTime.UtcNow,
            },
            new RequisitionAuditLog
            {
                RequisitionId = anotherRequest.Id,
                Action = "ReviewApproved",
                CreatedAt = DateTime.UtcNow,
            });
        await _db.SaveChangesAsync();

        var response = Assert.IsType<List<UserRecentActivityDto>>(
            Assert.IsType<OkObjectResult>((await _controller.GetUserActivity()).Result).Value);

        var activity = Assert.Single(response);
        Assert.Equal(ownRequest.Id, activity.RequisitionId);
        Assert.Equal("SubmittedToClient", activity.Action);
    }

    [Fact]
    public async Task WorkflowCountsExposeOnlyReviewAndArchiveQueues()
    {
        var response = Assert.IsType<WorkflowCountsDto>(
            Assert.IsType<OkObjectResult>((await _controller.GetWorkflowCounts()).Result).Value);

        Assert.Equal(2, response.Review);
        Assert.Equal(1, response.Archive);
    }
}
