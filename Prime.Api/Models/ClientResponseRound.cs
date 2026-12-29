namespace Prime.Api.Models;

public class ClientResponseRound
{
    public int Id { get; set; }

    public int RequisitionId { get; set; }

    public PurchaseRequisition? Requisition { get; set; }

    public string Status { get; set; } = nameof(ClientResponseStatus.Pending);

    public DateTime SubmittedAt { get; set; } = DateTime.UtcNow;

    public int? SubmittedById { get; set; }

    public AppUser? SubmittedBy { get; set; }

    public DateTime? ResponseDate { get; set; }

    public string? Comments { get; set; }

    public int? RecordedById { get; set; }

    public AppUser? RecordedBy { get; set; }

    public List<ClientPartResponse> Responses { get; set; } = new();

    public List<RequisitionAttachment> Attachments { get; set; } = new();
}
