using System.Security.Claims;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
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
            },
            new AppUser
            {
                Id = 3,
                Username = "other-manager",
                DisplayName = "Other Manager",
                Role = UserRoles.Manager,
                PasswordHash = "dummy",
                IsActive = true,
            });
        _db.SaveChanges();
        _controller = new RequisitionsController(
            _db,
            new FakeEnvironment(_contentRoot),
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
                    new Claim("display_name", id switch
                    {
                        1 => "Assigned Employee",
                        2 => "Responsible Manager",
                        _ => "Other Manager",
                    }),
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
        OfferVersionStatus technicalStatus = OfferVersionStatus.Draft,
        OfferVersionStatus financialStatus = OfferVersionStatus.Draft,
        RequestStatus requestStatus = RequestStatus.Active,
        OfferMode? offerMode = null,
        string? identifier = null,
        string? externalRef = null,
        string? title = null)
    {
        if (_clientId == 0) await SeedClientAsync();
        var requisition = new PurchaseRequisition
        {
            Identifier = identifier ?? $"S-03-{_db.PurchaseRequisitions.Count() + 1:D5}",
            ExternalRef = externalRef ?? "REF-1",
            ClientId = _clientId,
            SectorCode = "03",
            Title = title ?? "طلب اختبار",
            DueDate = DateTime.UtcNow.AddDays(7),
            RequestStatus = requestStatus.ToString(),
            OfferMode = offerMode?.ToString(),
            CreatedById = 1,
        };
        requisition.Parts.Add(BuildPart(OfferPartType.Technical, technicalStatus));
        requisition.Parts.Add(BuildPart(OfferPartType.Financial, financialStatus));
        _db.PurchaseRequisitions.Add(requisition);
        await _db.SaveChangesAsync();
        return requisition;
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

    private async Task<ClientPartResponse> AddResponseAsync(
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
            SubmittedAt = DateTime.UtcNow.AddMinutes(-1),
        };
        _db.ClientResponseRounds.Add(round);
        await _db.SaveChangesAsync();
        var response = new ClientPartResponse
        {
            ClientResponseRoundId = round.Id,
            OfferPartVersionId = version.Id,
            Status = status.ToString(),
            ResponseDate = status == ClientResponseStatus.Pending ? null : DateTime.UtcNow,
            RecordedById = status == ClientResponseStatus.Pending ? null : 1,
        };
        _db.ClientPartResponses.Add(response);
        await _db.SaveChangesAsync();
        return response;
    }

    private static RequisitionDto Dto(ActionResult<RequisitionDto> result) =>
        Assert.IsType<RequisitionDto>(Assert.IsAssignableFrom<ObjectResult>(result.Result).Value);

    private static RequisitionDto RequireOk(ActionResult<RequisitionDto> result) => Dto(result);

    private static OfferPartVersionDto Version(RequisitionDto dto, OfferPartType type, int number = 1) =>
        dto.Parts!.Single(part => part.PartType == type.ToString())
            .Versions.Single(version => version.VersionNumber == number);

    private async Task<RequisitionDto> CreateAndApproveBothAsync(
        string externalRef = "REF-1",
        bool sendToClient = false)
    {
        var clientId = _clientId == 0 ? await SeedClientAsync() : _clientId;
        var created = RequireOk(await _controller.Create(new CreateRequisitionRequest(
            externalRef, clientId, "03", "طلب اختبار", DateTime.UtcNow.AddDays(5), null)));
        foreach (var type in new[] { OfferPartType.Technical, OfferPartType.Financial })
        {
            var version = Version(created, type);
            created = RequireOk(await _controller.SubmitVersionForReview(
                created.Id, type.ToString(), version.Id, new SubmitForReviewRequest("جاهز للمراجعة")));
        }

        SetCurrentUser(2, UserRoles.Manager);
        foreach (var type in new[] { OfferPartType.Technical, OfferPartType.Financial })
        {
            var version = Version(created, type);
            created = RequireOk(await _controller.ReviewVersion(
                created.Id, type.ToString(), version.Id,
                new ReviewActionRequest("approve", "معتمد")));
        }

        SetCurrentUser(1, UserRoles.User);
        if (sendToClient)
        {
            created = RequireOk(await _controller.SubmitToClient(
                created.Id,
                new SubmitToClientRequest(
                    new List<string> { nameof(OfferPartType.Technical), nameof(OfferPartType.Financial) },
                    "تم الإرسال")));
        }
        return created;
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
        await SeedRequisitionAsync(identifier: "S-03-00001", externalRef: "CUST-REF-42", title: "مضخة هيدروليكية فريدة");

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
        var requisition = await SeedRequisitionAsync();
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
        var requisition = await SeedRequisitionAsync();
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

    [Fact]
    public async Task GetById_UsesTheSameScopeAsTheRequisitionsList()
    {
        var requisition = await SeedRequisitionAsync();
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
        var requisition = await SeedRequisitionAsync(OfferVersionStatus.InReview);
        await SeedScopedAccessUsersAsync();
        var technical = requisition.Parts.Single(part => part.PartType == nameof(OfferPartType.Technical));
        var version = technical.Versions.Single();
        SetCurrentUser(12, UserRoles.Admin);

        Assert.IsType<ForbidResult>((await _controller.List()).Result);
        Assert.IsType<ForbidResult>((await _controller.Stats()).Result);
        Assert.IsType<ForbidResult>((await _controller.GetById(requisition.Id)).Result);
        Assert.IsType<ForbidResult>((await _controller.Create(
            new CreateRequisitionRequest("REF", _clientId, "03", "Title", DateTime.UtcNow.AddDays(5), null))).Result);
        Assert.IsType<ForbidResult>((await _controller.Update(
            requisition.Id,
            new UpdateRequisitionRequest("REF", _clientId, "03", "Title", DateTime.UtcNow.AddDays(5), null))).Result);
        Assert.IsType<ForbidResult>(await _controller.Delete(requisition.Id));
        Assert.IsType<ForbidResult>((await _controller.CreateVersion(
            requisition.Id, nameof(OfferPartType.Technical), new CreateVersionRequest("note"))).Result);
        Assert.IsType<ForbidResult>((await _controller.UpdateVersion(
            requisition.Id, nameof(OfferPartType.Technical), version.Id, new UpdateVersionRequest("note"))).Result);
        Assert.IsType<ForbidResult>((await _controller.SubmitVersionForReview(
            requisition.Id, nameof(OfferPartType.Technical), version.Id,
            new SubmitForReviewRequest("Notes"))).Result);
        Assert.IsType<ForbidResult>((await _controller.ReviewVersion(
            requisition.Id, nameof(OfferPartType.Technical), version.Id,
            new ReviewActionRequest("approve", "Notes"))).Result);
        Assert.IsType<ForbidResult>((await _controller.SubmitToClient(
            requisition.Id, new SubmitToClientRequest(
                new List<string> { nameof(OfferPartType.Technical) }, "Notes"))).Result);
        Assert.IsType<ForbidResult>((await _controller.RecordClientResponse(
            requisition.Id, 1,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.Approved), DateTime.UtcNow, "Notes"))).Result);
        Assert.IsType<ForbidResult>((await _controller.Cancel(
            requisition.Id, new RequestSubmitRequest("Notes"))).Result);
    }

    [Fact]
    public async Task UserCanDeleteOwnActiveUnsentRequestOnly()
    {
        var ownDraft = await SeedRequisitionAsync();
        Assert.IsType<NoContentResult>(await _controller.Delete(ownDraft.Id));

        var ownSent = await SeedRequisitionAsync();
        await AddResponseAsync(ownSent, OfferPartType.Technical, ClientResponseStatus.Pending);
        Assert.IsType<BadRequestObjectResult>(await _controller.Delete(ownSent.Id));

        var ownCancelled = await SeedRequisitionAsync(requestStatus: RequestStatus.Cancelled);
        Assert.IsType<BadRequestObjectResult>(await _controller.Delete(ownCancelled.Id));

        await SeedScopedAccessUsersAsync();
        var otherDraft = await SeedRequisitionAsync();
        otherDraft.CreatedById = 10;
        await _db.SaveChangesAsync();
        Assert.IsType<ForbidResult>(await _controller.Delete(otherDraft.Id));
    }

    [Fact]
    public async Task Attachments_UseTheSameScopeAsTheRequisitionsList()
    {
        var requisition = await SeedRequisitionAsync();
        var versionId = requisition.Parts
            .Single(part => part.PartType == nameof(OfferPartType.Technical))
            .Versions.Single().Id;
        await SeedScopedAccessUsersAsync();
        var attachments = new AttachmentsController(_db, new FakeEnvironment(_contentRoot));

        SetCurrentUser(attachments, 10, UserRoles.User);
        var forbiddenUpload = await attachments.Upload(requisition.Id, PdfFile("blocked.pdf"), versionId);
        Assert.IsType<ForbidResult>(forbiddenUpload.Result);
        Assert.IsType<ForbidResult>((await attachments.List(requisition.Id)).Result);
        Assert.Empty(await _db.RequisitionAttachments.ToListAsync());

        SetCurrentUser(attachments, 1, UserRoles.User);
        var uploaded = await attachments.Upload(requisition.Id, PdfFile("owner.pdf"), versionId);
        var created = Assert.IsType<CreatedAtActionResult>(uploaded.Result);
        var uploadedDto = Assert.IsType<AttachmentDto>(created.Value);
        Assert.Equal(versionId, uploadedDto.OfferPartVersionId);
        var ownerList = Assert.IsType<OkObjectResult>((await attachments.List(requisition.Id)).Result);
        Assert.Single(Assert.IsAssignableFrom<List<AttachmentDto>>(ownerList.Value));
        Assert.IsType<PhysicalFileResult>(await attachments.Download(uploadedDto.Id));

        SetCurrentUser(attachments, 10, UserRoles.User);
        Assert.IsType<ForbidResult>(await attachments.Download(uploadedDto.Id));

        SetCurrentUser(attachments, 2, UserRoles.Manager);
        Assert.IsType<OkObjectResult>((await attachments.List(requisition.Id)).Result);
        Assert.IsType<PhysicalFileResult>(await attachments.Download(uploadedDto.Id));

        SetCurrentUser(attachments, 11, UserRoles.Manager);
        Assert.IsType<ForbidResult>((await attachments.List(requisition.Id)).Result);
        Assert.IsType<ForbidResult>(await attachments.Download(uploadedDto.Id));

        SetCurrentUser(attachments, 12, UserRoles.Admin);
        Assert.IsType<ForbidResult>((await attachments.Upload(requisition.Id, PdfFile("admin.pdf"), versionId)).Result);
        Assert.IsType<ForbidResult>((await attachments.List(requisition.Id)).Result);
        Assert.IsType<ForbidResult>(await attachments.Download(uploadedDto.Id));
        Assert.IsType<ForbidResult>(await attachments.Delete(uploadedDto.Id));
    }

    [Fact]
    public async Task AttachmentDeleteFollowsEditRightsAndDraftLimits()
    {
        var requisition = await SeedRequisitionAsync();
        var version = requisition.Parts
            .Single(part => part.PartType == nameof(OfferPartType.Technical))
            .Versions.Single();
        await SeedScopedAccessUsersAsync();
        var attachments = new AttachmentsController(_db, new FakeEnvironment(_contentRoot));

        SetCurrentUser(attachments, 1, UserRoles.User);
        var uploaded = await attachments.Upload(requisition.Id, PdfFile("owner.pdf"), version.Id);
        var uploadedDto = Assert.IsType<AttachmentDto>(
            Assert.IsType<CreatedAtActionResult>(uploaded.Result).Value);

        SetCurrentUser(attachments, 10, UserRoles.User);
        Assert.IsType<ForbidResult>(await attachments.Delete(uploadedDto.Id));

        SetCurrentUser(attachments, 11, UserRoles.Manager);
        Assert.IsType<ForbidResult>(await attachments.Delete(uploadedDto.Id));

        SetCurrentUser(attachments, 12, UserRoles.Admin);
        Assert.IsType<ForbidResult>(await attachments.Delete(uploadedDto.Id));

        version.WorkflowStatus = nameof(OfferVersionStatus.InReview);
        await _db.SaveChangesAsync();
        SetCurrentUser(attachments, 2, UserRoles.Manager);
        Assert.IsType<BadRequestObjectResult>(await attachments.Delete(uploadedDto.Id));

        version.WorkflowStatus = nameof(OfferVersionStatus.Draft);
        await _db.SaveChangesAsync();
        Assert.IsType<NoContentResult>(await attachments.Delete(uploadedDto.Id));
        Assert.Empty(await _db.RequisitionAttachments.ToListAsync());
    }

    private async Task SeedScopedAccessUsersAsync()
    {
        _db.Users.AddRange(
            new AppUser
            {
                Id = 10,
                Username = "scoped-employee",
                DisplayName = "Other Employee",
                Role = UserRoles.User,
                PasswordHash = "dummy",
                IsActive = true,
                ManagerId = 11,
            },
            new AppUser
            {
                Id = 11,
                Username = "scoped-manager",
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
        var ownRequest = await SeedRequisitionAsync();
        var anotherRequest = await SeedRequisitionAsync(technicalStatus: OfferVersionStatus.InReview);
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
        var draft = await SeedRequisitionAsync();
        var waitingForClient = await SeedRequisitionAsync(
            OfferVersionStatus.Approved,
            offerMode: OfferMode.Split);
        await AddResponseAsync(waitingForClient, OfferPartType.Technical, ClientResponseStatus.Pending);
        var readyToSend = await SeedRequisitionAsync(
            OfferVersionStatus.Approved,
            OfferVersionStatus.Approved,
            offerMode: OfferMode.Combined);
        foreach (var request in new[] { draft, waitingForClient, readyToSend })
        {
            request.CreatedAt = date.AddHours(10);
            request.DueDate = dueDate;
        }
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
            new[] { draft.Id, readyToSend.Id }.OrderBy(id => id),
            page.Items.Select(item => item.Id).OrderBy(id => id));
        Assert.DoesNotContain(page.Items, item => item.Id == waitingForClient.Id);
    }

    [Fact]
    public async Task WorkflowActions_DoNotCreateNotificationsWhenDisabledByDefault()
    {
        var requisition = await CreateAndApproveBothAsync();
        Assert.Equal(0, await _db.Notifications.CountAsync());
        Assert.Equal(OfferListStatus.ReadyToSend.ToString(), requisition.ListStatus);
    }

    [Fact]
    public async Task CombinedFlowCompletesAutomaticallyAfterBothClientApprovals()
    {
        var created = await CreateAndApproveBothAsync();
        Assert.Equal(OfferListStatus.ReadyToSend.ToString(), created.ListStatus);

        var sent = RequireOk(await _controller.SubmitToClient(
            created.Id,
            new SubmitToClientRequest(
                new List<string> { nameof(OfferPartType.Technical), nameof(OfferPartType.Financial) },
                "تم الإرسال")));
        Assert.Equal(nameof(OfferMode.Combined), sent.OfferMode);
        Assert.Equal(OfferListStatus.WaitingForClient.ToString(), sent.ListStatus);
        var round = Assert.Single(sent.ClientResponseRounds!);
        Assert.Equal(2, round.Responses.Count);

        var technicalResponse = round.Responses.Single(response => response.PartType == nameof(OfferPartType.Technical));
        var financialResponse = round.Responses.Single(response => response.PartType == nameof(OfferPartType.Financial));

        var afterFirst = RequireOk(await _controller.RecordClientResponse(
            created.Id,
            technicalResponse.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.Approved),
                DateTime.UtcNow,
                "موافقة فنية")));
        Assert.Equal(nameof(RequestStatus.Active), afterFirst.RequestStatus);
        Assert.Equal(OfferListStatus.WaitingForClient.ToString(), afterFirst.ListStatus);

        var completed = RequireOk(await _controller.RecordClientResponse(
            created.Id,
            financialResponse.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.Approved),
                DateTime.UtcNow,
                "موافقة مالية")));
        Assert.Equal(nameof(RequestStatus.Completed), completed.RequestStatus);
        Assert.Equal(nameof(RequestEndReason.Completed), completed.EndReason);
        Assert.Equal(OfferListStatus.Completed.ToString(), completed.ListStatus);
        Assert.NotNull(completed.EndedAt);
        Assert.Contains(completed.AuditLogs!, log => log.Action == "RequestCompleted");
    }

    [Fact]
    public async Task AnyClientRejectionCancelsImmediatelyAndSupersedesSiblingPending()
    {
        var sent = await CreateAndApproveBothAsync(sendToClient: true);
        var round = Assert.Single(sent.ClientResponseRounds!);
        var technicalResponse = round.Responses.Single(response => response.PartType == nameof(OfferPartType.Technical));

        var rejected = RequireOk(await _controller.RecordClientResponse(
            sent.Id,
            technicalResponse.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.Rejected),
                DateTime.UtcNow,
                "رفض العميل")));

        Assert.Equal(nameof(RequestStatus.Cancelled), rejected.RequestStatus);
        Assert.Equal(nameof(RequestEndReason.ClientRejected), rejected.EndReason);
        Assert.Equal(OfferListStatus.ClientRejected.ToString(), rejected.ListStatus);
        var updatedRound = Assert.Single(rejected.ClientResponseRounds!);
        Assert.Equal(nameof(ClientResponseStatus.Rejected),
            updatedRound.Responses.Single(response => response.PartType == nameof(OfferPartType.Technical)).Status);
        Assert.Equal(nameof(ClientResponseStatus.Superseded),
            updatedRound.Responses.Single(response => response.PartType == nameof(OfferPartType.Financial)).Status);
    }

    [Fact]
    public async Task SplitFinancialSendRequiresTechnicalClientApproval()
    {
        var approved = await CreateAndApproveBothAsync();
        var firstSend = await _controller.SubmitToClient(
            approved.Id,
            new SubmitToClientRequest(
                new List<string> { nameof(OfferPartType.Financial) },
                "مالي فقط"));
        Assert.IsType<BadRequestObjectResult>(firstSend.Result);

        var sentTechnical = RequireOk(await _controller.SubmitToClient(
            approved.Id,
            new SubmitToClientRequest(
                new List<string> { nameof(OfferPartType.Technical) },
                "الفني أولاً")));
        Assert.Equal(nameof(OfferMode.Split), sentTechnical.OfferMode);
        Assert.Equal(OfferListStatus.WaitingForClient.ToString(), sentTechnical.ListStatus);

        var blockedFinancial = await _controller.SubmitToClient(
            approved.Id,
            new SubmitToClientRequest(
                new List<string> { nameof(OfferPartType.Financial) },
                "قبل موافقة العميل الفنية"));
        Assert.IsType<BadRequestObjectResult>(blockedFinancial.Result);

        var technicalResponse = Assert.Single(sentTechnical.ClientResponseRounds!)
            .Responses.Single(response => response.PartType == nameof(OfferPartType.Technical));
        var technicalApproved = RequireOk(await _controller.RecordClientResponse(
            approved.Id,
            technicalResponse.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.Approved),
                DateTime.UtcNow,
                "موافقة فنية")));
        Assert.Equal(OfferListStatus.ReadyToSend.ToString(), technicalApproved.ListStatus);

        var sentFinancial = RequireOk(await _controller.SubmitToClient(
            approved.Id,
            new SubmitToClientRequest(
                new List<string> { nameof(OfferPartType.Financial) },
                "المالي بعد الموافقة الفنية")));
        var financialResponse = sentFinancial.ClientResponseRounds!
            .SelectMany(round => round.Responses)
            .Single(response =>
                response.PartType == nameof(OfferPartType.Financial) &&
                response.Status == nameof(ClientResponseStatus.Pending));

        var completed = RequireOk(await _controller.RecordClientResponse(
            approved.Id,
            financialResponse.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.Approved),
                DateTime.UtcNow,
                "موافقة مالية")));
        Assert.Equal(nameof(RequestStatus.Completed), completed.RequestStatus);
    }

    [Fact]
    public async Task DiscountRequestRequiresNewVersionAndResendsOnlyChangedPart()
    {
        var sent = await CreateAndApproveBothAsync(sendToClient: true);
        var round = Assert.Single(sent.ClientResponseRounds!);
        var financialResponse = round.Responses.Single(response => response.PartType == nameof(OfferPartType.Financial));
        var technicalResponse = round.Responses.Single(response => response.PartType == nameof(OfferPartType.Technical));

        var discounted = RequireOk(await _controller.RecordClientResponse(
            sent.Id,
            financialResponse.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.DiscountRequested),
                DateTime.UtcNow,
                "نطلب خصماً")));
        Assert.Equal(OfferListStatus.WaitingForEmployee.ToString(), discounted.ListStatus);
        Assert.Equal(
            nameof(OfferVersionStatus.ChangesRequested),
            Version(discounted, OfferPartType.Financial).WorkflowStatus);

        var resubmitOld = await _controller.SubmitVersionForReview(
            sent.Id, nameof(OfferPartType.Financial), Version(discounted, OfferPartType.Financial).Id,
            new SubmitForReviewRequest("قديم"));
        Assert.IsType<BadRequestObjectResult>(resubmitOld.Result);

        var newVersion = RequireOk(await _controller.CreateVersion(
            sent.Id, nameof(OfferPartType.Financial), new CreateVersionRequest("خصم العميل")));
        var financialV2 = Version(newVersion, OfferPartType.Financial, 2);
        Assert.Equal(nameof(OfferVersionStatus.Draft), financialV2.WorkflowStatus);

        var submitted = RequireOk(await _controller.SubmitVersionForReview(
            sent.Id, nameof(OfferPartType.Financial), financialV2.Id,
            new SubmitForReviewRequest("نسخة بخصم")));
        Assert.Equal(OfferReviewReasons.DiscountRequested, Version(submitted, OfferPartType.Financial, 2).ReviewReason);

        SetCurrentUser(2, UserRoles.Manager);
        var approvedV2 = RequireOk(await _controller.ReviewVersion(
            sent.Id, nameof(OfferPartType.Financial), financialV2.Id,
            new ReviewActionRequest("approve", "الخصم معتمد")));
        SetCurrentUser(1, UserRoles.User);

        var resent = RequireOk(await _controller.SubmitToClient(
            sent.Id,
            new SubmitToClientRequest(
                new List<string> { nameof(OfferPartType.Financial) },
                "إعادة إرسال المالي")));
        var newRound = resent.ClientResponseRounds!.OrderByDescending(item => item.Id).First();
        var newFinancialResponse = Assert.Single(newRound.Responses);
        Assert.Equal(2, newFinancialResponse.VersionNumber);
        Assert.Equal(nameof(ClientResponseStatus.Pending), newFinancialResponse.Status);

        var approvedFinancial = RequireOk(await _controller.RecordClientResponse(
            sent.Id,
            newFinancialResponse.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.Approved),
                DateTime.UtcNow,
                "موافقة بعد الخصم")));
        Assert.Equal(nameof(RequestStatus.Active), approvedFinancial.RequestStatus);

        var completed = RequireOk(await _controller.RecordClientResponse(
            sent.Id,
            technicalResponse.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.Approved),
                DateTime.UtcNow,
                "موافقة فنية")));
        Assert.Equal(nameof(RequestStatus.Completed), completed.RequestStatus);
    }

    [Fact]
    public async Task TechnicalChangeFlagsFinancialNeedsReviewAndConfirmUnchangedRestoresPendingResponse()
    {
        var sent = await CreateAndApproveBothAsync(sendToClient: true);
        var round = Assert.Single(sent.ClientResponseRounds!);
        var technicalResponse = round.Responses.Single(response => response.PartType == nameof(OfferPartType.Technical));

        var technicalChanges = RequireOk(await _controller.RecordClientResponse(
            sent.Id,
            technicalResponse.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.ChangesRequested),
                DateTime.UtcNow,
                "تعديل فني")));

        var technicalV2 = RequireOk(await _controller.CreateVersion(
            sent.Id, nameof(OfferPartType.Technical), new CreateVersionRequest("تعديل فني")));
        var financial = Version(technicalV2, OfferPartType.Financial);
        Assert.Equal(nameof(OfferVersionStatus.NeedsReview), financial.WorkflowStatus);
        Assert.Equal(OfferListStatus.NeedsFinancialReview.ToString(), technicalV2.ListStatus);
        var financialResponse = technicalV2.ClientResponseRounds!
            .SelectMany(item => item.Responses)
            .Single(response => response.PartType == nameof(OfferPartType.Financial));
        Assert.Equal(nameof(ClientResponseStatus.Superseded), financialResponse.Status);

        SetCurrentUser(2, UserRoles.Manager);
        var confirmed = RequireOk(await _controller.ReviewVersion(
            sent.Id, nameof(OfferPartType.Financial), financial.Id,
            new ReviewActionRequest("confirm-unchanged", "المالي لم يتغير")));
        Assert.Equal(nameof(OfferVersionStatus.Approved), Version(confirmed, OfferPartType.Financial).WorkflowStatus);
        var restoredResponse = confirmed.ClientResponseRounds!
            .SelectMany(item => item.Responses)
            .Single(response => response.PartType == nameof(OfferPartType.Financial));
        Assert.Equal(nameof(ClientResponseStatus.Pending), restoredResponse.Status);
        Assert.Equal(nameof(RequestStatus.Active), confirmed.RequestStatus);
        Assert.Equal(OfferListStatus.WaitingForEmployee.ToString(), confirmed.ListStatus);

        SetCurrentUser(1, UserRoles.User);
        var technicalV2Version = Version(confirmed, OfferPartType.Technical, 2);
        var submittedTechnical = RequireOk(await _controller.SubmitVersionForReview(
            sent.Id, nameof(OfferPartType.Technical), technicalV2Version.Id,
            new SubmitForReviewRequest("النسخة الفنية الثانية")));
        SetCurrentUser(2, UserRoles.Manager);
        var approvedTechnical = RequireOk(await _controller.ReviewVersion(
            sent.Id, nameof(OfferPartType.Technical), technicalV2Version.Id,
            new ReviewActionRequest("approve", "معتمد")));
        SetCurrentUser(1, UserRoles.User);
        var resentTechnical = RequireOk(await _controller.SubmitToClient(
            sent.Id,
            new SubmitToClientRequest(
                new List<string> { nameof(OfferPartType.Technical) },
                "إعادة إرسال الفني")));
        var resentResponse = resentTechnical.ClientResponseRounds!
            .OrderByDescending(item => item.Id)
            .First()
            .Responses
            .Single();
        var approvedTechnicalResponse = RequireOk(await _controller.RecordClientResponse(
            sent.Id,
            resentResponse.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.Approved),
                DateTime.UtcNow,
                "موافقة فنية")));
        Assert.Equal(nameof(RequestStatus.Active), approvedTechnicalResponse.RequestStatus);

        var completed = RequireOk(await _controller.RecordClientResponse(
            sent.Id,
            restoredResponse.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.Approved),
                DateTime.UtcNow,
                "موافقة مالية")));
        Assert.Equal(nameof(RequestStatus.Completed), completed.RequestStatus);
    }

    [Fact]
    public async Task ConfirmUnchangedKeepsEarlierClientApprovalAndCompletesRequest()
    {
        var sent = await CreateAndApproveBothAsync(sendToClient: true);
        var round = Assert.Single(sent.ClientResponseRounds!);
        var technicalResponse = round.Responses.Single(response => response.PartType == nameof(OfferPartType.Technical));
        var financialResponse = round.Responses.Single(response => response.PartType == nameof(OfferPartType.Financial));

        RequireOk(await _controller.RecordClientResponse(
            sent.Id,
            financialResponse.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.Approved),
                DateTime.UtcNow,
                "موافقة مالية")));
        RequireOk(await _controller.RecordClientResponse(
            sent.Id,
            technicalResponse.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.ChangesRequested),
                DateTime.UtcNow,
                "تعديل فني")));

        var technicalV2 = RequireOk(await _controller.CreateVersion(
            sent.Id, nameof(OfferPartType.Technical), new CreateVersionRequest("تعديل فني")));
        Assert.Equal(OfferListStatus.NeedsFinancialReview.ToString(), technicalV2.ListStatus);

        var technicalVersion = Version(technicalV2, OfferPartType.Technical, 2);
        RequireOk(await _controller.SubmitVersionForReview(
            sent.Id, nameof(OfferPartType.Technical), technicalVersion.Id,
            new SubmitForReviewRequest("النسخة الثانية")));

        SetCurrentUser(2, UserRoles.Manager);
        RequireOk(await _controller.ReviewVersion(
            sent.Id, nameof(OfferPartType.Technical), technicalVersion.Id,
            new ReviewActionRequest("approve", "معتمد")));
        SetCurrentUser(1, UserRoles.User);
        var resent = RequireOk(await _controller.SubmitToClient(
            sent.Id,
            new SubmitToClientRequest(
                new List<string> { nameof(OfferPartType.Technical) },
                "إعادة إرسال الفني")));
        var resentResponse = resent.ClientResponseRounds!
            .OrderByDescending(item => item.Id)
            .First()
            .Responses
            .Single();
        var technicalApproved = RequireOk(await _controller.RecordClientResponse(
            sent.Id,
            resentResponse.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.Approved),
                DateTime.UtcNow,
                "موافقة فنية")));
        Assert.Equal(nameof(RequestStatus.Active), technicalApproved.RequestStatus);
        Assert.Equal(OfferListStatus.NeedsFinancialReview.ToString(), technicalApproved.ListStatus);

        SetCurrentUser(2, UserRoles.Manager);
        var financialVersion = Version(technicalApproved, OfferPartType.Financial);
        var confirmed = RequireOk(await _controller.ReviewVersion(
            sent.Id, nameof(OfferPartType.Financial), financialVersion.Id,
            new ReviewActionRequest("confirm-unchanged", "المالي لم يتغير")));

        Assert.Equal(nameof(RequestStatus.Completed), confirmed.RequestStatus);
        Assert.Equal(nameof(RequestEndReason.Completed), confirmed.EndReason);
        Assert.Equal(OfferListStatus.Completed.ToString(), confirmed.ListStatus);
        var keptApproval = confirmed.ClientResponseRounds!
            .SelectMany(item => item.Responses)
            .Single(response => response.PartType == nameof(OfferPartType.Financial));
        Assert.Equal(nameof(ClientResponseStatus.Approved), keptApproval.Status);
    }

    [Fact]
    public async Task ManagerCanRequireNewFinancialVersionAfterTechnicalChange()
    {
        var sent = await CreateAndApproveBothAsync(sendToClient: true);
        var round = Assert.Single(sent.ClientResponseRounds!);
        var technicalResponse = round.Responses.Single(response => response.PartType == nameof(OfferPartType.Technical));
        RequireOk(await _controller.RecordClientResponse(
            sent.Id,
            technicalResponse.Id,
            new RecordClientResponseRequest(
                nameof(ClientResponseStatus.ChangesRequested),
                DateTime.UtcNow,
                "تعديل فني")));
        var technicalV2 = RequireOk(await _controller.CreateVersion(
            sent.Id, nameof(OfferPartType.Technical), new CreateVersionRequest("تعديل فني")));
        var financialVersion = Version(technicalV2, OfferPartType.Financial);

        SetCurrentUser(2, UserRoles.Manager);
        var changes = RequireOk(await _controller.ReviewVersion(
            sent.Id, nameof(OfferPartType.Financial), financialVersion.Id,
            new ReviewActionRequest("changes-required", "يلزم تعديل مالي")));
        Assert.Equal(nameof(OfferVersionStatus.ChangesRequested),
            Version(changes, OfferPartType.Financial).WorkflowStatus);

        SetCurrentUser(1, UserRoles.User);
        var newVersion = RequireOk(await _controller.CreateVersion(
            sent.Id, nameof(OfferPartType.Financial), new CreateVersionRequest("تعديل مالي")));
        var financialV2 = Version(newVersion, OfferPartType.Financial, 2);
        var submitted = RequireOk(await _controller.SubmitVersionForReview(
            sent.Id, nameof(OfferPartType.Financial), financialV2.Id,
            new SubmitForReviewRequest("نسخة مالية جديدة")));
        Assert.Equal(OfferReviewReasons.FinancialRevision,
            Version(submitted, OfferPartType.Financial, 2).ReviewReason);
    }

    [Fact]
    public async Task ManagerCanCreateSubmitReviewSendAndCompleteOwnRequest()
    {
        var clientId = await SeedClientAsync();
        SetCurrentUser(2, UserRoles.Manager);

        var created = RequireOk(await _controller.Create(new CreateRequisitionRequest(
            "MGR-REF", clientId, "03", "Manager request", DateTime.UtcNow.AddDays(5), null)));
        Assert.Equal(2, created.CreatedById);

        foreach (var type in new[] { OfferPartType.Technical, OfferPartType.Financial })
        {
            var version = Version(created, type);
            created = RequireOk(await _controller.SubmitVersionForReview(
                created.Id, type.ToString(), version.Id,
                new SubmitForReviewRequest("Manager submitted own draft")));
            created = RequireOk(await _controller.ReviewVersion(
                created.Id, type.ToString(), version.Id,
                new ReviewActionRequest("approve", "Self review approved")));
        }

        var sent = RequireOk(await _controller.SubmitToClient(
            created.Id,
            new SubmitToClientRequest(
                new List<string> { nameof(OfferPartType.Technical), nameof(OfferPartType.Financial) },
                "Sent to client by manager")));
        var responses = Assert.Single(sent.ClientResponseRounds!).Responses;
        foreach (var response in responses.ToList())
        {
            sent = RequireOk(await _controller.RecordClientResponse(
                created.Id,
                response.Id,
                new RecordClientResponseRequest(
                    nameof(ClientResponseStatus.Approved),
                    DateTime.UtcNow,
                    "Approved by client")));
        }
        Assert.Equal(nameof(RequestStatus.Completed), sent.RequestStatus);
    }

    [Fact]
    public async Task OnlyResponsibleManagerCanReviewTheAssignedRequest()
    {
        var requisition = await SeedRequisitionAsync(OfferVersionStatus.InReview);
        var version = requisition.Parts
            .Single(part => part.PartType == nameof(OfferPartType.Technical))
            .Versions.Single();
        SetCurrentUser(3, UserRoles.Manager);

        var result = await _controller.ReviewVersion(
            requisition.Id,
            nameof(OfferPartType.Technical),
            version.Id,
            new ReviewActionRequest("approve", "Not assigned"));

        Assert.IsType<ForbidResult>(result.Result);
    }

    [Fact]
    public async Task ManagerCancelClosesActiveRequestAndSupersedesPendingResponses()
    {
        var sent = await CreateAndApproveBothAsync(sendToClient: true);
        SetCurrentUser(2, UserRoles.Manager);

        var cancelled = RequireOk(await _controller.Cancel(
            sent.Id, new RequestSubmitRequest("إلغاء إداري")));

        Assert.Equal(nameof(RequestStatus.Cancelled), cancelled.RequestStatus);
        Assert.Equal(nameof(RequestEndReason.ManagerCancelled), cancelled.EndReason);
        Assert.Equal(OfferListStatus.Cancelled.ToString(), cancelled.ListStatus);
        Assert.All(
            Assert.Single(cancelled.ClientResponseRounds!).Responses,
            response => Assert.Equal(nameof(ClientResponseStatus.Superseded), response.Status));
    }

    [Fact]
    public async Task AttachmentsAreOptionalForSubmitReviewSendAndClientResponses()
    {
        var created = await CreateAndApproveBothAsync();
        Assert.All(
            created.Parts!.SelectMany(part => part.Versions),
            version => Assert.Empty(version.Attachments));

        var completed = RequireOk(await _controller.SubmitToClient(
            created.Id,
            new SubmitToClientRequest(
                new List<string> { nameof(OfferPartType.Technical), nameof(OfferPartType.Financial) },
                "بدون مرفقات")));
        Assert.Empty(completed.Attachments!);
        Assert.Equal(nameof(RequestStatus.Active), completed.RequestStatus);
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
