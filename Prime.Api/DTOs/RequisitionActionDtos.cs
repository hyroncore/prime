namespace Prime.Api.DTOs;

public record SubmitForReviewRequest(string Notes);

public record ReviewActionRequest(string Action, string Notes); // approve | changes-required | reject

public record RequestSubmitRequest(string Notes);

public record RecordClientResponseRequest(
    string ResponseType,
    DateTime ResponseDate,
    string? Comments);