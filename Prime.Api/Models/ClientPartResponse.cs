namespace Prime.Api.Models;

public class ClientPartResponse
{
    public int Id { get; set; }

    public int ClientResponseRoundId { get; set; }

    public ClientResponseRound? ClientResponseRound { get; set; }

    public int OfferPartVersionId { get; set; }

    public OfferPartVersion? OfferPartVersion { get; set; }

    public string Status { get; set; } = nameof(ClientResponseStatus.Pending);

    // Version workflow state captured when the part was sent; used to restore
    // the earlier client response when the manager confirms financial unchanged.
    public string? PreviousWorkflowStatus { get; set; }

    public DateTime? ResponseDate { get; set; }

    public string? Comments { get; set; }

    public int? RecordedById { get; set; }

    public AppUser? RecordedBy { get; set; }

    public DateTime? RecordedAt { get; set; }

    public List<RequisitionAttachment> Attachments { get; set; } = new();
}
