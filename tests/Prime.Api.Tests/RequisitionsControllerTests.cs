using System.Security.Claims;
using Microsoft.AspNetCore.Hosting;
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

public sealed class RequisitionsControllerTests : IDisposable
{
    private readonly SqliteConnection _connection;
    private readonly PrimeDbContext _db;
    private readonly RequisitionsController _controller;
    private readonly string _contentRoot;
    private int _clientId;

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
        _controller = new RequisitionsController(
            _db,
            CreateStorage(),
            NullLogger<RequisitionsController>.Instance,
            new ConfigurationBuilder().Build());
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

    private async Task<int> SeedClientAsync()
    {
        var client = new Client { Name = "مصنع اختبار", CompanyName = "جهة اختبار" };
        _db.Clients.Add(client);
        await _db.SaveChangesAsync();
        _clientId = client.Id;
        return client.Id;
    }

    private async Task<PurchaseRequisition> SeedRequisitionAsync(
        WorkflowStatus workflowStatus,
        RequestStatus requestStatus = RequestStatus.Active,
        string? identifier = null,
        string? externalRef = null,
        string? title = null)
    {
        if (_clientId == 0) await SeedClientAsync();
        var requisition = new PurchaseRequisition
        {
            Identifier = identifier ?? $"TT-03-{_db.PurchaseRequisitions.Count() + 1:D4}",
            ExternalRef = externalRef ?? "REF-1",
            ClientId = _clientId,
            SectorCode = "03",
            Title = title ?? "طلب اختبار",
            DueDate = DateTime.UtcNow.AddDays(7),
            RequestStatus = requestStatus.ToString(),
            Status = workflowStatus.ToString(),
            CreatedById = 1,
        };
        _db.PurchaseRequisitions.Add(requisition);
        await _db.SaveChangesAsync();
        return requisition;
    }

    [Theory]
    [InlineData("03", 1, "S-03-00001")]
    [InlineData("10", 123, "S-10-00123")]
    [InlineData("01", 99999, "S-01-99999")]
    public void IdentifierUsesPaddedFormat(string sectorCode, int sequence, string expected)
    {
        Assert.Equal(expected, RequisitionCodeGenerator.BuildIdentifier(sectorCode, sequence));
    }

    [Fact]
    public async Task CreateUsesPerSectorSequenceAndDoesNotReuseDeletedIdentifiers()
    {
        var clientId = await SeedClientAsync();
        var otherClient = new Client { Name = "مصنع آخر", CompanyName = "جهة اختبار" };
        _db.Clients.Add(otherClient);
        await _db.SaveChangesAsync();

        var first = await _controller.Create(new CreateRequisitionRequest(
            "SAME-CUSTOMER-REF", clientId, "03", "طلب أول", DateTime.UtcNow.AddDays(5), null));
        var second = await _controller.Create(new CreateRequisitionRequest(
            "SAME-CUSTOMER-REF", otherClient.Id, "03", "طلب ثان", DateTime.UtcNow.AddDays(5), null));
        var otherSector = await _controller.Create(new CreateRequisitionRequest(
            "OTHER-REF", clientId, "10", "طلب ثالث", DateTime.UtcNow.AddDays(5), null));

        var firstDto = Dto(first);
        var secondDto = Dto(second);
        var otherSectorDto = Dto(otherSector);
        Assert.Equal("S-03-00001", firstDto.Identifier);
        Assert.Equal("S-03-00002", secondDto.Identifier);
        Assert.Equal("S-10-00001", otherSectorDto.Identifier);
        Assert.Equal("SAME-CUSTOMER-REF", firstDto.ExternalRef);
        Assert.Equal("SAME-CUSTOMER-REF", secondDto.ExternalRef);

        SetCurrentUser(2, UserRoles.Manager);
        Assert.IsType<NoContentResult>(await _controller.Delete(firstDto.Id));
        SetCurrentUser(1, UserRoles.User);
        var afterDelete = await _controller.Create(new CreateRequisitionRequest(
            "AFTER-DELETE", clientId, "03", "طلب رابع", DateTime.UtcNow.AddDays(5), null));
        Assert.Equal("S-03-00003", Dto(afterDelete).Identifier);
    }

    [Fact]
    public async Task ListAndStatsSearchMatchAllFourFields()
    {
        await SeedRequisitionAsync(
            WorkflowStatus.Draft,
            identifier: "S-03-00001",
            externalRef: "CUST-REF-42",
            title: "مضخة هيدروليكية فريدة");

        foreach (var term in new[] { "S-03-00001", "CUST-REF-42", "مضخة", "مصنع اختبار", "جهة اختبار" })
        {
            var listResult = await _controller.List(search: term);
            var page = Assert.IsType<PagedResultDto<RequisitionDto>>(
                Assert.IsType<OkObjectResult>(listResult.Result).Value);
            Assert.Equal("S-03-00001", Assert.Single(page.Items).Identifier);

            var statsResult = await _controller.Stats(search: term);
            var stats = Assert.IsType<RequisitionStatsDto>(
                Assert.IsType<OkObjectResult>(statsResult.Result).Value);
            Assert.Equal(1, stats.TotalCount);
        }
    }

    [Fact]
    public async Task InactiveClientCannotBeUsedForNewRequisitionButExistingRequisitionStillDisplaysIt()
    {
        var clientId = await SeedClientAsync();
        var requisition = await SeedRequisitionAsync(WorkflowStatus.Draft);
        var client = await _db.Clients.FindAsync(clientId);
        client!.IsActive = false;
        await _db.SaveChangesAsync();

        var created = await _controller.Create(new CreateRequisitionRequest(
            "NEW-REF", clientId, "03", "Title", DateTime.UtcNow.AddDays(5), null));
        Assert.IsType<BadRequestObjectResult>(created.Result);

        var detail = Dto(await _controller.GetById(requisition.Id));
        Assert.Equal("مصنع اختبار", detail.ClientName);
        Assert.Equal("جهة اختبار", detail.ClientCompanyName);

        var list = Assert.IsType<PagedResultDto<RequisitionDto>>(
            Assert.IsType<OkObjectResult>((await _controller.List()).Result).Value);
        var item = Assert.Single(list.Items);
        Assert.Equal("مصنع اختبار", item.ClientName);
        Assert.Equal("جهة اختبار", item.ClientCompanyName);
    }

    [Fact]
    public async Task EditAllowsKeepingExistingInactiveClientButRejectsSwitchingToAnotherInactiveClient()
    {
        var clientId = await SeedClientAsync();
        var requisition = await SeedRequisitionAsync(WorkflowStatus.Draft);
        var existing = await _db.Clients.FindAsync(clientId);
        existing!.IsActive = false;
        var otherInactive = new Client
        {
            Name = "عميل آخر",
            CompanyName = "جهة أخرى",
            IsActive = false,
        };
        _db.Clients.Add(otherInactive);
        await _db.SaveChangesAsync();

        var keep = await _controller.Update(requisition.Id, new UpdateRequisitionRequest(
            "REF-1", clientId, "03", "Updated", DateTime.UtcNow.AddDays(5), null));
        Assert.IsType<OkObjectResult>(keep.Result);

        var switchResult = await _controller.Update(requisition.Id, new UpdateRequisitionRequest(
            "REF-1", otherInactive.Id, "03", "Updated", DateTime.UtcNow.AddDays(5), null));
        Assert.IsType<BadRequestObjectResult>(switchResult.Result);
    }

    private static RequisitionDto Dto(ActionResult<RequisitionDto> result) =>
        Assert.IsType<RequisitionDto>(Assert.IsAssignableFrom<ObjectResult>(result.Result).Value);

    [Fact]
    public async Task GetById_UsesTheSameScopeAsTheRequisitionsList()
    {
        var requisition = await SeedRequisitionAsync(WorkflowStatus.Draft);
        await SeedScopedAccessUsersAsync();

        Assert.IsType<OkObjectResult>((await _controller.GetById(requisition.Id)).Result);

        SetCurrentUser(10, UserRoles.User);
        Assert.IsType<ForbidResult>((await _controller.GetById(requisition.Id)).Result);

        SetCurrentUser(2, UserRoles.Manager);
        Assert.IsType<OkObjectResult>((await _controller.GetById(requisition.Id)).Result);

        SetCurrentUser(11, UserRoles.Manager);
        Assert.IsType<ForbidResult>((await _controller.GetById(requisition.Id)).Result);

        SetCurrentUser(12, UserRoles.Admin);
        Assert.IsType<ForbidResult>((await _controller.GetById(requisition.Id)).Result);
    }

