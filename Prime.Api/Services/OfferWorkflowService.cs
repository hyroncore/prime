using Prime.Api.Models;

namespace Prime.Api.Services;

public sealed record ClientResponseResult(bool Completed, bool Cancelled);

public static class OfferWorkflowService
{
    public static OfferPart? FindPart(PurchaseRequisition requisition, OfferPartType partType) =>
        requisition.Parts.FirstOrDefault(part => part.PartType == partType.ToString());

    public static OfferPart? FindPart(PurchaseRequisition requisition, string partType) =>
        Enum.TryParse<OfferPartType>(partType, true, out var parsed)
            ? FindPart(requisition, parsed)
            : null;

    public static OfferPartVersion? CurrentVersion(OfferPart? part) =>
        part?.Versions
            .OrderByDescending(version => version.VersionNumber)
            .ThenByDescending(version => version.Id)
            .FirstOrDefault();

    public static OfferPartVersion? CurrentVersion(PurchaseRequisition requisition, OfferPartType partType) =>
        CurrentVersion(FindPart(requisition, partType));

    public static ClientPartResponse? LatestResponse(OfferPartVersion? version) =>
        version?.ClientResponses
            .OrderByDescending(response => response.ClientResponseRound?.SubmittedAt ?? DateTime.MinValue)
            .ThenByDescending(response => response.Id)
            .FirstOrDefault();

    public static bool IsClientApproved(OfferPartVersion? version) =>
        LatestResponse(version)?.Status == nameof(ClientResponseStatus.Approved);

    public static bool IsPending(OfferPartVersion? version) =>
        version?.ClientResponses.Any(response => response.Status == nameof(ClientResponseStatus.Pending)) == true;

    public static bool HasNoNonSupersededResponse(OfferPartVersion version) =>
        version.ClientResponses.All(response => response.Status == nameof(ClientResponseStatus.Superseded));

    public static bool HasFinancialBeenSent(PurchaseRequisition requisition)
    {
        var financial = FindPart(requisition, OfferPartType.Financial);
        return financial?.Versions.Any(version => version.ClientResponses.Count > 0) == true;
    }

    public static bool HasSentVersion(OfferPart? part) =>
        part?.Versions.Any(version => version.ClientResponses.Count > 0) == true;

    public static bool IsFinancialGateSatisfied(PurchaseRequisition requisition, OfferPartVersion financialVersion)
    {
        var technical = CurrentVersion(requisition, OfferPartType.Technical);
        return requisition.OfferMode switch
        {
            nameof(OfferMode.Split) => IsClientApproved(technical),
            nameof(OfferMode.Combined) => true,
            _ => technical?.WorkflowStatus == nameof(OfferVersionStatus.Approved),
        };
    }

    public static bool IsAllowedToSend(PurchaseRequisition requisition, OfferPart part, OfferPartVersion version)
    {
        if (requisition.RequestStatus != nameof(RequestStatus.Active)) return false;
        if (version.WorkflowStatus != nameof(OfferVersionStatus.Approved)) return false;

        var type = Enum.Parse<OfferPartType>(part.PartType);
        if (type == OfferPartType.Financial && !IsFinancialGateSatisfied(requisition, version))
        {
            return false;
        }

        return true;
    }

    public static bool IsUntouchedDraft(OfferPartVersion version) =>
        version.WorkflowStatus == nameof(OfferVersionStatus.Draft) &&
        version.VersionNumber == 1 &&
        version.SubmittedAt is null &&
        version.ReviewedAt is null &&
        string.IsNullOrWhiteSpace(version.ChangeNote) &&
        string.IsNullOrWhiteSpace(version.ReviewReason) &&
        string.IsNullOrWhiteSpace(version.SubmittedNotes) &&
        string.IsNullOrWhiteSpace(version.ReviewNotes) &&
        version.NeedsReviewAt is null &&
        version.ClientResponses.Count == 0 &&
        version.Attachments.Count == 0;

