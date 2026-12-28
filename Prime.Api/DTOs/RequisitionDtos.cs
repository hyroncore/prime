namespace Prime.Api.DTOs;

public record SectorDto(
    string Code,
    string NameArabic);

public record AuditLogDto(
    int Id,
    string Action,
    string? StatusFrom,
    string? StatusTo,
    string? Notes,
    DateTime CreatedAt,
    string? ReviewType = null,
    int? ActorUserId = null,
    string? ActorDisplayName = null);

public record AttachmentDto(
    int Id,
    int RequisitionId,
    int OfferPartVersionId,
    int? ClientPartResponseId,
    string FileName,
    string ContentType,
    long SizeBytes,
    DateTime UploadedAt);

public record OfferPartVersionDto(
    int Id,
    int VersionNumber,
    string? ChangeNote,
    string WorkflowStatus,
    string? ReviewReason,
    DateTime? SubmittedAt,
    int? SubmittedById,
    string? SubmittedByName,
    string? SubmittedNotes,
    DateTime? ReviewedAt,
    int? ReviewedById,
    string? ReviewedByName,
    string? ReviewNotes,
    DateTime? NeedsReviewAt,
    DateTime CreatedAt,
    DateTime UpdatedAt,
    List<AttachmentDto> Attachments);

public record OfferPartDto(
    int Id,
    string PartType,
    List<OfferPartVersionDto> Versions);

public record ClientPartResponseDto(
    int Id,
    int ClientResponseRoundId,
    int OfferPartVersionId,
    string PartType,
    int VersionNumber,
    string Status,
    DateTime? ResponseDate,
    string? Comments,
    int? RecordedById,
    string? RecordedByName,
    DateTime? RecordedAt,
    List<AttachmentDto> Attachments);

public record ClientResponseRoundDto(
    int Id,
    DateTime SubmittedAt,
    int? SubmittedById,
    string? SubmittedByName,
    string? Notes,
    List<ClientPartResponseDto> Responses);

public record RequisitionDto(
    int Id,
    string Identifier,
    string ExternalRef,
    int ClientId,
    string ClientName,
    string ClientCompanyName,
    string SectorCode,
    string SectorName,
    string Title,
    DateTime DueDate,
    string RequestStatus,
    string? EndReason,
    string? OfferMode,
    string ListStatus,
    DateTime? EndedAt,
    string? ClientNotes,
    DateTime CreatedAt,
    DateTime ReceivedAt,
    List<AuditLogDto>? AuditLogs = null,
    List<AttachmentDto>? Attachments = null,
    int? CreatedById = null,
    string? AssignedEmployeeName = null,
    int? ResponsibleManagerId = null,
    List<OfferPartDto>? Parts = null,
    List<ClientResponseRoundDto>? ClientResponseRounds = null,
    DateTime? UpdatedAt = null);

public record RequisitionStatsDto(
    int TotalCount,
    int OpenCount,
    int OverdueCount,
    int WonCount,
    int LostCount,
    double WinRate);
