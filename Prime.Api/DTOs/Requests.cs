namespace Prime.Api.DTOs;

public record CreateRequisitionRequest(
    string ExternalRef,
    int ClientId,
    string SectorCode,
    string Title,
    DateTime DueDate,
    string? ClientNotes,
    DateTime? ReceivedAt = null);

public record UpdateStatusRequest(
    string Status,
    string Notes);

public record CreateClientRequest(
    string Name,
    string CompanyName,
    bool? IsActive = null,
    string? PrimaryContactName = null,
    string? PrimaryContactPhone = null,
    string? Email = null);

public record UpdateClientRequest(
    string Name,
    string CompanyName,
    bool? IsActive = null,
    string? PrimaryContactName = null,
    string? PrimaryContactPhone = null,
    string? Email = null);

public record UpdateRequisitionRequest(
    string ExternalRef,
    int ClientId,
    string SectorCode,
    string Title,
    DateTime DueDate,
    string? ClientNotes,
    DateTime? ReceivedAt = null);
