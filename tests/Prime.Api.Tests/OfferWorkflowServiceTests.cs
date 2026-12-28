using Prime.Api.Models;
using Prime.Api.Services;

namespace Prime.Api.Tests;

public class OfferWorkflowServiceTests
{
    private static readonly DateTime Now = new(2026, 12, 28, 10, 0, 0, DateTimeKind.Utc);

    private static OfferPartVersion Version(
        OfferPartType type,
        OfferVersionStatus status,
        int number = 1,
        string? reviewReason = null)
    {
        return new OfferPartVersion
        {
            VersionNumber = number,
            WorkflowStatus = status.ToString(),
            ReviewReason = reviewReason,
            CreatedAt = Now,
            UpdatedAt = Now,
            OfferPart = new OfferPart { PartType = type.ToString() },
        };
    }

    private static OfferPartVersion Attach(OfferPart part, OfferPartVersion version)
    {
        version.OfferPart = part;
        part.Versions.Add(version);
        return version;
    }

    private static PurchaseRequisition Request(
        OfferMode? mode = null,
        RequestStatus status = RequestStatus.Active,
        RequestEndReason? endReason = null)
    {
        var technical = new OfferPart { PartType = nameof(OfferPartType.Technical) };
        var financial = new OfferPart { PartType = nameof(OfferPartType.Financial) };
        var requisition = new PurchaseRequisition
        {
            Id = 1,
            Identifier = "S-03-00001",
            ExternalRef = "REF-1",
            ClientId = 1,
            SectorCode = "03",
            Title = "طلب",
            DueDate = Now.Date.AddDays(5),
            RequestStatus = status.ToString(),
            OfferMode = mode?.ToString(),
            EndReason = endReason?.ToString(),
            CreatedAt = Now,
            UpdatedAt = Now,
            Parts = { technical, financial },
        };
        return requisition;
    }

    private static ClientPartResponse Respond(
        PurchaseRequisition requisition,
        OfferPartVersion version,
        ClientResponseStatus status,
        int? id = null)
    {
        var nextId = id ?? requisition.Parts
            .SelectMany(part => part.Versions)
            .SelectMany(candidate => candidate.ClientResponses)
            .Select(response => response.Id)
            .DefaultIfEmpty(0)
            .Max() + 1;
        var round = new ClientResponseRound
        {
            Id = nextId,
            RequisitionId = requisition.Id,
            SubmittedAt = Now.AddMinutes(nextId),
        };
        var response = new ClientPartResponse
        {
            Id = nextId,
            ClientResponseRound = round,
            ClientResponseRoundId = round.Id,
            OfferPartVersion = version,
            OfferPartVersionId = version.Id,
            Status = status.ToString(),
            PreviousWorkflowStatus = version.WorkflowStatus,
        };
        round.Responses.Add(response);
        version.ClientResponses.Add(response);
        requisition.ClientResponseRounds.Add(round);
        return response;
    }

    [Fact]
    public void DeriveListStatus_ClosedStatesWinInOrder()
    {
        var rejected = Request(status: RequestStatus.Cancelled, endReason: RequestEndReason.ClientRejected);
        Assert.Equal(OfferListStatus.ClientRejected, OfferWorkflowService.DeriveListStatus(rejected));

        var cancelled = Request(status: RequestStatus.Cancelled, endReason: RequestEndReason.ManagerCancelled);
        Assert.Equal(OfferListStatus.Cancelled, OfferWorkflowService.DeriveListStatus(cancelled));

        var completed = Request(status: RequestStatus.Completed, endReason: RequestEndReason.Completed);
        Assert.Equal(OfferListStatus.Completed, OfferWorkflowService.DeriveListStatus(completed));
    }

    [Fact]
    public void DeriveListStatus_PrioritizesNeedsFinancialReviewThenManagerReview()
    {
        var needsReview = Request(OfferMode.Combined);
        Attach(needsReview.Parts[0], Version(OfferPartType.Technical, OfferVersionStatus.InReview));
        Attach(needsReview.Parts[1], Version(OfferPartType.Financial, OfferVersionStatus.NeedsReview));
        Assert.Equal(OfferListStatus.NeedsFinancialReview, OfferWorkflowService.DeriveListStatus(needsReview));

        var inReview = Request(OfferMode.Combined);
        Attach(inReview.Parts[0], Version(OfferPartType.Technical, OfferVersionStatus.InReview));
        Attach(inReview.Parts[1], Version(OfferPartType.Financial, OfferVersionStatus.Draft));
        Assert.Equal(OfferListStatus.InManagerReview, OfferWorkflowService.DeriveListStatus(inReview));
    }

