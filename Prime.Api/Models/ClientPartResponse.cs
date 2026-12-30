namespace Prime.Api.Models;

public class ClientPartResponse
{
    public int Id { get; set; }

    public int ClientResponseRoundId { get; set; }

    public ClientResponseRound? ClientResponseRound { get; set; }

    public string PartType { get; set; } = string.Empty;

    public string Status { get; set; } = nameof(ClientResponseStatus.Pending);

    public string? OfferNumber { get; set; }

    public int? OfferRevision { get; set; }

    public string? SubmissionNotes { get; set; }

    public DateTime? ResponseDate { get; set; }

    public string? Comments { get; set; }

    public int? RecordedById { get; set; }

    public AppUser? RecordedBy { get; set; }

    public DateTime? RecordedAt { get; set; }
}
