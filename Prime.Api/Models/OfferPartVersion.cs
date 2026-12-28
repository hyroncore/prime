namespace Prime.Api.Models;

public class OfferPartVersion
{
    public int Id { get; set; }

    public int OfferPartId { get; set; }

    public OfferPart? OfferPart { get; set; }

    public int VersionNumber { get; set; }

    public string? ChangeNote { get; set; }

    public string WorkflowStatus { get; set; } = nameof(OfferVersionStatus.Draft);

    public string? ReviewReason { get; set; }

    public DateTime? SubmittedAt { get; set; }

    public int? SubmittedById { get; set; }

    public AppUser? SubmittedBy { get; set; }

    public string? SubmittedNotes { get; set; }

    public DateTime? ReviewedAt { get; set; }

    public int? ReviewedById { get; set; }

    public AppUser? ReviewedBy { get; set; }

    public string? ReviewNotes { get; set; }

    public DateTime? NeedsReviewAt { get; set; }

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    public List<ClientPartResponse> ClientResponses { get; set; } = new();

    public List<RequisitionAttachment> Attachments { get; set; } = new();
}
