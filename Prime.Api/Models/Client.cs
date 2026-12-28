using System.ComponentModel.DataAnnotations;

namespace Prime.Api.Models;

public class Client
{
    public int Id { get; set; }

    [Required]
    public string Name { get; set; } = string.Empty;

    [Required]
    public string CompanyName { get; set; } = string.Empty;

    public bool IsActive { get; set; } = true;

    public string? PrimaryContactName { get; set; }

    public string? PrimaryContactPhone { get; set; }

    public string? Email { get; set; }

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public int? CreatedByUserId { get; set; }
    public AppUser? CreatedByUser { get; set; }

    public List<PurchaseRequisition> Requisitions { get; set; } = new();
}
