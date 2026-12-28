namespace Prime.Api.Models;

public class OfferPart
{
    public int Id { get; set; }

    public int RequisitionId { get; set; }

    public PurchaseRequisition? Requisition { get; set; }

    public string PartType { get; set; } = string.Empty;

    public List<OfferPartVersion> Versions { get; set; } = new();
}