    [Fact]
    public async Task AdminGetsForbidOnEveryRequisitionAction()
    {
        var requisition = await SeedRequisitionAsync(WorkflowStatus.InReview);
        requisition.ReviewType = nameof(RequisitionReviewType.InitialReview);
        await _db.SaveChangesAsync();
        await SeedScopedAccessUsersAsync();
        SetCurrentUser(12, UserRoles.Admin);

        Assert.IsType<ForbidResult>((await _controller.List()).Result);
        Assert.IsType<ForbidResult>((await _controller.Stats()).Result);
        Assert.IsType<ForbidResult>((await _controller.GetById(requisition.Id)).Result);
        Assert.IsType<ForbidResult>((await _controller.Create(
            new CreateRequisitionRequest("REF", _clientId, "03", "Title", DateTime.UtcNow.AddDays(5), null))).Result);
        Assert.IsType<ForbidResult>((await _controller.Update(
            requisition.Id,
            new UpdateRequisitionRequest("REF", _clientId, "03", "Title", DateTime.UtcNow.AddDays(5), null, null))).Result);
        Assert.IsType<ForbidResult>(await _controller.Delete(requisition.Id));
        Assert.IsType<ForbidResult>((await _controller.SubmitForReview(
            requisition.Id, new SubmitForReviewRequest("Notes"))).Result);
        Assert.IsType<ForbidResult>((await _controller.ReviewAction(
            requisition.Id, new ReviewActionRequest("approve", "Notes"))).Result);
        Assert.IsType<ForbidResult>((await _controller.SetOfferType(
            requisition.Id, new SetOfferTypeRequest(nameof(OfferType.Combined)))).Result);
        Assert.IsType<ForbidResult>((await _controller.SubmitToClient(
            requisition.Id, new RequestSubmitRequest("Notes"))).Result);
        Assert.IsType<ForbidResult>((await _controller.RecordClientResponse(
            requisition.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.Approved), DateTime.UtcNow, "Notes"))).Result);
        Assert.IsType<ForbidResult>((await _controller.SubmitRevisedWork(
            requisition.Id, new RequestSubmitRequest("Notes"))).Result);
        Assert.IsType<ForbidResult>((await _controller.Complete(
            requisition.Id, new RequestSubmitRequest("Notes"))).Result);
        Assert.IsType<ForbidResult>((await _controller.Cancel(
            requisition.Id, new RequestSubmitRequest("Notes"))).Result);
    }

    [Fact]
    public async Task UserCanDeleteOwnActiveDraftOnly()
    {
        var ownDraft = await SeedRequisitionAsync(WorkflowStatus.Draft);
        Assert.IsType<NoContentResult>(await _controller.Delete(ownDraft.Id));

        var ownInProgress = await SeedRequisitionAsync(WorkflowStatus.InProgress);
        Assert.IsType<BadRequestObjectResult>(await _controller.Delete(ownInProgress.Id));

        var ownCancelledDraft = await SeedRequisitionAsync(WorkflowStatus.Draft, RequestStatus.Cancelled);
        Assert.IsType<BadRequestObjectResult>(await _controller.Delete(ownCancelledDraft.Id));

        await SeedScopedAccessUsersAsync();
        var otherDraft = await SeedRequisitionAsync(WorkflowStatus.Draft);
        otherDraft.CreatedById = 10;
        await _db.SaveChangesAsync();
        Assert.IsType<ForbidResult>(await _controller.Delete(otherDraft.Id));
    }

    [Fact]
    public async Task DeletingRequisitionDeletesStoredAttachmentObjects()
    {
        var requisition = await SeedRequisitionAsync(WorkflowStatus.Draft);
        var attachments = CreateAttachmentsController();
        SetCurrentUser(attachments, 1, UserRoles.User);
        await attachments.Upload(requisition.Id, PdfFile("draft.pdf"));

        var uploadsRoot = Path.Combine(_contentRoot, "uploads");
        Assert.Single(Directory.EnumerateFiles(uploadsRoot, "*", SearchOption.AllDirectories));

        Assert.IsType<NoContentResult>(await _controller.Delete(requisition.Id));

        Assert.Empty(Directory.EnumerateFiles(uploadsRoot, "*", SearchOption.AllDirectories));
    }

    [Fact]
    public async Task Attachments_UseTheSameScopeAsTheRequisitionsList()
    {
        var requisition = await SeedRequisitionAsync(WorkflowStatus.Draft);
        await SeedScopedAccessUsersAsync();
        var attachments = CreateAttachmentsController();

        SetCurrentUser(attachments, 10, UserRoles.User);
        var forbiddenUpload = await attachments.Upload(requisition.Id, PdfFile("blocked.pdf"));
        Assert.IsType<ForbidResult>(forbiddenUpload.Result);
        Assert.IsType<ForbidResult>((await attachments.List(requisition.Id)).Result);
        Assert.Empty(await _db.RequisitionAttachments.ToListAsync());

        SetCurrentUser(attachments, 1, UserRoles.User);
        var uploaded = await attachments.Upload(requisition.Id, PdfFile("owner.pdf"));
        var created = Assert.IsType<CreatedAtActionResult>(uploaded.Result);
        var uploadedDto = Assert.IsType<AttachmentDto>(created.Value);
        var ownerList = Assert.IsType<OkObjectResult>((await attachments.List(requisition.Id)).Result);
        Assert.Single(Assert.IsAssignableFrom<List<AttachmentDto>>(ownerList.Value));
        var ownerDownload = Assert.IsType<FileStreamResult>(await attachments.Download(uploadedDto.Id));
        Assert.Equal("application/pdf", ownerDownload.ContentType);
        Assert.Equal("owner.pdf", ownerDownload.FileDownloadName);
        await ownerDownload.FileStream.DisposeAsync();

        SetCurrentUser(attachments, 10, UserRoles.User);
        Assert.IsType<ForbidResult>(await attachments.Download(uploadedDto.Id));

        SetCurrentUser(attachments, 2, UserRoles.Manager);
        Assert.IsType<OkObjectResult>((await attachments.List(requisition.Id)).Result);
        var managerDownload = Assert.IsType<FileStreamResult>(await attachments.Download(uploadedDto.Id));
        await managerDownload.FileStream.DisposeAsync();

        SetCurrentUser(attachments, 11, UserRoles.Manager);
        Assert.IsType<ForbidResult>((await attachments.List(requisition.Id)).Result);
        Assert.IsType<ForbidResult>(await attachments.Download(uploadedDto.Id));

        SetCurrentUser(attachments, 12, UserRoles.Admin);
        Assert.IsType<ForbidResult>((await attachments.Upload(requisition.Id, PdfFile("admin.pdf"))).Result);
        Assert.IsType<ForbidResult>((await attachments.List(requisition.Id)).Result);
        Assert.IsType<ForbidResult>(await attachments.Download(uploadedDto.Id));
        Assert.IsType<ForbidResult>(await attachments.Delete(uploadedDto.Id));
    }

    [Fact]
    public async Task AttachmentDeleteFollowsEditRightsAndStatusLimits()
    {
        var requisition = await SeedRequisitionAsync(WorkflowStatus.Draft);
        await SeedScopedAccessUsersAsync();
        var attachments = CreateAttachmentsController();

        SetCurrentUser(attachments, 1, UserRoles.User);
        var uploaded = await attachments.Upload(requisition.Id, PdfFile("owner.pdf"));
        var uploadedDto = Assert.IsType<AttachmentDto>(
            Assert.IsType<CreatedAtActionResult>(uploaded.Result).Value);

        SetCurrentUser(attachments, 10, UserRoles.User);
        Assert.IsType<ForbidResult>(await attachments.Delete(uploadedDto.Id));

        SetCurrentUser(attachments, 11, UserRoles.Manager);
        Assert.IsType<ForbidResult>(await attachments.Delete(uploadedDto.Id));

        SetCurrentUser(attachments, 12, UserRoles.Admin);
        Assert.IsType<ForbidResult>(await attachments.Delete(uploadedDto.Id));

        SetCurrentUser(attachments, 2, UserRoles.Manager);
        requisition.Status = nameof(WorkflowStatus.SentToClient);
        await _db.SaveChangesAsync();
        Assert.IsType<BadRequestObjectResult>(await attachments.Delete(uploadedDto.Id));

        requisition.Status = nameof(WorkflowStatus.Draft);
        await _db.SaveChangesAsync();
        Assert.IsType<NoContentResult>(await attachments.Delete(uploadedDto.Id));
        Assert.Empty(await _db.RequisitionAttachments.ToListAsync());
    }

    [Fact]
    public async Task ClientResponsePartAttachmentsMustMatchTheSentRoundPart()
    {
        var requisition = await SeedRequisitionAsync(WorkflowStatus.InProgress);
        await _controller.SetOfferType(
            requisition.Id, new SetOfferTypeRequest(nameof(OfferType.Combined)));
        await _controller.SubmitToClient(requisition.Id, new RequestSubmitRequest());
        var detail = Dto(await _controller.GetById(requisition.Id));
        var roundId = detail.ClientResponses!.Single().Id;
        await _controller.RecordClientResponse(
            requisition.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.Approved), DateTime.UtcNow, null, "Technical"));

        var attachments = CreateAttachmentsController();
        SetCurrentUser(attachments, 1, UserRoles.User);
        var linked = await attachments.Upload(
            requisition.Id, PdfFile("technical.pdf"), roundId, nameof(OfferPartType.Technical));
        var dto = Assert.IsType<AttachmentDto>(
            Assert.IsType<CreatedAtActionResult>(linked.Result).Value);
        Assert.Equal(roundId, dto.ClientResponseRoundId);
        Assert.Equal(nameof(OfferPartType.Technical), dto.PartType);

        Assert.IsType<BadRequestObjectResult>((await attachments.Upload(
            requisition.Id, PdfFile("invalid.pdf"), roundId, "Bogus")).Result);
        Assert.IsType<BadRequestObjectResult>((await attachments.Upload(
            requisition.Id, PdfFile("no-round.pdf"), null, nameof(OfferPartType.Technical))).Result);

        var legacyRequisition = await SeedRequisitionAsync(WorkflowStatus.SentToClient);
        var legacyRound = new ClientResponseRound
        {
            RequisitionId = legacyRequisition.Id,
            Status = nameof(ClientResponseStatus.Pending),
            SubmittedAt = DateTime.UtcNow,
            RecordedById = 1,
        };
        _db.ClientResponseRounds.Add(legacyRound);
        await _db.SaveChangesAsync();
        Assert.IsType<BadRequestObjectResult>((await attachments.Upload(
            legacyRequisition.Id, PdfFile("legacy.pdf"), legacyRound.Id,
            nameof(OfferPartType.Technical))).Result);
    }

    private async Task SeedScopedAccessUsersAsync()
    {
        _db.Users.AddRange(
            new AppUser
            {
                Id = 10,
                Username = "other-employee",
                DisplayName = "Other Employee",
                Role = UserRoles.User,
                PasswordHash = "dummy",
                IsActive = true,
                ManagerId = 11,
            },
            new AppUser
            {
                Id = 11,
                Username = "other-manager",
                DisplayName = "Other Manager",
                Role = UserRoles.Manager,
                PasswordHash = "dummy",
                IsActive = true,
            },
            new AppUser
            {
                Id = 12,
                Username = "admin",
                DisplayName = "Admin",
                Role = UserRoles.Admin,
                PasswordHash = "dummy",
                IsActive = true,
            });
        await _db.SaveChangesAsync();
    }

    private static void SetCurrentUser(ControllerBase controller, int id, string role)
    {
        controller.ControllerContext = new ControllerContext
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

    private static FormFile PdfFile(string fileName)
    {
        var bytes = new byte[] { 0x25, 0x50, 0x44, 0x46, 0x2D, 0x31, 0x2E, 0x34 };
        return new FormFile(new MemoryStream(bytes), 0, bytes.Length, "file", fileName)
        {
            Headers = new HeaderDictionary { ["Content-Type"] = "application/pdf" },
            ContentType = "application/pdf",
        };
    }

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
            new[] { draft.Id },
            page.Items.Select(item => item.Id));
        Assert.DoesNotContain(page.Items, item => item.Id == waitingForClient.Id);
        Assert.DoesNotContain(page.Items, item => item.Id == approvedResponse.Id);
    }

    [Fact]
    public async Task WorkflowActions_DoNotCreateNotificationsWhenDisabledByDefault()
    {
        var requisition = await SeedRequisitionAsync(WorkflowStatus.Draft);

        await _controller.SubmitForReview(
            requisition.Id,
            new SubmitForReviewRequest("Ready for manager review"));
        SetCurrentUser(2, UserRoles.Manager);
        await _controller.ReviewAction(
            requisition.Id,
            new ReviewActionRequest("approve", "Approved"));

        Assert.Equal(0, await _db.Notifications.CountAsync());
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
    public async Task ManagerCanCreateSubmitAndReviewOwnRequisition()
    {
        var clientId = await SeedClientAsync();
        SetCurrentUser(2, UserRoles.Manager);

        var created = await _controller.Create(new CreateRequisitionRequest(
            "MGR-REF", clientId, "03", "Manager request", DateTime.UtcNow.AddDays(5), null));
        var requisition = Dto(created);
        Assert.Equal(2, requisition.CreatedById);

        Assert.IsType<OkObjectResult>((await _controller.GetById(requisition.Id)).Result);
        var list = Assert.IsType<PagedResultDto<RequisitionDto>>(
            Assert.IsType<OkObjectResult>((await _controller.List()).Result).Value);
        Assert.Contains(list.Items, item => item.Id == requisition.Id);

        var submitted = await _controller.SubmitForReview(
            requisition.Id,
            new SubmitForReviewRequest("Manager submitted own draft"));
        Assert.Equal(nameof(WorkflowStatus.InReview), Dto(submitted).WorkflowStatus);

        var approved = await _controller.ReviewAction(
            requisition.Id,
            new ReviewActionRequest("approve", "Self review approved"));
        Assert.Equal(nameof(WorkflowStatus.InProgress), Dto(approved).WorkflowStatus);

        var offerType = await _controller.SetOfferType(
            requisition.Id, new SetOfferTypeRequest(nameof(OfferType.Combined)));
        Assert.Equal(nameof(OfferType.Combined), Dto(offerType).OfferType);

        var toClient = await _controller.SubmitToClient(
            requisition.Id,
            new RequestSubmitRequest("Sent to client by manager"));
        Assert.Equal(nameof(WorkflowStatus.SentToClient), Dto(toClient).WorkflowStatus);

        var recorded = await _controller.RecordClientResponse(
            requisition.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.Approved),
                DateTime.UtcNow,
                "Approved by client",
                nameof(OfferPartType.Technical)));
        Assert.Equal(nameof(WorkflowStatus.SentToClient), Dto(recorded).WorkflowStatus);

        var recordedFinancial = await _controller.RecordClientResponse(
            requisition.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.Approved),
                DateTime.UtcNow,
                "Financial approved by client",
                nameof(OfferPartType.Financial)));
        Assert.Equal(nameof(WorkflowStatus.ApprovedByClient), Dto(recordedFinancial).WorkflowStatus);

        var completed = await _controller.Complete(
            requisition.Id,
            new RequestSubmitRequest("Completed by manager"));
        Assert.IsType<ConflictObjectResult>(completed.Result);

        var started = await _controller.StartSupply(
            requisition.Id,
            new RequestSubmitRequest("Start supply"));
        Assert.Equal(nameof(WorkflowStatus.UnderSupply), Dto(started).WorkflowStatus);
        var supplied = await _controller.ConfirmSupply(
            requisition.Id,
            new RequestSubmitRequest("Supplied"));
        Assert.Equal(nameof(WorkflowStatus.Supplied), Dto(supplied).WorkflowStatus);
        Assert.Equal(nameof(RequestStatus.Completed), Dto(supplied).RequestStatus);
    }

    [Fact]
    public async Task OfferTypeIsSelectedWhileInProgressAndLocksAfterFirstSend()
    {
        var requisition = await SeedRequisitionAsync(WorkflowStatus.InProgress);
        var selected = await _controller.SetOfferType(
            requisition.Id, new SetOfferTypeRequest(nameof(OfferType.Separate)));
        Assert.Equal(nameof(OfferType.Separate), Dto(selected).OfferType);

        var changed = await _controller.SetOfferType(
            requisition.Id, new SetOfferTypeRequest(nameof(OfferType.Combined)));
        Assert.Equal(nameof(OfferType.Combined), Dto(changed).OfferType);

        var sent = await _controller.SubmitToClient(requisition.Id, new RequestSubmitRequest());
        Assert.Equal(nameof(WorkflowStatus.SentToClient), Dto(sent).WorkflowStatus);
        Assert.IsType<BadRequestObjectResult>((await _controller.SetOfferType(
            requisition.Id, new SetOfferTypeRequest(nameof(OfferType.Separate)))).Result);

        var draft = await SeedRequisitionAsync(WorkflowStatus.Draft);
        Assert.IsType<BadRequestObjectResult>((await _controller.SetOfferType(
            draft.Id, new SetOfferTypeRequest(nameof(OfferType.Combined)))).Result);

        var invalid = await SeedRequisitionAsync(WorkflowStatus.InProgress);
        Assert.IsType<BadRequestObjectResult>((await _controller.SetOfferType(
            invalid.Id, new SetOfferTypeRequest("Bogus"))).Result);

        await SeedScopedAccessUsersAsync();
        SetCurrentUser(10, UserRoles.User);
        var otherRequisition = await SeedRequisitionAsync(WorkflowStatus.InProgress);
        Assert.IsType<ForbidResult>((await _controller.SetOfferType(
            otherRequisition.Id, new SetOfferTypeRequest(nameof(OfferType.Combined)))).Result);
    }

    [Fact]
    public async Task CombinedOfferSendsBothPartsAndReviewResendsOnlyChangedPart()
    {
        var requisition = await SeedRequisitionAsync(WorkflowStatus.InProgress);
        await _controller.SetOfferType(
            requisition.Id, new SetOfferTypeRequest(nameof(OfferType.Combined)));

        var sent = Dto(await _controller.SubmitToClient(
            requisition.Id,
            new RequestSubmitRequest(null, "Technical notes", "Financial notes")));
        var firstRound = Assert.Single(sent.ClientResponses!);
        Assert.Equal(2, firstRound.Responses!.Count);
        Assert.Contains(firstRound.Responses, response =>
            response.PartType == nameof(OfferPartType.Technical) &&
            response.SubmissionNotes == "Technical notes" &&
            response.Status == nameof(ClientResponseStatus.Pending));
        Assert.Contains(firstRound.Responses, response =>
            response.PartType == nameof(OfferPartType.Financial) &&
            response.SubmissionNotes == "Financial notes" &&
            response.Status == nameof(ClientResponseStatus.Pending));

        var technicalResponse = Dto(await _controller.RecordClientResponse(
            requisition.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.Approved),
                DateTime.UtcNow,
                null,
                nameof(OfferPartType.Technical))));
        Assert.Equal(nameof(WorkflowStatus.SentToClient), technicalResponse.WorkflowStatus);
        Assert.Equal(
            nameof(ClientResponseStatus.Pending),
            Assert.Single(technicalResponse.ClientResponses!).Status);

        var financialResponse = Dto(await _controller.RecordClientResponse(
            requisition.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.ChangesRequested),
                DateTime.UtcNow,
                "Reduce the price",
                nameof(OfferPartType.Financial))));
        Assert.Equal(nameof(WorkflowStatus.InReview), financialResponse.WorkflowStatus);
        Assert.Equal(nameof(RequisitionReviewType.ClientChangesReview), financialResponse.ReviewType);
        Assert.Equal(
            nameof(ClientResponseStatus.ChangesRequested),
            Assert.Single(financialResponse.ClientResponses!).Status);

        SetCurrentUser(2, UserRoles.Manager);
        var changesApproved = await _controller.ReviewAction(
            requisition.Id, new ReviewActionRequest("approve", "Changes approved"));
        Assert.Equal(nameof(WorkflowStatus.InProgress), Dto(changesApproved).WorkflowStatus);

        SetCurrentUser(1, UserRoles.User);
        var revisedWork = await _controller.SubmitRevisedWork(
            requisition.Id, new RequestSubmitRequest());
        Assert.Equal(nameof(RequisitionReviewType.RevisedWorkReview), Dto(revisedWork).ReviewType);

        SetCurrentUser(2, UserRoles.Manager);
        var revisedApproved = Dto(await _controller.ReviewAction(
            requisition.Id, new ReviewActionRequest("approve", "Revised work approved")));
        Assert.Equal(nameof(WorkflowStatus.SentToClient), revisedApproved.WorkflowStatus);
        Assert.Equal(2, revisedApproved.ClientResponses!.Count);
        var resentRound = revisedApproved.ClientResponses!
            .OrderBy(response => response.SubmittedAt)
            .ThenBy(response => response.Id)
            .Last();
        var resentPart = Assert.Single(resentRound.Responses!);
        Assert.Equal(nameof(OfferPartType.Financial), resentPart.PartType);
        Assert.Equal(nameof(ClientResponseStatus.Pending), resentPart.Status);

        SetCurrentUser(1, UserRoles.User);
        Assert.IsType<BadRequestObjectResult>(
            (await _controller.Complete(requisition.Id, new RequestSubmitRequest())).Result);

        var finalResponse = Dto(await _controller.RecordClientResponse(
            requisition.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.Approved),
                DateTime.UtcNow,
                null,
                nameof(OfferPartType.Financial))));
        Assert.Equal(nameof(WorkflowStatus.ApprovedByClient), finalResponse.WorkflowStatus);
        var started = Dto(await _controller.StartSupply(
            requisition.Id, new RequestSubmitRequest()));
        Assert.Equal(nameof(WorkflowStatus.UnderSupply), started.WorkflowStatus);
        var supplied = Dto(await _controller.ConfirmSupply(
            requisition.Id, new RequestSubmitRequest()));
        Assert.Equal(nameof(RequestStatus.Completed), supplied.RequestStatus);
        Assert.Equal(nameof(WorkflowStatus.Supplied), supplied.WorkflowStatus);
    }

    [Fact]
    public async Task DiscountIsFinancialOnlyAndReviewResendsOnlyFinancialPart()
    {
        var requisition = await SeedRequisitionAsync(WorkflowStatus.InProgress);
        await _controller.SetOfferType(
            requisition.Id, new SetOfferTypeRequest(nameof(OfferType.Combined)));
        await _controller.SubmitToClient(requisition.Id, new RequestSubmitRequest());

        Assert.IsType<BadRequestObjectResult>((await _controller.RecordClientResponse(
            requisition.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.DiscountRequested),
                DateTime.UtcNow,
                "Discount requested",
                nameof(OfferPartType.Technical)))).Result);
        Assert.IsType<BadRequestObjectResult>((await _controller.RecordClientResponse(
            requisition.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.DiscountRequested),
                DateTime.UtcNow,
                "Discount requested"))).Result);

        var financialDiscount = Dto(await _controller.RecordClientResponse(
            requisition.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.DiscountRequested),
                DateTime.UtcNow,
                "Discount requested",
                nameof(OfferPartType.Financial))));
        Assert.Equal(nameof(WorkflowStatus.InReview), financialDiscount.WorkflowStatus);
        Assert.Equal(nameof(RequisitionReviewType.ClientChangesReview), financialDiscount.ReviewType);
        var discountRound = Assert.Single(financialDiscount.ClientResponses!);
        Assert.Equal(nameof(ClientResponseStatus.DiscountRequested), discountRound.Status);
        Assert.Contains(discountRound.Responses!, response =>
            response.PartType == nameof(OfferPartType.Financial) &&
            response.Status == nameof(ClientResponseStatus.DiscountRequested));
        Assert.Contains(discountRound.Responses!, response =>
            response.PartType == nameof(OfferPartType.Technical) &&
            response.Status == nameof(ClientResponseStatus.Pending));

        SetCurrentUser(2, UserRoles.Manager);
        var changesApproved = await _controller.ReviewAction(
            requisition.Id, new ReviewActionRequest("approve", "Discount approved"));
        Assert.Equal(nameof(WorkflowStatus.InProgress), Dto(changesApproved).WorkflowStatus);

        SetCurrentUser(1, UserRoles.User);
        await _controller.SubmitRevisedWork(requisition.Id, new RequestSubmitRequest());

        SetCurrentUser(2, UserRoles.Manager);
        var revisedApproved = Dto(await _controller.ReviewAction(
            requisition.Id, new ReviewActionRequest("approve", "Discount applied")));
        Assert.Equal(nameof(WorkflowStatus.SentToClient), revisedApproved.WorkflowStatus);
        var resentPart = Assert.Single(revisedApproved.ClientResponses!
            .OrderBy(response => response.SubmittedAt)
            .ThenBy(response => response.Id)
            .Last()
            .Responses!);
        Assert.Equal(nameof(OfferPartType.Financial), resentPart.PartType);
    }

    [Fact]
    public async Task CombinedChangesRequestedOnOnePartStartsReviewWhileOtherPartIsPending()
    {
        var requisition = await SeedRequisitionAsync(WorkflowStatus.InProgress);
        await _controller.SetOfferType(
            requisition.Id, new SetOfferTypeRequest(nameof(OfferType.Combined)));
        await _controller.SubmitToClient(requisition.Id, new RequestSubmitRequest());

        var response = Dto(await _controller.RecordClientResponse(
            requisition.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.ChangesRequested),
                DateTime.UtcNow,
                "Revise the technical scope",
                nameof(OfferPartType.Technical))));

        Assert.Equal(nameof(WorkflowStatus.InReview), response.WorkflowStatus);
        Assert.Equal(nameof(RequisitionReviewType.ClientChangesReview), response.ReviewType);
        var round = Assert.Single(response.ClientResponses!);
        Assert.Equal(nameof(ClientResponseStatus.ChangesRequested), round.Status);
        Assert.Contains(round.Responses!, part =>
            part.PartType == nameof(OfferPartType.Technical) &&
            part.Status == nameof(ClientResponseStatus.ChangesRequested));
        Assert.Contains(round.Responses!, part =>
            part.PartType == nameof(OfferPartType.Financial) &&
            part.Status == nameof(ClientResponseStatus.Pending));

        SetCurrentUser(2, UserRoles.Manager);
        var changesApproved = Dto(await _controller.ReviewAction(
            requisition.Id, new ReviewActionRequest("approve", "Changes approved")));
        Assert.Equal(nameof(WorkflowStatus.InProgress), changesApproved.WorkflowStatus);

        SetCurrentUser(1, UserRoles.User);
        await _controller.SubmitRevisedWork(requisition.Id, new RequestSubmitRequest());
        SetCurrentUser(2, UserRoles.Manager);
        var revisedApproved = Dto(await _controller.ReviewAction(
            requisition.Id, new ReviewActionRequest("approve", "Revised work approved")));
        Assert.Equal(nameof(WorkflowStatus.SentToClient), revisedApproved.WorkflowStatus);
        var resentRound = revisedApproved.ClientResponses!
            .OrderBy(item => item.SubmittedAt)
            .ThenBy(item => item.Id)
            .Last();
        var resentPart = Assert.Single(resentRound.Responses!);
        Assert.Equal(nameof(OfferPartType.Technical), resentPart.PartType);
        Assert.Equal(nameof(ClientResponseStatus.Pending), resentPart.Status);
    }

    [Fact]
    public async Task SeparateOfferSendsTechnicalThenUnlocksFinancialAfterApproval()
    {
        var requisition = await SeedRequisitionAsync(WorkflowStatus.InProgress);
        await _controller.SetOfferType(
            requisition.Id, new SetOfferTypeRequest(nameof(OfferType.Separate)));

        var sent = Dto(await _controller.SubmitToClient(
            requisition.Id, new RequestSubmitRequest(null, "Technical notes")));
        Assert.Equal(nameof(WorkflowStatus.SentToClient), sent.WorkflowStatus);
        var firstPart = Assert.Single(Assert.Single(sent.ClientResponses!).Responses!);
        Assert.Equal(nameof(OfferPartType.Technical), firstPart.PartType);
        Assert.Equal("Technical notes", firstPart.SubmissionNotes);

        Assert.IsType<BadRequestObjectResult>((await _controller.RecordClientResponse(
            requisition.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.Approved),
                DateTime.UtcNow,
                null,
                nameof(OfferPartType.Financial)))).Result);

        var technicalApproved = Dto(await _controller.RecordClientResponse(
            requisition.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.Approved),
                DateTime.UtcNow,
                "Technical approved",
                nameof(OfferPartType.Technical))));
        Assert.Equal(nameof(WorkflowStatus.InProgress), technicalApproved.WorkflowStatus);
        Assert.Null(technicalApproved.ReviewType);
        Assert.Equal(nameof(OfferType.Separate), technicalApproved.OfferType);
        Assert.IsType<BadRequestObjectResult>((await _controller.SetOfferType(
            requisition.Id, new SetOfferTypeRequest(nameof(OfferType.Combined)))).Result);

        var sentFinancial = Dto(await _controller.SubmitToClient(
            requisition.Id, new RequestSubmitRequest(null, null, "Financial notes")));
        Assert.Equal(nameof(WorkflowStatus.SentToClient), sentFinancial.WorkflowStatus);
        Assert.Equal(2, sentFinancial.ClientResponses!.Count);
        var financialPart = Assert.Single(sentFinancial.ClientResponses!
            .OrderBy(response => response.SubmittedAt)
            .ThenBy(response => response.Id)
            .Last()
            .Responses!);
        Assert.Equal(nameof(OfferPartType.Financial), financialPart.PartType);
        Assert.Equal("Financial notes", financialPart.SubmissionNotes);

        var financialApproved = Dto(await _controller.RecordClientResponse(
            requisition.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.Approved),
                DateTime.UtcNow,
                null,
                nameof(OfferPartType.Financial))));
        Assert.Equal(nameof(WorkflowStatus.ApprovedByClient), financialApproved.WorkflowStatus);

        var started = Dto(await _controller.StartSupply(
            requisition.Id, new RequestSubmitRequest()));
        Assert.Equal(nameof(WorkflowStatus.UnderSupply), started.WorkflowStatus);
        var supplied = Dto(await _controller.ConfirmSupply(
            requisition.Id, new RequestSubmitRequest()));
        Assert.Equal(nameof(RequestStatus.Completed), supplied.RequestStatus);
        Assert.Equal(nameof(WorkflowStatus.Supplied), supplied.WorkflowStatus);
    }

    [Fact]
    public async Task SeparateTechnicalRejectionAllowsCompletionWithoutFinancial()
    {
        var requisition = await SeedRequisitionAsync(WorkflowStatus.InProgress);
        await _controller.SetOfferType(
            requisition.Id, new SetOfferTypeRequest(nameof(OfferType.Separate)));
        await _controller.SubmitToClient(requisition.Id, new RequestSubmitRequest());

        var rejected = Dto(await _controller.RecordClientResponse(
            requisition.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.Rejected),
                DateTime.UtcNow,
                "Technical offer rejected",
                nameof(OfferPartType.Technical))));
        Assert.Equal(nameof(WorkflowStatus.SentToClient), rejected.WorkflowStatus);
        Assert.Equal(
            nameof(ClientResponseStatus.Rejected),
            Assert.Single(rejected.ClientResponses!).Status);

        var completed = Dto(await _controller.Complete(
            requisition.Id, new RequestSubmitRequest()));
        Assert.Equal(nameof(RequestStatus.Completed), completed.RequestStatus);
        Assert.Single(completed.ClientResponses!);
    }

    [Fact]
    public async Task CombinedRejectionOfOnePartAllowsCompletionWhileOtherPartIsPending()
    {
        var requisition = await SeedRequisitionAsync(WorkflowStatus.InProgress);
        await _controller.SetOfferType(
            requisition.Id, new SetOfferTypeRequest(nameof(OfferType.Combined)));
        await _controller.SubmitToClient(requisition.Id, new RequestSubmitRequest());

        var rejected = Dto(await _controller.RecordClientResponse(
            requisition.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.Rejected),
                DateTime.UtcNow,
                "Technical offer rejected",
                nameof(OfferPartType.Technical))));
        Assert.Equal(nameof(WorkflowStatus.SentToClient), rejected.WorkflowStatus);
        Assert.Equal(
            nameof(ClientResponseStatus.Rejected),
            Assert.Single(rejected.ClientResponses!).Status);

        var completed = Dto(await _controller.Complete(
            requisition.Id, new RequestSubmitRequest()));
        Assert.Equal(nameof(RequestStatus.Completed), completed.RequestStatus);
    }

    [Fact]
    public async Task CombinedFirstSendAssignsSharedNumberAndRevisionZeroToBothParts()
    {
        var requisition = await SeedRequisitionAsync(WorkflowStatus.InProgress);
        await _controller.SetOfferType(
            requisition.Id, new SetOfferTypeRequest(nameof(OfferType.Combined)));

        var sent = Dto(await _controller.SubmitToClient(
            requisition.Id, new RequestSubmitRequest()));
        var year = DateTime.UtcNow.Year;
        var parts = Assert.Single(sent.ClientResponses!).Responses!;
        var technical = parts.Single(part => part.PartType == nameof(OfferPartType.Technical));
        var financial = parts.Single(part => part.PartType == nameof(OfferPartType.Financial));

        Assert.Equal($"OT-{year:D4}-0001", technical.OfferNumber);
        Assert.Equal(0, technical.OfferRevision);
        Assert.Equal($"OF-{year:D4}-0001", financial.OfferNumber);
        Assert.Equal(0, financial.OfferRevision);

        var audit = sent.AuditLogs!.Single(log => log.Action == "SubmittedToClient");
        Assert.Equal(
            $"OT-{year:D4}-0001 | OF-{year:D4}-0001",
            audit.OfferReference);
    }

    [Fact]
    public async Task ResendingPartIncrementsOnlyThatPartRevisionAndKeepsNumber()
    {
        var requisition = await SeedRequisitionAsync(WorkflowStatus.InProgress);
        await _controller.SetOfferType(
            requisition.Id, new SetOfferTypeRequest(nameof(OfferType.Combined)));
        await _controller.SubmitToClient(requisition.Id, new RequestSubmitRequest());
        var year = DateTime.UtcNow.Year;

        await _controller.RecordClientResponse(
            requisition.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.Approved),
                DateTime.UtcNow,
                null,
                nameof(OfferPartType.Technical)));
        await _controller.RecordClientResponse(
            requisition.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.ChangesRequested),
                DateTime.UtcNow,
                "Reduce price",
                nameof(OfferPartType.Financial)));

        SetCurrentUser(2, UserRoles.Manager);
        await _controller.ReviewAction(
            requisition.Id, new ReviewActionRequest("approve", "Changes approved"));
        SetCurrentUser(1, UserRoles.User);
        await _controller.SubmitRevisedWork(requisition.Id, new RequestSubmitRequest());
        SetCurrentUser(2, UserRoles.Manager);
        var firstResend = Dto(await _controller.ReviewAction(
            requisition.Id, new ReviewActionRequest("approve", "Revised work approved")));

        var firstResendRound = firstResend.ClientResponses!
            .OrderBy(round => round.SubmittedAt)
            .ThenBy(round => round.Id)
            .Last();
        var resentFinancial = Assert.Single(firstResendRound.Responses!);
        Assert.Equal(nameof(OfferPartType.Financial), resentFinancial.PartType);
        Assert.Equal($"OF-{year:D4}-0001", resentFinancial.OfferNumber);
        Assert.Equal(1, resentFinancial.OfferRevision);

        var allParts = firstResend.ClientResponses!
            .SelectMany(round => round.Responses ?? [])
            .ToList();
        var technical = allParts.Single(part => part.PartType == nameof(OfferPartType.Technical));
        Assert.Equal($"OT-{year:D4}-0001", technical.OfferNumber);
        Assert.Equal(0, technical.OfferRevision);
        var resendAudit = firstResend.AuditLogs!
            .Where(log => log.Action == "ReviewApproved")
            .OrderByDescending(log => log.CreatedAt)
            .ThenByDescending(log => log.Id)
            .First();
        Assert.Equal($"OF-{year:D4}-0001 rev. 01", resendAudit.OfferReference);

        SetCurrentUser(1, UserRoles.User);
        await _controller.RecordClientResponse(
            requisition.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.DiscountRequested),
                DateTime.UtcNow,
                "Discount requested",
                nameof(OfferPartType.Financial)));
        SetCurrentUser(2, UserRoles.Manager);
        await _controller.ReviewAction(
            requisition.Id, new ReviewActionRequest("approve", "Discount approved"));
        SetCurrentUser(1, UserRoles.User);
        await _controller.SubmitRevisedWork(requisition.Id, new RequestSubmitRequest());
        SetCurrentUser(2, UserRoles.Manager);
        var secondResend = Dto(await _controller.ReviewAction(
            requisition.Id, new ReviewActionRequest("approve", "Discount applied")));
        var latestFinancial = secondResend.ClientResponses!
            .SelectMany(round => round.Responses ?? [])
            .Where(part => part.PartType == nameof(OfferPartType.Financial))
            .OrderByDescending(part => part.OfferRevision)
            .First();
        Assert.Equal($"OF-{year:D4}-0001", latestFinancial.OfferNumber);
        Assert.Equal(2, latestFinancial.OfferRevision);
    }

    [Fact]
    public async Task SeparateFinancialSendSharesRequisitionSequenceAndStartsAtRevisionZero()
    {
        var requisition = await SeedRequisitionAsync(WorkflowStatus.InProgress);
        await _controller.SetOfferType(
            requisition.Id, new SetOfferTypeRequest(nameof(OfferType.Separate)));

        var sentTechnical = Dto(await _controller.SubmitToClient(
            requisition.Id, new RequestSubmitRequest()));
        var technical = Assert.Single(Assert.Single(sentTechnical.ClientResponses!).Responses!);
        var year = DateTime.UtcNow.Year;
        Assert.Equal($"OT-{year:D4}-0001", technical.OfferNumber);
        Assert.Equal(0, technical.OfferRevision);

        await _controller.RecordClientResponse(
            requisition.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.Approved),
                DateTime.UtcNow,
                null,
                nameof(OfferPartType.Technical)));
        var sentFinancial = Dto(await _controller.SubmitToClient(
            requisition.Id, new RequestSubmitRequest()));
        var financial = Assert.Single(sentFinancial.ClientResponses!
            .OrderBy(round => round.SubmittedAt)
            .ThenBy(round => round.Id)
            .Last()
            .Responses!);
        Assert.Equal($"OF-{year:D4}-0001", financial.OfferNumber);
        Assert.Equal(0, financial.OfferRevision);
    }

    [Fact]
    public async Task ListAndStatsSearchFindOfferNumberAndRevision()
    {
        var requisition = await SeedRequisitionAsync(WorkflowStatus.InProgress);
        await _controller.SetOfferType(
            requisition.Id, new SetOfferTypeRequest(nameof(OfferType.Combined)));
        await _controller.SubmitToClient(requisition.Id, new RequestSubmitRequest());
        var year = DateTime.UtcNow.Year;

        async Task AssertSearchMatchesAsync(string term)
        {
            var listResult = await _controller.List(search: term);
            var page = Assert.IsType<PagedResultDto<RequisitionDto>>(
                Assert.IsType<OkObjectResult>(listResult.Result).Value);
            Assert.Equal(requisition.Id, Assert.Single(page.Items).Id);

            var statsResult = await _controller.Stats(search: term);
            var stats = Assert.IsType<RequisitionStatsDto>(
                Assert.IsType<OkObjectResult>(statsResult.Result).Value);
            Assert.Equal(1, stats.TotalCount);
        }

        foreach (var term in new[]
                 {
                     $"OT-{year:D4}-0001",
                     $"ot-{year:D4}-0001",
                     $"OF-{year:D4}-0001",
                     $"OF-{year:D4}-0001 rev. 00",
                 })
        {
            await AssertSearchMatchesAsync(term);
        }

        await _controller.RecordClientResponse(
            requisition.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.Approved),
                DateTime.UtcNow,
                null,
                nameof(OfferPartType.Technical)));
        await _controller.RecordClientResponse(
            requisition.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.ChangesRequested),
                DateTime.UtcNow,
                "Reduce price",
                nameof(OfferPartType.Financial)));
        SetCurrentUser(2, UserRoles.Manager);
        await _controller.ReviewAction(
            requisition.Id, new ReviewActionRequest("approve", "Changes approved"));
        SetCurrentUser(1, UserRoles.User);
        await _controller.SubmitRevisedWork(requisition.Id, new RequestSubmitRequest());
        SetCurrentUser(2, UserRoles.Manager);
        await _controller.ReviewAction(
            requisition.Id, new ReviewActionRequest("approve", "Revised work approved"));
        SetCurrentUser(1, UserRoles.User);

        await AssertSearchMatchesAsync($"OF-{year:D4}-0001 rev. 01");

        var missResult = await _controller.List(search: $"OT-{year:D4}-0002");
        var missPage = Assert.IsType<PagedResultDto<RequisitionDto>>(
            Assert.IsType<OkObjectResult>(missResult.Result).Value);
        Assert.Empty(missPage.Items);

        var revisionMissResult = await _controller.List(
            search: $"OF-{year:D4}-0001 rev. 02");
        var revisionMissPage = Assert.IsType<PagedResultDto<RequisitionDto>>(
            Assert.IsType<OkObjectResult>(revisionMissResult.Result).Value);
        Assert.Empty(revisionMissPage.Items);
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

    private RequisitionsController CreateController(bool notificationsEnabled)
    {
        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Notifications:Enabled"] = notificationsEnabled ? "true" : "false",
            })
            .Build();
        return new RequisitionsController(
            _db,
            CreateStorage(),
            NullLogger<RequisitionsController>.Instance,
            config);
    }

    [Fact]
    public async Task SecondPartApprovalAutoTransitionsToApprovedByClientWithAuditAndDeterministicNotification()
    {
        var controller = CreateController(notificationsEnabled: true);
        SetCurrentUser(controller, 1, UserRoles.User);
        var requisition = await SeedRequisitionAsync(WorkflowStatus.InProgress);
        await controller.SetOfferType(
            requisition.Id, new SetOfferTypeRequest(nameof(OfferType.Combined)));
        await controller.SubmitToClient(requisition.Id, new RequestSubmitRequest());

        await controller.RecordClientResponse(
            requisition.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.Approved), DateTime.UtcNow, null, nameof(OfferPartType.Technical)));
        var result = await controller.RecordClientResponse(
            requisition.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.Approved), DateTime.UtcNow, null, nameof(OfferPartType.Financial)));

        var dto = Assert.IsType<RequisitionDto>(
            Assert.IsType<OkObjectResult>(result.Result).Value);
        Assert.Equal(nameof(WorkflowStatus.ApprovedByClient), dto.WorkflowStatus);
        Assert.Equal(nameof(RequestStatus.Active), dto.RequestStatus);
        Assert.Contains(await _db.RequisitionAuditLogs.ToListAsync(), log => log.Action == "ApprovedByClient");

        var notifications = await _db.Notifications
            .Where(notification => notification.Type == NotificationTypes.ApprovedByClient)
            .OrderBy(notification => notification.RecipientUserId)
            .ToListAsync();
        Assert.Equal(2, notifications.Count);
        Assert.Equal($"ApprovedByClient:{requisition.Id}:1", notifications[0].DedupKey);
        Assert.Equal($"ApprovedByClient:{requisition.Id}:2", notifications[1].DedupKey);
    }

    [Fact]
    public async Task WholeRoundApprovalAutoTransitionsToApprovedByClient()
    {
        var controller = CreateController(notificationsEnabled: true);
        SetCurrentUser(controller, 1, UserRoles.User);
        var requisition = await SeedRequisitionAsync(WorkflowStatus.SentToClient);
        _db.ClientResponseRounds.Add(new ClientResponseRound
        {
            RequisitionId = requisition.Id,
            Status = nameof(ClientResponseStatus.Pending),
            SubmittedAt = DateTime.UtcNow,
            SubmittedById = 1,
        });
        await _db.SaveChangesAsync();

        var result = await controller.RecordClientResponse(
            requisition.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.Approved), DateTime.UtcNow, "Legacy approval"));

        var dto = Assert.IsType<RequisitionDto>(
            Assert.IsType<OkObjectResult>(result.Result).Value);
        Assert.Equal(nameof(WorkflowStatus.ApprovedByClient), dto.WorkflowStatus);
        Assert.Contains(await _db.RequisitionAuditLogs.ToListAsync(), log => log.Action == "ApprovedByClient");
        Assert.Contains(await _db.Notifications.ToListAsync(), notification =>
            notification.Type == NotificationTypes.ApprovedByClient &&
            notification.DedupKey == $"ApprovedByClient:{requisition.Id}:1");
    }

    [Fact]
    public async Task CompleteCannotCloseBothApprovedRequestAndTransitionsToApprovedByClient()
    {
        var requisition = await SeedRequisitionAsync(WorkflowStatus.SentToClient);
        _db.ClientResponseRounds.Add(new ClientResponseRound
        {
            RequisitionId = requisition.Id,
            Status = nameof(ClientResponseStatus.Approved),
            SubmittedAt = DateTime.UtcNow,
            Responses =
            {
                new ClientPartResponse
                {
                    PartType = nameof(OfferPartType.Technical),
                    Status = nameof(ClientResponseStatus.Approved),
                },
                new ClientPartResponse
                {
                    PartType = nameof(OfferPartType.Financial),
                    Status = nameof(ClientResponseStatus.Approved),
                },
            },
        });
        await _db.SaveChangesAsync();

        var result = await _controller.Complete(requisition.Id, new RequestSubmitRequest("Close"));

        var dto = Assert.IsType<RequisitionDto>(
            Assert.IsType<OkObjectResult>(result.Result).Value);
        Assert.Equal(nameof(WorkflowStatus.ApprovedByClient), dto.WorkflowStatus);
        Assert.Equal(nameof(RequestStatus.Active), dto.RequestStatus);
        Assert.Null(dto.CompletedAt);
        Assert.IsType<ConflictObjectResult>(
            (await _controller.Complete(requisition.Id, new RequestSubmitRequest("Close again"))).Result);
    }

    [Fact]
    public async Task SupplyTransitionsValidateStageAndConfirmSupplyIsIdempotent()
    {
        var controller = CreateController(notificationsEnabled: true);
        SetCurrentUser(controller, 1, UserRoles.User);
        var requisition = await SeedRequisitionAsync(WorkflowStatus.ApprovedByClient);
        await SeedScopedAccessUsersAsync();
        SetCurrentUser(controller, 10, UserRoles.User);
        Assert.IsType<ForbidResult>((await controller.StartSupply(
            requisition.Id, new RequestSubmitRequest())).Result);
        SetCurrentUser(controller, 1, UserRoles.User);

        Assert.IsType<ConflictObjectResult>((await controller.ConfirmSupply(
            requisition.Id, new RequestSubmitRequest())).Result);
        var started = await controller.StartSupply(
            requisition.Id, new RequestSubmitRequest("Start supply"));
        Assert.Equal(nameof(WorkflowStatus.UnderSupply), Dto(started).WorkflowStatus);
        Assert.IsType<ConflictObjectResult>((await controller.StartSupply(
            requisition.Id, new RequestSubmitRequest("Start again"))).Result);

        var supplied = await controller.ConfirmSupply(
            requisition.Id, new RequestSubmitRequest("Done"));
        var dto = Dto(supplied);
        Assert.Equal(nameof(WorkflowStatus.Supplied), dto.WorkflowStatus);
        Assert.Equal(nameof(RequestStatus.Completed), dto.RequestStatus);
        Assert.NotNull(dto.CompletedAt);
        var auditCount = await _db.RequisitionAuditLogs.CountAsync(log => log.Action == "SupplyConfirmed");
        var notificationCount = await _db.Notifications.CountAsync(
            notification => notification.Type == NotificationTypes.Supplied);

        var repeated = await controller.ConfirmSupply(
            requisition.Id, new RequestSubmitRequest("Done again"));
        Assert.IsType<OkObjectResult>(repeated.Result);
        Assert.Equal(auditCount, await _db.RequisitionAuditLogs.CountAsync(log => log.Action == "SupplyConfirmed"));
        Assert.Equal(notificationCount, await _db.Notifications.CountAsync(
            notification => notification.Type == NotificationTypes.Supplied));
        Assert.Contains(await _db.Notifications.ToListAsync(), notification =>
            notification.Type == NotificationTypes.Supplied &&
            notification.DedupKey == $"Supplied:{requisition.Id}:1");
    }

    [Fact]
    public async Task OfferWorkspacePreviewAndDraftSaveDeleteDoNotAllocateOrChangeWorkflow()
    {
        var requisition = await SeedRequisitionAsync(WorkflowStatus.InProgress);
        var year = DateTime.UtcNow.Year;
        _db.OfferSequences.Add(new OfferSequence { Year = year, CurrentValue = 4 });
        await _db.SaveChangesAsync();

        var workspaceResult = await _controller.GetOfferWorkspace(requisition.Id);
        var workspace = Assert.IsType<OfferWorkspaceDto>(
            Assert.IsType<OkObjectResult>(workspaceResult.Result).Value);
        Assert.Empty(workspace.Drafts);
        Assert.Equal($"OT-{year:D4}-0005", workspace.ExpectedTechnicalNumber);
        Assert.Equal($"OF-{year:D4}-0005", workspace.ExpectedFinancialNumber);

        Assert.IsType<BadRequestObjectResult>(
            (await _controller.SubmitToClient(requisition.Id, new RequestSubmitRequest())).Result);

        var savedResult = await _controller.SaveOfferDraft(
            requisition.Id, nameof(OfferPartType.Technical), new SaveOfferDraftRequest("ملاحظات فنية"));
        var saved = Assert.IsType<OfferWorkspaceDto>(
            Assert.IsType<OkObjectResult>(savedResult.Result).Value);
        var technicalDraft = Assert.Single(saved.Drafts);
        Assert.Equal(nameof(OfferPartType.Technical), technicalDraft.PartType);
        Assert.Equal("ملاحظات فنية", technicalDraft.Notes);

        await _controller.SaveOfferDraft(
            requisition.Id, nameof(OfferPartType.Technical), new SaveOfferDraftRequest("محدثة"));
        await _controller.SaveOfferDraft(
            requisition.Id, nameof(OfferPartType.Financial), new SaveOfferDraftRequest(null));
        Assert.Equal(2, await _db.OfferDrafts.CountAsync());
        Assert.Equal(
            "محدثة",
            (await _db.OfferDrafts.AsNoTracking().SingleAsync(draft =>
                draft.RequisitionId == requisition.Id &&
                draft.PartType == nameof(OfferPartType.Technical))).Notes);

        var persisted = await _db.PurchaseRequisitions.AsNoTracking()
            .SingleAsync(item => item.Id == requisition.Id);
        Assert.Null(persisted.OfferSequenceYear);
        Assert.Null(persisted.OfferSequenceValue);
        Assert.Null(persisted.OfferType);
        Assert.Equal(nameof(WorkflowStatus.InProgress), persisted.Status);
        Assert.Equal(nameof(RequestStatus.Active), persisted.RequestStatus);
        Assert.Equal(
            4,
            (await _db.OfferSequences.AsNoTracking().SingleAsync(sequence => sequence.Year == year)).CurrentValue);
        Assert.Empty(await _db.ClientResponseRounds.AsNoTracking()
            .Where(round => round.RequisitionId == requisition.Id)
            .ToListAsync());
        Assert.Empty(await _db.RequisitionAuditLogs.AsNoTracking()
            .Where(log => log.RequisitionId == requisition.Id)
            .ToListAsync());

        Assert.IsType<NoContentResult>(await _controller.DeleteOfferDraft(
            requisition.Id, nameof(OfferPartType.Technical)));
        Assert.Equal(1, await _db.OfferDrafts.CountAsync());
        Assert.Equal(
            4,
            (await _db.OfferSequences.AsNoTracking().SingleAsync(sequence => sequence.Year == year)).CurrentValue);
        var afterDelete = await _db.PurchaseRequisitions.AsNoTracking()
            .SingleAsync(item => item.Id == requisition.Id);
        Assert.Equal(nameof(WorkflowStatus.InProgress), afterDelete.Status);
        Assert.Null(afterDelete.OfferSequenceValue);
    }

    [Fact]
    public async Task CombinedSubmitAllocatesOnceAndRemovesSentDrafts()
    {
        var requisition = await SeedRequisitionAsync(WorkflowStatus.InProgress);
        var year = DateTime.UtcNow.Year;
        await _controller.SaveOfferDraft(
            requisition.Id, nameof(OfferPartType.Technical), new SaveOfferDraftRequest("فني"));
        await _controller.SaveOfferDraft(
            requisition.Id, nameof(OfferPartType.Financial), new SaveOfferDraftRequest("مالي"));
        await _controller.SetOfferType(
            requisition.Id, new SetOfferTypeRequest(nameof(OfferType.Combined)));

        var sent = Dto(await _controller.SubmitToClient(
            requisition.Id, new RequestSubmitRequest()));
        var parts = Assert.Single(sent.ClientResponses!).Responses!;
        Assert.Equal(
            $"OT-{year:D4}-0001",
            parts.Single(part => part.PartType == nameof(OfferPartType.Technical)).OfferNumber);
        Assert.Equal(
            $"OF-{year:D4}-0001",
            parts.Single(part => part.PartType == nameof(OfferPartType.Financial)).OfferNumber);
        Assert.Equal(
            1,
            await _db.OfferSequences.AsNoTracking()
                .Where(sequence => sequence.Year == year)
                .Select(sequence => sequence.CurrentValue)
                .SingleAsync());
        Assert.Equal(0, await _db.OfferDrafts.CountAsync());
        var persisted = await _db.PurchaseRequisitions.AsNoTracking()
            .SingleAsync(item => item.Id == requisition.Id);
        Assert.Equal(year, persisted.OfferSequenceYear);
        Assert.Equal(1, persisted.OfferSequenceValue);
    }

    [Fact]
    public async Task FailedSubmitRollsBackOfferSequenceSendAndDraftRemoval()
    {
        var requisition = await SeedRequisitionAsync(WorkflowStatus.InProgress);
        var year = DateTime.UtcNow.Year;
        _db.OfferSequences.Add(new OfferSequence { Year = year, CurrentValue = 7 });
        await _db.SaveChangesAsync();
        await _controller.SetOfferType(
            requisition.Id, new SetOfferTypeRequest(nameof(OfferType.Combined)));
        await _controller.SaveOfferDraft(
            requisition.Id, nameof(OfferPartType.Technical), new SaveOfferDraftRequest("فني"));
        await _controller.SaveOfferDraft(
            requisition.Id, nameof(OfferPartType.Financial), new SaveOfferDraftRequest("مالي"));

        await _db.Database.ExecuteSqlRawAsync(
            "CREATE TRIGGER fail_client_response_round_insert " +
            "BEFORE INSERT ON \"ClientResponseRounds\" " +
            "BEGIN SELECT RAISE(ABORT, 'simulated send failure'); END;");

        await Assert.ThrowsAsync<DbUpdateException>(() =>
            _controller.SubmitToClient(requisition.Id, new RequestSubmitRequest()));

        Assert.Equal(
            7,
            await _db.OfferSequences.AsNoTracking()
                .Where(sequence => sequence.Year == year)
                .Select(sequence => sequence.CurrentValue)
                .SingleAsync());
        var persisted = await _db.PurchaseRequisitions.AsNoTracking()
            .SingleAsync(item => item.Id == requisition.Id);
        Assert.Null(persisted.OfferSequenceYear);
        Assert.Null(persisted.OfferSequenceValue);
        Assert.Equal(nameof(WorkflowStatus.InProgress), persisted.Status);
        Assert.Equal(nameof(RequestStatus.Active), persisted.RequestStatus);
        Assert.Equal(0, await _db.ClientResponseRounds.AsNoTracking()
            .CountAsync(round => round.RequisitionId == requisition.Id));
        Assert.Equal(0, await _db.RequisitionAuditLogs.AsNoTracking()
            .CountAsync(log => log.RequisitionId == requisition.Id && log.Action == "SubmittedToClient"));
        Assert.Equal(2, await _db.OfferDrafts.AsNoTracking()
            .CountAsync(draft => draft.RequisitionId == requisition.Id));

        await _db.Database.ExecuteSqlRawAsync("DROP TRIGGER fail_client_response_round_insert;");
        var sent = Dto(await _controller.SubmitToClient(requisition.Id, new RequestSubmitRequest()));
        var parts = Assert.Single(sent.ClientResponses!).Responses!;
        Assert.All(parts, part =>
            Assert.EndsWith($"-{year:D4}-0008", part.OfferNumber));
        Assert.Equal(8, await _db.OfferSequences.AsNoTracking()
            .Where(sequence => sequence.Year == year)
            .Select(sequence => sequence.CurrentValue)
            .SingleAsync());
    }

    [Fact]
    public async Task SeparateTechnicalSendKeepsFinancialDraftAndDeferredSendReusesStoredSequence()
    {
        var requisition = await SeedRequisitionAsync(WorkflowStatus.InProgress);
        var year = DateTime.UtcNow.Year;
        await _controller.SetOfferType(
            requisition.Id, new SetOfferTypeRequest(nameof(OfferType.Separate)));
        await _controller.SaveOfferDraft(
            requisition.Id, nameof(OfferPartType.Technical), new SaveOfferDraftRequest("فني"));
        await _controller.SaveOfferDraft(
            requisition.Id, nameof(OfferPartType.Financial), new SaveOfferDraftRequest("مالي"));

        var sentTechnical = Dto(await _controller.SubmitToClient(
            requisition.Id, new RequestSubmitRequest()));
        var technicalPart = Assert.Single(Assert.Single(sentTechnical.ClientResponses!).Responses!);
        Assert.Equal($"OT-{year:D4}-0001", technicalPart.OfferNumber);
        Assert.Equal(0, technicalPart.OfferRevision);
        Assert.Equal(
            1,
            await _db.OfferSequences.AsNoTracking()
                .Where(sequence => sequence.Year == year)
                .Select(sequence => sequence.CurrentValue)
                .SingleAsync());
        var remainingDraft = await _db.OfferDrafts.AsNoTracking()
            .SingleAsync(draft => draft.RequisitionId == requisition.Id);
        Assert.Equal(nameof(OfferPartType.Financial), remainingDraft.PartType);
        Assert.Equal("مالي", remainingDraft.Notes);

        await _controller.RecordClientResponse(
            requisition.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.Approved),
                DateTime.UtcNow,
                null,
                nameof(OfferPartType.Technical)));
        var inProgress = await _db.PurchaseRequisitions.AsNoTracking()
            .SingleAsync(item => item.Id == requisition.Id);
        Assert.Equal(nameof(WorkflowStatus.InProgress), inProgress.Status);

        var workspaceResult = await _controller.GetOfferWorkspace(requisition.Id);
        var workspace = Assert.IsType<OfferWorkspaceDto>(
            Assert.IsType<OkObjectResult>(workspaceResult.Result).Value);
        Assert.Equal($"OF-{year:D4}-0001", workspace.ExpectedFinancialNumber);
        Assert.Equal("مالي", Assert.Single(workspace.Drafts).Notes);

        var sentFinancial = Dto(await _controller.SubmitToClient(
            requisition.Id, new RequestSubmitRequest()));
        var latestRound = sentFinancial.ClientResponses!
            .OrderBy(round => round.SubmittedAt)
            .ThenBy(round => round.Id)
            .Last();
        var financialPart = Assert.Single(latestRound.Responses!);
        Assert.Equal($"OF-{year:D4}-0001", financialPart.OfferNumber);
        Assert.Equal(0, financialPart.OfferRevision);
        Assert.Equal(
            1,
            await _db.OfferSequences.AsNoTracking()
                .Where(sequence => sequence.Year == year)
                .Select(sequence => sequence.CurrentValue)
                .SingleAsync());
        Assert.Equal(0, await _db.OfferDrafts.CountAsync());
    }

    [Fact]
    public async Task OfferDraftEndpointsAreOwnerOnlyAndBlockedOutsidePreparation()
    {
        await SeedScopedAccessUsersAsync();
        var requisition = await SeedRequisitionAsync(WorkflowStatus.InProgress);

        SetCurrentUser(2, UserRoles.Manager);
        Assert.IsType<ForbidResult>((await _controller.GetOfferWorkspace(requisition.Id)).Result);
        Assert.IsType<ForbidResult>((await _controller.SaveOfferDraft(
            requisition.Id,
            nameof(OfferPartType.Technical),
            new SaveOfferDraftRequest("x"))).Result);
        Assert.IsType<ForbidResult>(await _controller.DeleteOfferDraft(
            requisition.Id, nameof(OfferPartType.Technical)));

        SetCurrentUser(11, UserRoles.Manager);
        Assert.IsType<ForbidResult>((await _controller.SaveOfferDraft(
            requisition.Id,
            nameof(OfferPartType.Technical),
            new SaveOfferDraftRequest("x"))).Result);
        SetCurrentUser(10, UserRoles.User);
        Assert.IsType<ForbidResult>((await _controller.SaveOfferDraft(
            requisition.Id,
            nameof(OfferPartType.Technical),
            new SaveOfferDraftRequest("x"))).Result);
        SetCurrentUser(12, UserRoles.Admin);
        Assert.IsType<ForbidResult>((await _controller.SaveOfferDraft(
            requisition.Id,
            nameof(OfferPartType.Technical),
            new SaveOfferDraftRequest("x"))).Result);
        Assert.IsType<ForbidResult>((await _controller.GetOfferWorkspace(requisition.Id)).Result);

        SetCurrentUser(1, UserRoles.User);
        Assert.IsType<OkObjectResult>((await _controller.SaveOfferDraft(
            requisition.Id,
            nameof(OfferPartType.Technical),
            new SaveOfferDraftRequest("x"))).Result);
        Assert.IsType<BadRequestObjectResult>((await _controller.SaveOfferDraft(
            requisition.Id, "Unknown", new SaveOfferDraftRequest("x"))).Result);

        var draftStatus = await SeedRequisitionAsync(WorkflowStatus.Draft);
        Assert.IsType<BadRequestObjectResult>((await _controller.SaveOfferDraft(
            draftStatus.Id,
            nameof(OfferPartType.Technical),
            new SaveOfferDraftRequest("x"))).Result);

        var sentToClient = await SeedRequisitionAsync(WorkflowStatus.SentToClient);
        Assert.IsType<BadRequestObjectResult>((await _controller.SaveOfferDraft(
            sentToClient.Id,
            nameof(OfferPartType.Technical),
            new SaveOfferDraftRequest("x"))).Result);

        var revision = await SeedRequisitionAsync(WorkflowStatus.InProgress);
        _db.ClientResponseRounds.Add(new ClientResponseRound
        {
            RequisitionId = revision.Id,
            Status = nameof(ClientResponseStatus.ChangesRequested),
            SubmittedAt = DateTime.UtcNow.AddDays(-1),
            Responses =
            {
                new ClientPartResponse
                {
                    PartType = nameof(OfferPartType.Technical),
                    Status = nameof(ClientResponseStatus.ChangesRequested),
                },
            },
        });
        await _db.SaveChangesAsync();
        Assert.IsType<BadRequestObjectResult>((await _controller.SaveOfferDraft(
            revision.Id,
            nameof(OfferPartType.Financial),
            new SaveOfferDraftRequest("x"))).Result);
    }

    private LocalFileStorage CreateStorage() =>
        new(Path.Combine(_contentRoot, "uploads"));

    private AttachmentsController CreateAttachmentsController() =>
        new(_db, CreateStorage(), NullLogger<AttachmentsController>.Instance);
}
