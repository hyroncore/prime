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
    string FileName,
    string ContentType,
    long SizeBytes,
    DateTime UploadedAt,
    int? ClientResponseRoundId = null);

public record ClientResponseRoundDto(
    int Id,
    string Status,
    DateTime SubmittedAt,
    int? SubmittedById,
    string? SubmittedByName,
    DateTime? ResponseDate,
    string? Comments,
    int? RecordedById,
    string? RecordedByName,
    List<AttachmentDto> Attachments);

public record RequisitionDto(
    int Id,
    string Identifier,
    string ExternalRef,
    int PlantId,
    string PlantName,
    string PlantShortCode,
    int ClientId,
    string ClientName,
    string SectorCode,
    string SectorName,
    string Title,
    DateTime DueDate,
    string RequestStatus,
    string WorkflowStatus,
    string? ReviewType,
    string? ClientNotes,
    DateTime CreatedAt,
    DateTime ReceivedAt,
    List<AuditLogDto>? AuditLogs = null,
    List<AttachmentDto>? Attachments = null,
    int? CreatedById = null,
    string? AssignedEmployeeName = null,
    int? ResponsibleManagerId = null,
    List<ClientResponseRoundDto>? ClientResponses = null,
    DateTime? CompletedAt = null,
    DateTime? CancelledAt = null,
    DateTime? UpdatedAt = null);

public record RequisitionStatsDto(
    int TotalCount,
    int OpenCount,
    int OverdueCount,
    int WonCount,
    int LostCount,
    double WinRate);