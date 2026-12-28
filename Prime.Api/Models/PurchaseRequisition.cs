using System.ComponentModel.DataAnnotations;

namespace Prime.Api.Models;

public class PurchaseRequisition
{
    public int Id { get; set; }

    [Required]
    public string Identifier { get; set; } = string.Empty;

    [Required]
    public string ExternalRef { get; set; } = string.Empty;

    public int ClientId { get; set; }

    public Client? Client { get; set; }

    [Required]
    public string SectorCode { get; set; } = string.Empty;

    [Required]
    public string Title { get; set; } = string.Empty;

    [Required]
    public DateTime DueDate { get; set; }

    public DateTime ReceivedAt { get; set; } = DateTime.UtcNow;

    [Required]
    public string RequestStatus { get; set; } = nameof(Prime.Api.Models.RequestStatus.Active);

    public string? OfferMode { get; set; }

    public string? EndReason { get; set; }

    public DateTime? EndedAt { get; set; }

    public int? EndedById { get; set; }

    public AppUser? EndedBy { get; set; }

    public string? ClientNotes { get; set; }

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    public int? CreatedById { get; set; }

    public AppUser? CreatedBy { get; set; }

    public DateTime? ArchivedAt { get; set; }

    public int? ArchivedById { get; set; }

    public AppUser? ArchivedBy { get; set; }

    public List<OfferPart> Parts { get; set; } = new();

    public List<RequisitionAuditLog> AuditLogs { get; set; } = new();

    public List<RequisitionAttachment> Attachments { get; set; } = new();

    public List<ClientResponseRound> ClientResponseRounds { get; set; } = new();
}
