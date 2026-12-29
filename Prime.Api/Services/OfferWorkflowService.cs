using Prime.Api.Models;

namespace Prime.Api.Services;

public static class OfferWorkflowService
{
    public static bool TryParseOfferType(string? value, out OfferType offerType)
    {
        offerType = default;
        if (string.IsNullOrWhiteSpace(value)) return false;
        return Enum.TryParse(value.Trim(), true, out offerType) &&
               Enum.IsDefined(typeof(OfferType), offerType);
    }

    public static bool TryParsePartType(string? value, out OfferPartType partType)
    {
        partType = default;
        if (string.IsNullOrWhiteSpace(value)) return false;
        return Enum.TryParse(value.Trim(), true, out partType) &&
               Enum.IsDefined(typeof(OfferPartType), partType);
    }

    public static bool TryParseResponseType(string? value, out ClientResponseStatus responseType)
    {
        responseType = default;
        if (string.IsNullOrWhiteSpace(value)) return false;
        return Enum.TryParse(value.Trim(), true, out responseType) &&
               Enum.IsDefined(typeof(ClientResponseStatus), responseType) &&
               responseType != ClientResponseStatus.Pending;
    }

    public static ClientResponseRound? LatestRound(PurchaseRequisition requisition) =>
        requisition.ClientResponses
            .OrderByDescending(round => round.SubmittedAt)
            .ThenByDescending(round => round.Id)
            .FirstOrDefault();

    public static ClientResponseRound? PendingRound(PurchaseRequisition requisition) =>
        requisition.ClientResponses
            .Where(round =>
                round.Status == nameof(ClientResponseStatus.Pending) ||
                round.Responses.Any(response => response.Status == nameof(ClientResponseStatus.Pending)))
            .OrderByDescending(round => round.SubmittedAt)
            .ThenByDescending(round => round.Id)
            .FirstOrDefault();

    public static bool HasPartBeenSent(PurchaseRequisition requisition, OfferPartType partType) =>
        requisition.ClientResponses.Any(round =>
            round.Responses.Any(response => response.PartType == partType.ToString()));

    public static ClientPartResponse? LatestPartResponse(
        PurchaseRequisition requisition,
        OfferPartType partType) =>
        requisition.ClientResponses
            .SelectMany(round => round.Responses
                .Where(response => response.PartType == partType.ToString())
                .Select(response => new { Round = round, Response = response }))
            .OrderByDescending(item => item.Round.SubmittedAt)
            .ThenByDescending(item => item.Round.Id)
            .ThenByDescending(item => item.Response.Id)
            .Select(item => item.Response)
            .FirstOrDefault();

    public static List<ClientPartResponse> LatestPartResponses(PurchaseRequisition requisition) =>
        requisition.ClientResponses
            .SelectMany(round => round.Responses.Select(response => new { Round = round, Response = response }))
            .OrderByDescending(item => item.Round.SubmittedAt)
            .ThenByDescending(item => item.Round.Id)
            .ThenByDescending(item => item.Response.Id)
            .GroupBy(item => item.Response.PartType)
            .Select(group => group.First().Response)
            .ToList();

    public static bool IsCombined(PurchaseRequisition requisition) =>
        string.Equals(requisition.OfferType, nameof(OfferType.Combined), StringComparison.OrdinalIgnoreCase);

    public static bool IsSeparate(PurchaseRequisition requisition) =>
        string.Equals(requisition.OfferType, nameof(OfferType.Separate), StringComparison.OrdinalIgnoreCase);

    public static bool IsFinancialUnlocked(PurchaseRequisition requisition)
    {
        if (IsCombined(requisition)) return true;
        if (!IsSeparate(requisition)) return false;
        return LatestPartResponse(requisition, OfferPartType.Technical)?.Status ==
               nameof(ClientResponseStatus.Approved);
    }

    public static bool CanSendFinancialSeparately(PurchaseRequisition requisition) =>
        IsSeparate(requisition) &&
        LatestPartResponse(requisition, OfferPartType.Technical)?.Status ==
            nameof(ClientResponseStatus.Approved) &&
        !HasPartBeenSent(requisition, OfferPartType.Financial);