    public static OfferListStatus DeriveListStatus(PurchaseRequisition requisition)
    {
        if (requisition.RequestStatus == nameof(RequestStatus.Cancelled))
        {
            return requisition.EndReason == nameof(RequestEndReason.ClientRejected)
                ? OfferListStatus.ClientRejected
                : OfferListStatus.Cancelled;
        }

        if (requisition.RequestStatus == nameof(RequestStatus.Completed))
        {
            return OfferListStatus.Completed;
        }

        var technical = FindPart(requisition, OfferPartType.Technical);
        var financial = FindPart(requisition, OfferPartType.Financial);
        var technicalVersion = CurrentVersion(technical);
        var financialVersion = CurrentVersion(financial);

        if (technicalVersion?.WorkflowStatus == nameof(OfferVersionStatus.NeedsReview) ||
            financialVersion?.WorkflowStatus == nameof(OfferVersionStatus.NeedsReview))
        {
            return OfferListStatus.NeedsFinancialReview;
        }

        if (technicalVersion?.WorkflowStatus == nameof(OfferVersionStatus.InReview) ||
            financialVersion?.WorkflowStatus == nameof(OfferVersionStatus.InReview))
        {
            return OfferListStatus.InManagerReview;
        }

        var waitingForEmployee = false;
        var readyToSend = false;
        var waitingForClient = false;

        var ignoreUntouchedFinancialDraft =
            requisition.OfferMode == nameof(OfferMode.Split) &&
            financialVersion is not null &&
            IsUntouchedDraft(financialVersion) &&
            !IsClientApproved(technicalVersion);

        foreach (var part in new[] { technical, financial })
        {
            if (part is null) continue;
            var version = CurrentVersion(part);
            if (version is null) continue;

            var isIgnoredFinancialDraft =
                ignoreUntouchedFinancialDraft &&
                part.PartType == nameof(OfferPartType.Financial);

            if (!isIgnoredFinancialDraft)
            {
                if (version.WorkflowStatus is nameof(OfferVersionStatus.Draft) or nameof(OfferVersionStatus.ChangesRequested))
                {
                    waitingForEmployee = true;
                }

                var latest = LatestResponse(version);
                if (latest?.Status is nameof(ClientResponseStatus.ChangesRequested) or nameof(ClientResponseStatus.DiscountRequested))
                {
                    waitingForEmployee = true;
                }
            }

            if (IsAllowedToSend(requisition, part, version) && HasNoNonSupersededResponse(version))
            {
                readyToSend = true;
            }

            if (IsPending(version))
            {
                waitingForClient = true;
            }
        }

        if (waitingForEmployee) return OfferListStatus.WaitingForEmployee;
        if (readyToSend) return OfferListStatus.ReadyToSend;
        if (waitingForClient) return OfferListStatus.WaitingForClient;
        return OfferListStatus.Processing;
    }

    public static bool FlagFinancialNeedsReview(PurchaseRequisition requisition, DateTime nowUtc)
    {
        if (requisition.RequestStatus != nameof(RequestStatus.Active)) return false;

        var financialVersion = CurrentVersion(requisition, OfferPartType.Financial);
        if (financialVersion?.WorkflowStatus != nameof(OfferVersionStatus.Approved)) return false;
        if (!HasSentVersion(FindPart(requisition, OfferPartType.Financial))) return false;

        financialVersion.WorkflowStatus = nameof(OfferVersionStatus.NeedsReview);
        financialVersion.ReviewReason = OfferReviewReasons.TechnicalChange;
        financialVersion.NeedsReviewAt = nowUtc;
        financialVersion.UpdatedAt = nowUtc;
        foreach (var response in financialVersion.ClientResponses
                     .Where(response => response.Status == nameof(ClientResponseStatus.Pending)))
        {
            response.Status = nameof(ClientResponseStatus.Superseded);
            response.PreviousWorkflowStatus = nameof(OfferVersionStatus.Approved);
        }
        requisition.UpdatedAt = nowUtc;
        return true;
    }

    /// <summary>
    /// Manager confirms the financial part is unchanged after a technical change:
    /// keeps the earlier client approval and finishes any completion that is now possible.
    /// </summary>
    public static bool ConfirmFinancialUnchanged(
        PurchaseRequisition requisition,
        OfferPartVersion version,
        string notes,
        DateTime nowUtc,
        int? actorId)
    {
        if (requisition.RequestStatus != nameof(RequestStatus.Active)) return false;
        if (version.WorkflowStatus != nameof(OfferVersionStatus.NeedsReview)) return false;
        if (FindPart(requisition, OfferPartType.Financial)?.Id != version.OfferPartId) return false;

        // Pending client responses superseded by the technical change become pending again.
        foreach (var response in version.ClientResponses
                     .Where(response =>
                         response.Status == nameof(ClientResponseStatus.Superseded) &&
                         response.PreviousWorkflowStatus == nameof(OfferVersionStatus.Approved)))
        {
            response.Status = nameof(ClientResponseStatus.Pending);
            response.PreviousWorkflowStatus = null;
        }

        ApproveVersion(version, notes, nowUtc, actorId);
        requisition.UpdatedAt = nowUtc;
        TryComplete(requisition, nowUtc);
        return true;
    }

    public static void SupersedePendingResponses(PurchaseRequisition requisition, int? exceptResponseId = null)
    {
        foreach (var part in requisition.Parts)
        {
            foreach (var version in part.Versions)
            {
                foreach (var response in version.ClientResponses)
                {
                    if (response.Id == exceptResponseId) continue;
                    if (response.Status == nameof(ClientResponseStatus.Pending))
                    {
                        response.Status = nameof(ClientResponseStatus.Superseded);
                    }
                }
            }
        }
    }