    [Fact]
    public void DeriveListStatus_IgnoresUntouchedFinancialDraftOnlyInSplitWaitingState()
    {
        var split = Request(OfferMode.Split);
        var technical = Attach(split.Parts[0], Version(OfferPartType.Technical, OfferVersionStatus.Approved));
        Attach(split.Parts[1], Version(OfferPartType.Financial, OfferVersionStatus.Draft));
        Respond(split, technical, ClientResponseStatus.Pending);
        Assert.Equal(OfferListStatus.WaitingForClient, OfferWorkflowService.DeriveListStatus(split));

        var notSent = Request(OfferMode.Split);
        Attach(notSent.Parts[0], Version(OfferPartType.Technical, OfferVersionStatus.Approved));
        Attach(notSent.Parts[1], Version(OfferPartType.Financial, OfferVersionStatus.Draft));
        Assert.Equal(OfferListStatus.ReadyToSend, OfferWorkflowService.DeriveListStatus(notSent));

        var combinedDraft = Request(OfferMode.Combined);
        Attach(combinedDraft.Parts[0], Version(OfferPartType.Technical, OfferVersionStatus.Approved));
        Attach(combinedDraft.Parts[1], Version(OfferPartType.Financial, OfferVersionStatus.Draft));
        Assert.Equal(OfferListStatus.WaitingForEmployee, OfferWorkflowService.DeriveListStatus(combinedDraft));
    }

    [Fact]
    public void DeriveListStatus_ReadyToSendAndWaitingForClientAreDistinct()
    {
        var ready = Request(OfferMode.Combined);
        Attach(ready.Parts[0], Version(OfferPartType.Technical, OfferVersionStatus.Approved));
        Attach(ready.Parts[1], Version(OfferPartType.Financial, OfferVersionStatus.Approved));
        Assert.Equal(OfferListStatus.ReadyToSend, OfferWorkflowService.DeriveListStatus(ready));

        var waiting = Request(OfferMode.Combined);
        var technical = Attach(waiting.Parts[0], Version(OfferPartType.Technical, OfferVersionStatus.Approved));
        var financial = Attach(waiting.Parts[1], Version(OfferPartType.Financial, OfferVersionStatus.Approved));
        Respond(waiting, technical, ClientResponseStatus.Approved);
        Respond(waiting, financial, ClientResponseStatus.Pending);
        Assert.Equal(OfferListStatus.WaitingForClient, OfferWorkflowService.DeriveListStatus(waiting));
    }

    [Fact]
    public void IsFinancialGateSatisfied_RequiresClientApprovalOnlyInSplit()
    {
        var split = Request(OfferMode.Split);
        var technical = Attach(split.Parts[0], Version(OfferPartType.Technical, OfferVersionStatus.Approved));
        var financial = Attach(split.Parts[1], Version(OfferPartType.Financial, OfferVersionStatus.Approved));
        Assert.False(OfferWorkflowService.IsFinancialGateSatisfied(split, financial));
        Assert.False(OfferWorkflowService.IsAllowedToSend(split, split.Parts[1], financial));

        Respond(split, technical, ClientResponseStatus.Approved);
        Assert.True(OfferWorkflowService.IsFinancialGateSatisfied(split, financial));
        Assert.True(OfferWorkflowService.IsAllowedToSend(split, split.Parts[1], financial));

        var combined = Request(OfferMode.Combined);
        Attach(combined.Parts[0], Version(OfferPartType.Technical, OfferVersionStatus.Approved));
        var combinedFinancial = Attach(combined.Parts[1], Version(OfferPartType.Financial, OfferVersionStatus.Approved));
        Assert.True(OfferWorkflowService.IsFinancialGateSatisfied(combined, combinedFinancial));
    }

    [Fact]
    public void IsUntouchedDraft_IsFalseWhenAnyContentOrResponseExists()
    {
        var clean = Version(OfferPartType.Financial, OfferVersionStatus.Draft);
        Assert.True(OfferWorkflowService.IsUntouchedDraft(clean));

        clean.Attachments.Add(new RequisitionAttachment
        {
            RequisitionId = 1,
            FileName = "file.pdf",
            StoredFileName = "file.pdf",
            ContentType = "application/pdf",
        });
        Assert.False(OfferWorkflowService.IsUntouchedDraft(clean));

        var noted = Version(OfferPartType.Financial, OfferVersionStatus.Draft);
        noted.ChangeNote = "updated";
        Assert.False(OfferWorkflowService.IsUntouchedDraft(noted));
    }