    public static bool HasOutstandingRevision(PurchaseRequisition requisition)
    {
        var latestRound = LatestRound(requisition);
        if (latestRound is null) return false;
        if (latestRound.Responses.Count > 0)
        {
            return latestRound.Responses.Any(response =>
                response.Status is nameof(ClientResponseStatus.ChangesRequested) or
                    nameof(ClientResponseStatus.DiscountRequested));
        }

        return latestRound.Status == nameof(ClientResponseStatus.ChangesRequested);
    }

    public static List<OfferPartType> PartsNeedingRevision(PurchaseRequisition requisition)
    {
        var latestRound = requisition.ClientResponses
            .Where(round => round.Responses.Count > 0)
            .OrderByDescending(round => round.SubmittedAt)
            .ThenByDescending(round => round.Id)
            .FirstOrDefault();
        if (latestRound is null) return new List<OfferPartType>();

        var parts = new List<OfferPartType>();
        foreach (var response in latestRound.Responses.Where(response =>
                     response.Status is nameof(ClientResponseStatus.ChangesRequested) or
                         nameof(ClientResponseStatus.DiscountRequested)))
        {
            if (TryParsePartType(response.PartType, out var partType) &&
                !parts.Contains(partType))
            {
                parts.Add(partType);
            }
        }

        return parts;
    }

    public static string AggregateRoundStatus(IReadOnlyCollection<ClientPartResponse> responses)
    {
        if (responses.Count == 0) return nameof(ClientResponseStatus.Pending);
        if (responses.Any(response => response.Status == nameof(ClientResponseStatus.Rejected)))
            return nameof(ClientResponseStatus.Rejected);
        if (responses.Any(response => response.Status == nameof(ClientResponseStatus.Pending)))
            return nameof(ClientResponseStatus.Pending);
        if (responses.Any(response => response.Status == nameof(ClientResponseStatus.ChangesRequested)))
            return nameof(ClientResponseStatus.ChangesRequested);
        if (responses.Any(response => response.Status == nameof(ClientResponseStatus.DiscountRequested)))
            return nameof(ClientResponseStatus.DiscountRequested);
        return nameof(ClientResponseStatus.Approved);
    }

    public static bool ShouldStartClientChangesReview(ClientResponseRound round)
    {
        if (round.Responses.Count == 0)
            return round.Status == nameof(ClientResponseStatus.ChangesRequested);
        if (round.Responses.Any(response => response.Status == nameof(ClientResponseStatus.Pending)))
            return false;
        if (round.Responses.Any(response => response.Status == nameof(ClientResponseStatus.Rejected)))
            return false;
        return round.Responses.Any(response =>
            response.Status is nameof(ClientResponseStatus.ChangesRequested) or
                nameof(ClientResponseStatus.DiscountRequested));
    }

    public static bool ShouldReturnSeparateToInProgress(
        PurchaseRequisition requisition,
        ClientResponseRound round)
    {
        if (!IsSeparate(requisition)) return false;
        if (round.Responses.Any(response => response.Status == nameof(ClientResponseStatus.Pending)))
            return false;
        if (round.Responses.Any(response => response.Status == nameof(ClientResponseStatus.Rejected)))
            return false;
        if (LatestPartResponse(requisition, OfferPartType.Technical)?.Status !=
            nameof(ClientResponseStatus.Approved))
            return false;
        return !HasPartBeenSent(requisition, OfferPartType.Financial);
    }

    public static bool CanComplete(PurchaseRequisition requisition, out bool dueToRejection)
    {
        dueToRejection = false;
        var latestParts = LatestPartResponses(requisition);
        if (latestParts.Count > 0)
        {
            if (latestParts.Any(response => response.Status == nameof(ClientResponseStatus.Rejected)))
            {
                dueToRejection = true;
                return true;
            }

            var technicalApproved = latestParts.Any(response =>
                response.PartType == nameof(OfferPartType.Technical) &&
                response.Status == nameof(ClientResponseStatus.Approved));
            var financialApproved = latestParts.Any(response =>
                response.PartType == nameof(OfferPartType.Financial) &&
                response.Status == nameof(ClientResponseStatus.Approved));
            return technicalApproved && financialApproved;
        }

        var latestRound = LatestRound(requisition);
        return latestRound?.Status is nameof(ClientResponseStatus.Approved) or
            nameof(ClientResponseStatus.Rejected);
    }
}
