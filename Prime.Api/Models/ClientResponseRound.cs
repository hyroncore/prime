namespace Prime.Api.Models;

public class ClientResponseRound
{
    public int Id { get; set; }

    public int RequisitionId { get; set; }

    public PurchaseRequisition? Requisition { get; set; }

    public DateTime SubmittedAt { get; set; } = DateTime.UtcNow;

    public int? SubmittedById { get; set; }

    public AppUser? SubmittedBy { get; set; }

    public string? Notes { get; set; }

    public List<ClientPartResponse> Responses { get; set; } = new();
}
