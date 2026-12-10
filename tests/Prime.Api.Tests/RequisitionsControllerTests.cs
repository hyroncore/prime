using System.Security.Claims;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.FileProviders;
using Prime.Api.Controllers;
using Prime.Api.Data;
using Prime.Api.DTOs;
using Prime.Api.Models;
using Prime.Api.Services;

namespace Prime.Api.Tests;

public sealed class RequisitionsControllerTests : IDisposable
{
    private readonly SqliteConnection _connection;
    private readonly PrimeDbContext _db;
    private readonly RequisitionsController _controller;
    private readonly string _contentRoot;
    private int _plantId;

    public RequisitionsControllerTests()
    {
        _contentRoot = Path.Combine(Path.GetTempPath(), $"prime-tests-{Guid.NewGuid():N}");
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
                Username = "employee",
                DisplayName = "Assigned Employee",
                Role = UserRoles.User,
                PasswordHash = "dummy",
                IsActive = true,
                ManagerId = 2,
            },
            new AppUser
            {
                Id = 2,
                Username = "manager",
                DisplayName = "Responsible Manager",
                Role = UserRoles.Manager,
                PasswordHash = "dummy",
                IsActive = true,
            });
        _db.SaveChanges();
        _controller = new RequisitionsController(_db, new FakeEnvironment(_contentRoot));
        SetCurrentUser(1, UserRoles.User);
    }

    public void Dispose()
    {
        _db.Dispose();
        _connection.Dispose();
        if (Directory.Exists(_contentRoot)) Directory.Delete(_contentRoot, recursive: true);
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
                    new Claim("display_name", id == 1 ? "Assigned Employee" : "Responsible Manager"),
                }, "tests")),
            },
        };
    }

    private async Task<int> SeedPlantAsync()
    {
        var client = new Client { Name = "جهة اختبار" };
        var plant = new Plant { Name = "مصنع اختبار", Code = "TT", Client = client };
        client.Plants.Add(plant);
        _db.Clients.Add(client);
        await _db.SaveChangesAsync();
        _plantId = plant.Id;
        return plant.Id;
    }

    private async Task<PurchaseRequisition> SeedRequisitionAsync(
        WorkflowStatus workflowStatus,
        RequestStatus requestStatus = RequestStatus.Active)
    {
        if (_plantId == 0) await SeedPlantAsync();
        var requisition = new PurchaseRequisition
        {
            Identifier = $"TT-03-{_db.PurchaseRequisitions.Count() + 1:D4}",
            ExternalRef = "REF-1",
            PlantId = _plantId,
            SectorCode = "03",
            Title = "طلب اختبار",
            DueDate = DateTime.UtcNow.AddDays(7),
            RequestStatus = requestStatus.ToString(),
            Status = workflowStatus.ToString(),
            CreatedById = 1,
        };
        _db.PurchaseRequisitions.Add(requisition);
        await _db.SaveChangesAsync();
        return requisition;
    }

    private static RequisitionDto Dto(ActionResult<RequisitionDto> result) =>
        Assert.IsType<RequisitionDto>(Assert.IsAssignableFrom<ObjectResult>(result.Result).Value);

    [Fact]
    public async Task EmployeeListOnlyReturnsRequestsAssignedToThatEmployee()
    {
        var ownRequest = await SeedRequisitionAsync(WorkflowStatus.Draft);
        var anotherRequest = await SeedRequisitionAsync(WorkflowStatus.InProgress);
        anotherRequest.CreatedById = 2;
        await _db.SaveChangesAsync();

        var result = await _controller.List();
        var page = Assert.IsType<PagedResultDto<RequisitionDto>>(
            Assert.IsType<OkObjectResult>(result.Result).Value);

        var item = Assert.Single(page.Items);
        Assert.Equal(ownRequest.Id, item.Id);
        Assert.Equal(1, page.TotalCount);
    }

    [Fact]
    public async Task EmployeeListFiltersDatesAndOnlyIncludesActionableRequests()
    {
        var date = DateTime.UtcNow.Date.AddDays(-2);
        var dueDate = DateTime.UtcNow.Date.AddDays(3);
        var draft = await SeedRequisitionAsync(WorkflowStatus.Draft);
        var waitingForClient = await SeedRequisitionAsync(WorkflowStatus.SentToClient);
        var approvedResponse = await SeedRequisitionAsync(WorkflowStatus.SentToClient);
        foreach (var request in new[] { draft, waitingForClient, approvedResponse })
        {
            request.CreatedAt = date.AddHours(10);
            request.DueDate = dueDate;
        }
        _db.ClientResponseRounds.AddRange(
            new ClientResponseRound
            {
                RequisitionId = waitingForClient.Id,
                Status = nameof(ClientResponseStatus.Pending),
                SubmittedAt = date,
            },
            new ClientResponseRound
            {
                RequisitionId = approvedResponse.Id,
                Status = nameof(ClientResponseStatus.Approved),
                SubmittedAt = date,
            });
        await _db.SaveChangesAsync();

        var result = await _controller.List(
            dueFrom: dueDate,
            dueTo: dueDate,
            createdFrom: date,
            createdTo: date,
            actionRequired: true);
        var page = Assert.IsType<PagedResultDto<RequisitionDto>>(
            Assert.IsType<OkObjectResult>(result.Result).Value);

        Assert.Equal(
            new[] { draft.Id, approvedResponse.Id }.OrderBy(id => id),
            page.Items.Select(item => item.Id).OrderBy(id => id));
        Assert.DoesNotContain(page.Items, item => item.Id == waitingForClient.Id);
    }

    [Fact]
    public async Task InitialReviewApprovalMovesDraftThroughReviewIntoProgress()
    {
        var requisition = await SeedRequisitionAsync(WorkflowStatus.Draft);

        var submitted = await _controller.SubmitForReview(
            requisition.Id,
            new SubmitForReviewRequest("Ready for manager review"));

        Assert.Equal(nameof(WorkflowStatus.InReview), Dto(submitted).WorkflowStatus);
        Assert.Equal(nameof(RequisitionReviewType.InitialReview), Dto(submitted).ReviewType);
        var submitAudit = await _db.RequisitionAuditLogs.SingleAsync();
        Assert.Equal(1, submitAudit.ActorUserId);

        SetCurrentUser(2, UserRoles.Manager);
        var approved = await _controller.ReviewAction(
            requisition.Id,
            new ReviewActionRequest("approve", "Approved"));

        Assert.Equal(nameof(WorkflowStatus.InProgress), Dto(approved).WorkflowStatus);
        Assert.Null(Dto(approved).ReviewType);
    }

    [Fact]
    public async Task ReviewChangesRequiredReturnsRequestToInProgress()
    {
        var requisition = await SeedRequisitionAsync(WorkflowStatus.InReview);
        requisition.ReviewType = nameof(RequisitionReviewType.InitialReview);
        await _db.SaveChangesAsync();
        SetCurrentUser(2, UserRoles.Manager);

        var result = await _controller.ReviewAction(
            requisition.Id,
            new ReviewActionRequest("changes-required", "Please clarify the requested scope."));

        Assert.Equal(nameof(WorkflowStatus.InProgress), Dto(result).WorkflowStatus);
        Assert.Equal(nameof(RequestStatus.Active), Dto(result).RequestStatus);

        SetCurrentUser(1, UserRoles.User);
        var directSubmission = await _controller.SubmitToClient(
            requisition.Id,
            new RequestSubmitRequest("Skip the revised-work review"));
        Assert.IsType<BadRequestObjectResult>(directSubmission.Result);

        var revisedWork = await _controller.SubmitRevisedWork(
            requisition.Id,
            new RequestSubmitRequest("Updated the requested scope."));
        Assert.Equal(nameof(WorkflowStatus.InReview), Dto(revisedWork).WorkflowStatus);
        Assert.Equal(nameof(RequisitionReviewType.RevisedWorkReview), Dto(revisedWork).ReviewType);

        SetCurrentUser(2, UserRoles.Manager);
        var approved = await _controller.ReviewAction(
            requisition.Id,
            new ReviewActionRequest("approve", "Updated work approved."));
        Assert.Equal(nameof(WorkflowStatus.SentToClient), Dto(approved).WorkflowStatus);
    }

    [Fact]
    public async Task ClientChangeResponseRequiresManagerReviewThenRevisedWorkReviewBeforeResubmission()
    {
        var requisition = await SeedRequisitionAsync(WorkflowStatus.SentToClient);
        var firstRound = new ClientResponseRound
        {
            RequisitionId = requisition.Id,
            Status = nameof(ClientResponseStatus.Pending),
            SubmittedAt = DateTime.UtcNow.AddDays(-1),
            SubmittedById = 1,
        };
        _db.ClientResponseRounds.Add(firstRound);
        await _db.SaveChangesAsync();

        var response = await _controller.RecordClientResponse(
            requisition.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.ChangesRequested),
                DateTime.UtcNow,
                "Please update the delivery schedule."));

        Assert.Equal(nameof(WorkflowStatus.InReview), Dto(response).WorkflowStatus);
        Assert.Equal(nameof(RequisitionReviewType.ClientChangesReview), Dto(response).ReviewType);
        Assert.Equal(nameof(ClientResponseStatus.ChangesRequested), firstRound.Status);
        Assert.Equal(1, firstRound.RecordedById);

        SetCurrentUser(2, UserRoles.Manager);
        var changesApproved = await _controller.ReviewAction(
            requisition.Id,
            new ReviewActionRequest("approve", "Changes approved for implementation."));
        Assert.Equal(nameof(WorkflowStatus.InProgress), Dto(changesApproved).WorkflowStatus);

        SetCurrentUser(1, UserRoles.User);
        var revisedWorkSubmitted = await _controller.SubmitRevisedWork(
            requisition.Id,
            new RequestSubmitRequest("Updated delivery schedule."));
        Assert.Equal(nameof(WorkflowStatus.InReview), Dto(revisedWorkSubmitted).WorkflowStatus);
        Assert.Equal(nameof(RequisitionReviewType.RevisedWorkReview), Dto(revisedWorkSubmitted).ReviewType);

        SetCurrentUser(2, UserRoles.Manager);
        var revisedWorkApproved = await _controller.ReviewAction(
            requisition.Id,
            new ReviewActionRequest("approve", "Revised work approved."));
        Assert.Equal(nameof(WorkflowStatus.SentToClient), Dto(revisedWorkApproved).WorkflowStatus);
        Assert.Equal(2, await _db.ClientResponseRounds.CountAsync());
        var pendingRound = await _db.ClientResponseRounds
            .SingleAsync(round => round.Status == nameof(ClientResponseStatus.Pending));
        Assert.Equal(1, pendingRound.SubmittedById);
        var approvalAudit = await _db.RequisitionAuditLogs
            .SingleAsync(log => log.Action == "ReviewApproved" && log.ReviewType == nameof(RequisitionReviewType.RevisedWorkReview));
        Assert.Equal(2, approvalAudit.ActorUserId);
    }

    [Fact]
    public async Task RevisedRequestCannotSkipTheManagerReviewGate()
    {
        var requisition = await SeedRequisitionAsync(WorkflowStatus.InProgress);
        _db.ClientResponseRounds.Add(new ClientResponseRound
        {
            RequisitionId = requisition.Id,
            Status = nameof(ClientResponseStatus.ChangesRequested),
            SubmittedAt = DateTime.UtcNow.AddDays(-1),
            ResponseDate = DateTime.UtcNow,
            RecordedById = 1,
        });
        await _db.SaveChangesAsync();

        var submitToClient = await _controller.SubmitToClient(
            requisition.Id,
            new RequestSubmitRequest("Skip review"));
        Assert.IsType<BadRequestObjectResult>(submitToClient.Result);

        var missingClientChange = await _controller.SubmitRevisedWork(
            requisition.Id,
            new RequestSubmitRequest("Revised work"));
        Assert.IsType<OkObjectResult>(missingClientChange.Result);
    }

    [Fact]
    public async Task OnlyResponsibleManagerCanReviewTheAssignedRequest()
    {
        var requisition = await SeedRequisitionAsync(WorkflowStatus.InReview);
        requisition.ReviewType = nameof(RequisitionReviewType.InitialReview);
        _db.Users.Add(new AppUser
        {
            Id = 3,
            Username = "other-manager",
            DisplayName = "Other Manager",
            Role = UserRoles.Manager,
            PasswordHash = "dummy",
            IsActive = true,
        });
        await _db.SaveChangesAsync();
        SetCurrentUser(3, UserRoles.Manager);

        var result = await _controller.ReviewAction(
            requisition.Id,
            new ReviewActionRequest("approve", "Not assigned"));

        Assert.IsType<ForbidResult>(result.Result);
    }

    [Fact]
    public async Task CompletionRequiresFinalClientResponseAndKeepsLifecycleSeparate()
    {
        var requisition = await SeedRequisitionAsync(WorkflowStatus.SentToClient);
        var withoutResponse = await _controller.Complete(
            requisition.Id,
            new RequestSubmitRequest("Close"));
        Assert.IsType<BadRequestObjectResult>(withoutResponse.Result);

        _db.ClientResponseRounds.Add(new ClientResponseRound
        {
            RequisitionId = requisition.Id,
            Status = nameof(ClientResponseStatus.Approved),
            SubmittedAt = DateTime.UtcNow.AddDays(-2),
            ResponseDate = DateTime.UtcNow.AddDays(-1),
            RecordedById = 1,
        });
        await _db.SaveChangesAsync();

        var completed = await _controller.Complete(
            requisition.Id,
            new RequestSubmitRequest("All closure actions finished."));

        Assert.Equal(nameof(RequestStatus.Completed), Dto(completed).RequestStatus);
        Assert.Equal(nameof(WorkflowStatus.SentToClient), Dto(completed).WorkflowStatus);
        Assert.NotNull(Dto(completed).CompletedAt);
    }

    [Fact]
    public async Task RejectedManagerReviewCancelsRequestWithoutAddingWorkflowStatus()
    {
        var requisition = await SeedRequisitionAsync(WorkflowStatus.InReview);
        requisition.ReviewType = nameof(RequisitionReviewType.InitialReview);
        await _db.SaveChangesAsync();
        SetCurrentUser(2, UserRoles.Manager);

        var result = await _controller.ReviewAction(
            requisition.Id,
            new ReviewActionRequest("reject", "Request does not meet requirements."));

        Assert.Equal(nameof(RequestStatus.Cancelled), Dto(result).RequestStatus);
        Assert.Equal(nameof(WorkflowStatus.InReview), Dto(result).WorkflowStatus);
        Assert.Equal("ReviewRejected", (await _db.RequisitionAuditLogs.SingleAsync()).Action);
    }

    private sealed class FakeEnvironment(string contentRoot) : IWebHostEnvironment
    {
        public string ApplicationName { get; set; } = "Prime.Api.Tests";
        public IFileProvider WebRootFileProvider { get; set; } = new NullFileProvider();
        public string WebRootPath { get; set; } = Path.Combine(contentRoot, "wwwroot");
        public string EnvironmentName { get; set; } = "Test";
        public string ContentRootPath { get; set; } = contentRoot;
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }
}