    [Fact]
    public void ApplyClientResponse_RejectCancelsAndSupersedesSibling()
    {
        var requisition = Request(OfferMode.Combined);
        var technicalVersion = Attach(requisition.Parts[0], Version(OfferPartType.Technical, OfferVersionStatus.Approved));
        var financialVersion = Attach(requisition.Parts[1], Version(OfferPartType.Financial, OfferVersionStatus.Approved));
        var technical = Respond(requisition, technicalVersion, ClientResponseStatus.Pending);
        var financial = Respond(requisition, financialVersion, ClientResponseStatus.Pending);

        var result = OfferWorkflowService.ApplyClientResponse(
            requisition, technical, ClientResponseStatus.Rejected, Now, "رفض", Now, 1);

        Assert.True(result.Cancelled);
        Assert.False(result.Completed);
        Assert.Equal(nameof(RequestStatus.Cancelled), requisition.RequestStatus);
        Assert.Equal(nameof(RequestEndReason.ClientRejected), requisition.EndReason);
        Assert.Equal(nameof(ClientResponseStatus.Rejected), technical.Status);
        Assert.Equal(nameof(ClientResponseStatus.Superseded), financial.Status);
    }

    [Fact]
    public void ApplyClientResponse_ChangesAndDiscountRequireNewVersion()
    {
        var requisition = Request(OfferMode.Combined);
        var technicalVersion = Attach(requisition.Parts[0], Version(OfferPartType.Technical, OfferVersionStatus.Approved));
        var financialVersion = Attach(requisition.Parts[1], Version(OfferPartType.Financial, OfferVersionStatus.Approved));
        var technical = Respond(requisition, technicalVersion, ClientResponseStatus.Pending);
        var financial = Respond(requisition, financialVersion, ClientResponseStatus.Pending);

        OfferWorkflowService.ApplyClientResponse(
            requisition, technical, ClientResponseStatus.ChangesRequested, Now, "تعديل", Now, 1);
        OfferWorkflowService.ApplyClientResponse(
            requisition, financial, ClientResponseStatus.DiscountRequested, Now, "خصم", Now, 1);

        Assert.Equal(nameof(OfferVersionStatus.ChangesRequested), technicalVersion.WorkflowStatus);
        Assert.Equal(nameof(OfferVersionStatus.ChangesRequested), financialVersion.WorkflowStatus);
        Assert.True(OfferWorkflowService.CanCreateNextVersion(requisition, requisition.Parts[0]));
        Assert.True(OfferWorkflowService.CanCreateNextVersion(requisition, requisition.Parts[1]));
        Assert.Equal(OfferReviewReasons.ClientChanges, GetReviewReason(requisition, requisition.Parts[0], 2));
        Assert.Equal(OfferReviewReasons.DiscountRequested, GetReviewReason(requisition, requisition.Parts[1], 2));
    }

    [Fact]
    public void ApplyClientResponse_CompletesOnlyWhenBothPartsAreClientApproved()
    {
        var requisition = Request(OfferMode.Combined);
        var technicalVersion = Attach(requisition.Parts[0], Version(OfferPartType.Technical, OfferVersionStatus.Approved));
        var financialVersion = Attach(requisition.Parts[1], Version(OfferPartType.Financial, OfferVersionStatus.Approved));
        var technical = Respond(requisition, technicalVersion, ClientResponseStatus.Pending);
        var financial = Respond(requisition, financialVersion, ClientResponseStatus.Pending);

        var first = OfferWorkflowService.ApplyClientResponse(
            requisition, technical, ClientResponseStatus.Approved, Now, null, Now, 1);
        Assert.False(first.Completed);
        Assert.Equal(nameof(RequestStatus.Active), requisition.RequestStatus);

        var second = OfferWorkflowService.ApplyClientResponse(
            requisition, financial, ClientResponseStatus.Approved, Now, null, Now, 1);
        Assert.True(second.Completed);
        Assert.Equal(nameof(RequestStatus.Completed), requisition.RequestStatus);
        Assert.Equal(nameof(RequestEndReason.Completed), requisition.EndReason);
    }

    [Fact]
    public void FlagFinancialNeedsReview_OnlyWhenSentAndSupersedesPendingResponse()
    {
        var notSent = Request(OfferMode.Split);
        Attach(notSent.Parts[0], Version(OfferPartType.Technical, OfferVersionStatus.Approved));
        var draftFinancial = Attach(notSent.Parts[1], Version(OfferPartType.Financial, OfferVersionStatus.Approved));
        Assert.False(OfferWorkflowService.FlagFinancialNeedsReview(notSent, Now));
        Assert.Equal(nameof(OfferVersionStatus.Approved), draftFinancial.WorkflowStatus);

        var requisition = Request(OfferMode.Combined);
        Attach(requisition.Parts[0], Version(OfferPartType.Technical, OfferVersionStatus.Approved));
        var financial = Attach(requisition.Parts[1], Version(OfferPartType.Financial, OfferVersionStatus.Approved));
        var response = Respond(requisition, financial, ClientResponseStatus.Pending);

        Assert.True(OfferWorkflowService.FlagFinancialNeedsReview(requisition, Now));
        Assert.Equal(nameof(OfferVersionStatus.NeedsReview), financial.WorkflowStatus);
        Assert.Equal(OfferReviewReasons.TechnicalChange, financial.ReviewReason);
        Assert.Equal(nameof(ClientResponseStatus.Superseded), response.Status);
        Assert.Equal(nameof(OfferVersionStatus.Approved), response.PreviousWorkflowStatus);
    }

