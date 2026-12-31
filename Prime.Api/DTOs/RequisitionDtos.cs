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
    string? ActorDisplayName = null,
    string? OfferReference = null);

public record AttachmentDto(
    int Id,
    int RequisitionId,
    string FileName,
    string ContentType,
    long SizeBytes,
    DateTime UploadedAt,
    int? ClientResponseRoundId = null,
    string? PartType = null);

public record AttachmentPreviewTokenDto(string Token);

public record OfferDraftDto(
    int Id,
    int RequisitionId,
    string PartType,
    string? Notes);

public record OfferWorkspaceDto(
    List<OfferDraftDto> Drafts,
    string? ExpectedTechnicalNumber,
    string? ExpectedFinancialNumber);

public record ClientPartResponseDto(
    int Id,
    int ClientResponseRoundId,
    string PartType,
    string Status,
    string? SubmissionNotes,
    DateTime? ResponseDate,
    string? Comments,
    int? RecordedById,
    string? RecordedByName,
    DateTime? RecordedAt,
    string? OfferNumber = null,
    int? OfferRevision = null);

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
    List<AttachmentDto> Attachments,
    List<ClientPartResponseDto>? Responses = null);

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
    DateTime? UpdatedAt = null,
    string? OfferType = null);

public record RequisitionStatsDto(
    int TotalCount,
    int OpenCount,
    int OverdueCount,
    int WonCount,
    int LostCount,
    double WinRate);