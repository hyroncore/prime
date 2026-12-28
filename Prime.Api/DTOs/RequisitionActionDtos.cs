namespace Prime.Api.DTOs;

public record SubmitForReviewRequest(string Notes);

public record ReviewActionRequest(string Action, string Notes); // approve | confirm-unchanged | changes-required

public record CreateVersionRequest(string? ChangeNote);

public record UpdateVersionRequest(string? ChangeNote);

public record RequestSubmitRequest(string Notes);

public record SubmitToClientRequest(
    List<string> Parts,
    string Notes);

public record RecordClientResponseRequest(
    string ResponseType,
    DateTime ResponseDate,
    string? Comments);