    [Fact]
    public void ConfirmFinancialUnchanged_RestoresPendingResponseAndCanComplete()
    {
        var requisition = Request(OfferMode.Combined);
        var technicalVersion = Attach(requisition.Parts[0], Version(OfferPartType.Technical, OfferVersionStatus.Approved));
        var financial = Attach(requisition.Parts[1], Version(OfferPartType.Financial, OfferVersionStatus.Approved));
        var response = Respond(requisition, financial, ClientResponseStatus.Pending);
        Respond(requisition, technicalVersion, ClientResponseStatus.Approved, 2);

        OfferWorkflowService.FlagFinancialNeedsReview(requisition, Now);
        Assert.True(OfferWorkflowService.ConfirmFinancialUnchanged(
            requisition, financial, "لم يتغير", Now, 2));

        Assert.Equal(nameof(OfferVersionStatus.Approved), financial.WorkflowStatus);
        Assert.Equal(nameof(ClientResponseStatus.Pending), response.Status);
        Assert.Null(response.PreviousWorkflowStatus);
        Assert.Equal(nameof(RequestStatus.Active), requisition.RequestStatus);

        OfferWorkflowService.ApplyClientResponse(
            requisition, response, ClientResponseStatus.Approved, Now, null, Now, 1);
        Assert.Equal(nameof(RequestStatus.Completed), requisition.RequestStatus);
    }

    [Fact]
    public void TryComplete_RequiresApprovedManagerVersionsAndNoNeedsReview()
    {
        var requisition = Request(OfferMode.Combined);
        var technical = Attach(requisition.Parts[0], Version(OfferPartType.Technical, OfferVersionStatus.Approved));
        var financial = Attach(requisition.Parts[1], Version(OfferPartType.Financial, OfferVersionStatus.Approved));
        Respond(requisition, technical, ClientResponseStatus.Approved);
        Respond(requisition, financial, ClientResponseStatus.Approved);

        financial.WorkflowStatus = nameof(OfferVersionStatus.NeedsReview);
        Assert.False(OfferWorkflowService.TryComplete(requisition, Now));

        financial.WorkflowStatus = nameof(OfferVersionStatus.Approved);
        Assert.True(OfferWorkflowService.TryComplete(requisition, Now));
        Assert.Equal(nameof(RequestStatus.Completed), requisition.RequestStatus);
    }

    [Fact]
    public void MarkSubmittedForReview_SetsReasonAndResetsReviewFields()
    {
        var requisition = Request(OfferMode.Combined);
        var technicalPart = requisition.Parts[0];
        var technicalV1 = Attach(technicalPart, Version(OfferPartType.Technical, OfferVersionStatus.ChangesRequested));
        Attach(requisition.Parts[1], Version(OfferPartType.Financial, OfferVersionStatus.Draft));
        var response = Respond(requisition, technicalV1, ClientResponseStatus.ChangesRequested);
        technicalV1.WorkflowStatus = nameof(OfferVersionStatus.ChangesRequested);

        var v2 = new OfferPartVersion
        {
            VersionNumber = 2,
            WorkflowStatus = nameof(OfferVersionStatus.Draft),
            ReviewedAt = Now.AddDays(-2),
            ReviewedById = 2,
            ReviewNotes = "old",
        };
        Assert.True(OfferWorkflowService.CanCreateNextVersion(requisition, technicalPart));
        technicalPart.Versions.Add(v2);

        OfferWorkflowService.MarkSubmittedForReview(requisition, technicalPart, v2, "جاهز", Now, 1);

        Assert.Equal(nameof(OfferVersionStatus.InReview), v2.WorkflowStatus);
        Assert.Equal(nameof(ClientResponseStatus.ChangesRequested), response.Status);
        Assert.NotNull(v2.SubmittedAt);
        Assert.Null(v2.ReviewedAt);
        Assert.Null(v2.ReviewNotes);
    }

    private static string GetReviewReason(PurchaseRequisition requisition, OfferPart part, int versionNumber)
    {
        var version = new OfferPartVersion
        {
            VersionNumber = versionNumber,
            WorkflowStatus = nameof(OfferVersionStatus.Draft),
        };
        version.OfferPart = part;
        part.Versions.Add(version);
        return OfferWorkflowService.GetReviewReason(requisition, part, version);
    }
}
