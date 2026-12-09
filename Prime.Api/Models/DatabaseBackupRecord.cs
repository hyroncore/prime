namespace Prime.Api.Models;

public class DatabaseBackupRecord
{
    public int Id { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public int? CreatedById { get; set; }
    public AppUser? CreatedBy { get; set; }
    public string Notes { get; set; } = string.Empty;
    public long FileSize { get; set; }
}
