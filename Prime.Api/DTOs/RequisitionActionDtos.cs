namespace Prime.Api.DTOs;

public record SubmitForReviewRequest(string Notes);

public record ReviewActionRequest(string Action, string Notes); // approve | changes-required | reject

public record RequestSubmitRequest(
    string? Notes = null,
    string? TechnicalNotes = null,
    string? FinancialNotes = null);

public record SetOfferTypeRequest(string OfferType);

public record SaveOfferDraftRequest(string? Notes);

public record RecordClientResponseRequest(
    string ResponseType,
    DateTime ResponseDate,
    string? Comments,
    string? PartType = null);