    public static ClientResponseResult ApplyClientResponse(
        PurchaseRequisition requisition,
        ClientPartResponse response,
        ClientResponseStatus status,
        DateTime responseDate,
        string? comments,
        DateTime nowUtc,
        int? actorId)
    {
        response.Status = status.ToString();
        response.ResponseDate = responseDate;
        response.Comments = comments;
        response.RecordedById = actorId;
        response.RecordedAt = nowUtc;
        response.PreviousWorkflowStatus = null;
        requisition.UpdatedAt = nowUtc;

        if (status is ClientResponseStatus.ChangesRequested or ClientResponseStatus.DiscountRequested)
        {
            // The current version can no longer be approved or sent; a new version is required.
            if (response.OfferPartVersion is { } respondedVersion)
            {
                respondedVersion.WorkflowStatus = nameof(OfferVersionStatus.ChangesRequested);
                respondedVersion.UpdatedAt = nowUtc;
            }
        }

        if (status == ClientResponseStatus.Rejected)
        {
            requisition.RequestStatus = nameof(RequestStatus.Cancelled);
            requisition.EndReason = nameof(RequestEndReason.ClientRejected);
            requisition.EndedAt = nowUtc;
            requisition.EndedById = actorId;
            SupersedePendingResponses(requisition, response.Id);
            return new ClientResponseResult(false, true);
        }

        if (status == ClientResponseStatus.Approved)
        {
            var completed = TryComplete(requisition, nowUtc);
            return new ClientResponseResult(completed, false);
        }

        return new ClientResponseResult(false, false);
    }

    public static bool TryComplete(PurchaseRequisition requisition, DateTime nowUtc)
    {
        if (requisition.RequestStatus != nameof(RequestStatus.Active)) return false;

        var technical = CurrentVersion(requisition, OfferPartType.Technical);
        var financial = CurrentVersion(requisition, OfferPartType.Financial);
        if (technical is null || financial is null) return false;
        if (technical.WorkflowStatus != nameof(OfferVersionStatus.Approved) ||
            financial.WorkflowStatus != nameof(OfferVersionStatus.Approved))
        {
            return false;
        }

        if (!IsClientApproved(technical) || !IsClientApproved(financial)) return false;

        requisition.RequestStatus = nameof(RequestStatus.Completed);
        requisition.EndReason = nameof(RequestEndReason.Completed);
        requisition.EndedAt = nowUtc;
        requisition.UpdatedAt = nowUtc;
        return true;
    }

    public static string GetReviewReason(PurchaseRequisition requisition, OfferPart part, OfferPartVersion version)
    {
        if (version.VersionNumber <= 1) return OfferReviewReasons.Initial;

        if (part.PartType == nameof(OfferPartType.Financial) &&
            part.Versions.Any(candidate =>
                candidate.VersionNumber < version.VersionNumber &&
                candidate.ReviewReason == OfferReviewReasons.TechnicalChange &&
                candidate.WorkflowStatus == nameof(OfferVersionStatus.ChangesRequested)))
        {
            return OfferReviewReasons.FinancialRevision;
        }

        var latestResponse = part.Versions
            .SelectMany(candidate => candidate.ClientResponses)
            .OrderByDescending(response => response.ClientResponseRound?.SubmittedAt ?? DateTime.MinValue)
            .ThenByDescending(response => response.Id)
            .FirstOrDefault();

        return latestResponse?.Status switch
        {
            nameof(ClientResponseStatus.ChangesRequested) => OfferReviewReasons.ClientChanges,
            nameof(ClientResponseStatus.DiscountRequested) => OfferReviewReasons.DiscountRequested,
            _ => OfferReviewReasons.RevisedWork,
        };
    }

    public static void MarkSubmittedForReview(
        PurchaseRequisition requisition,
        OfferPart part,
        OfferPartVersion version,
        string notes,
        DateTime nowUtc,
        int? actorId)
    {
        version.WorkflowStatus = nameof(OfferVersionStatus.InReview);
        version.ReviewReason = GetReviewReason(requisition, part, version);
        version.SubmittedAt = nowUtc;
        version.SubmittedById = actorId;
        version.SubmittedNotes = notes;
        version.ReviewedAt = null;
        version.ReviewedById = null;
        version.ReviewNotes = null;
        version.UpdatedAt = nowUtc;
        requisition.UpdatedAt = nowUtc;
    }

    public static void ApproveVersion(
        OfferPartVersion version,
        string notes,
        DateTime nowUtc,
        int? actorId)
    {
        version.WorkflowStatus = nameof(OfferVersionStatus.Approved);
        version.ReviewedAt = nowUtc;
        version.ReviewedById = actorId;
        version.ReviewNotes = notes;
        version.NeedsReviewAt = null;
        version.UpdatedAt = nowUtc;
    }

    public static void RequestVersionChanges(
        OfferPartVersion version,
        string notes,
        DateTime nowUtc,
        int? actorId)
    {
        version.WorkflowStatus = nameof(OfferVersionStatus.ChangesRequested);
        version.ReviewedAt = nowUtc;
        version.ReviewedById = actorId;
        version.ReviewNotes = notes;
        version.NeedsReviewAt = null;
        version.UpdatedAt = nowUtc;
    }

    public static bool CanCreateNextVersion(PurchaseRequisition requisition, OfferPart part)
    {
        if (requisition.RequestStatus != nameof(RequestStatus.Active)) return false;
        var current = CurrentVersion(part);
        if (current is null) return true;
        if (current.WorkflowStatus == nameof(OfferVersionStatus.ChangesRequested)) return true;

        var latest = LatestResponse(current);
        return latest?.Status is nameof(ClientResponseStatus.ChangesRequested) or nameof(ClientResponseStatus.DiscountRequested);
    }
}
