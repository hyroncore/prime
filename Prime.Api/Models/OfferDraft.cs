namespace Prime.Api.Models;

public class OfferDraft
{
    public int Id { get; set; }

    public int RequisitionId { get; set; }

    public PurchaseRequisition? Requisition { get; set; }

    public string PartType { get; set; } = string.Empty;

    public string? Notes { get; set; }
}
