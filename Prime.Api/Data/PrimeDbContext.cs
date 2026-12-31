using Microsoft.EntityFrameworkCore;
using Prime.Api.Models;

namespace Prime.Api.Data;

public class PrimeDbContext : DbContext
{
    public PrimeDbContext(DbContextOptions<PrimeDbContext> options) : base(options)
    {
    }

    public DbSet<Client> Clients => Set<Client>();
    public DbSet<RequisitionSequence> RequisitionSequences => Set<RequisitionSequence>();
    public DbSet<OfferSequence> OfferSequences => Set<OfferSequence>();
    public DbSet<OfferDraft> OfferDrafts => Set<OfferDraft>();
    public DbSet<PurchaseRequisition> PurchaseRequisitions => Set<PurchaseRequisition>();
    public DbSet<RequisitionAuditLog> RequisitionAuditLogs => Set<RequisitionAuditLog>();
    public DbSet<RequisitionAttachment> RequisitionAttachments => Set<RequisitionAttachment>();
    public DbSet<ClientResponseRound> ClientResponseRounds => Set<ClientResponseRound>();
    public DbSet<ClientPartResponse> ClientPartResponses => Set<ClientPartResponse>();
    public DbSet<Notification> Notifications => Set<Notification>();
    public DbSet<AppUser> Users => Set<AppUser>();
    public DbSet<Permission> Permissions => Set<Permission>();
    public DbSet<RolePermission> RolePermissions => Set<RolePermission>();
    public DbSet<UserPermission> UserPermissions => Set<UserPermission>();
    public DbSet<DatabaseBackupRecord> DatabaseBackupRecords => Set<DatabaseBackupRecord>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Client>(entity =>
        {
            entity.Property(c => c.Name).IsRequired();
            entity.Property(c => c.CompanyName).IsRequired();
            entity.Property(c => c.IsActive).HasDefaultValue(true);
            entity.Property(c => c.CreatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
            entity.HasIndex(c => new { c.Name, c.CompanyName }).IsUnique();

            entity.HasOne(c => c.CreatedByUser)
                  .WithMany()
                  .HasForeignKey(c => c.CreatedByUserId)
                  .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<RequisitionSequence>(entity =>
        {
            entity.Property(s => s.SectorCode).IsRequired();
            entity.HasIndex(s => s.SectorCode).IsUnique();
        });

        modelBuilder.Entity<OfferSequence>(entity =>
        {
            entity.Property(s => s.Year).IsRequired();
            entity.HasIndex(s => s.Year).IsUnique();
        });

        modelBuilder.Entity<OfferDraft>(entity =>
        {
            entity.Property(draft => draft.PartType).IsRequired().HasMaxLength(20);
            entity.HasIndex(draft => new { draft.RequisitionId, draft.PartType }).IsUnique();
            entity.HasOne(draft => draft.Requisition)
                  .WithMany()
                  .HasForeignKey(draft => draft.RequisitionId)
                  .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<PurchaseRequisition>(entity =>
        {
            entity.Property(r => r.Identifier).IsRequired();
            entity.HasIndex(r => r.Identifier).IsUnique();
            entity.Property(r => r.ExternalRef).IsRequired();
            entity.Property(r => r.SectorCode).IsRequired();
            entity.Property(r => r.Title).IsRequired();
            entity.Property(r => r.RequestStatus).IsRequired().HasDefaultValue(nameof(RequestStatus.Active));
            entity.Property(r => r.Status).IsRequired().HasDefaultValue(nameof(WorkflowStatus.Draft));
            entity.Property(r => r.ReviewType).HasMaxLength(40);
            entity.Property(r => r.OfferType).HasMaxLength(20);
            entity.Property(r => r.CreatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
            entity.HasIndex(r => new { r.RequestStatus, r.Status });
            entity.HasIndex(r => new { r.OfferSequenceYear, r.OfferSequenceValue }).IsUnique();

            entity.HasOne(r => r.Client)
                  .WithMany(c => c.Requisitions)
                  .HasForeignKey(r => r.ClientId)
                  .OnDelete(DeleteBehavior.Restrict);

            entity.HasMany(r => r.AuditLogs)
                  .WithOne(a => a.Requisition)
                  .HasForeignKey(a => a.RequisitionId)
                  .OnDelete(DeleteBehavior.Cascade);

            entity.HasMany(r => r.ClientResponses)
                  .WithOne(response => response.Requisition)
                  .HasForeignKey(response => response.RequisitionId)
                  .OnDelete(DeleteBehavior.Cascade);

            entity.HasOne(r => r.CreatedBy)
                  .WithMany()
                  .HasForeignKey(r => r.CreatedById)
                  .OnDelete(DeleteBehavior.SetNull);

            entity.HasOne(r => r.ApprovedBy)
                  .WithMany()
                  .HasForeignKey(r => r.ApprovedById)
                  .OnDelete(DeleteBehavior.SetNull);

            entity.HasOne(r => r.SubmittedBy)
                  .WithMany()
                  .HasForeignKey(r => r.SubmittedById)
                  .OnDelete(DeleteBehavior.SetNull);

            entity.HasOne(r => r.ProcessedBy)
                  .WithMany()
                  .HasForeignKey(r => r.ProcessedById)
                  .OnDelete(DeleteBehavior.SetNull);

            entity.HasOne(r => r.RevisedBy)
                  .WithMany()
                  .HasForeignKey(r => r.RevisedById)
                  .OnDelete(DeleteBehavior.SetNull);

            entity.HasOne(r => r.OutcomeRecordedBy)
                  .WithMany()
                  .HasForeignKey(r => r.OutcomeRecordedById)
                  .OnDelete(DeleteBehavior.SetNull);

            entity.HasOne(r => r.DeclinedBy)
                  .WithMany()
                  .HasForeignKey(r => r.DeclinedById)
                  .OnDelete(DeleteBehavior.SetNull);

            entity.HasOne(r => r.ArchivedBy)
                  .WithMany()
                  .HasForeignKey(r => r.ArchivedById)
                  .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<RequisitionAuditLog>(entity =>
        {
            entity.Property(a => a.Action).IsRequired();
            entity.Property(a => a.OfferReference).HasMaxLength(100);
            entity.Property(a => a.CreatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
            entity.HasOne(a => a.ActorUser)
                  .WithMany()
                  .HasForeignKey(a => a.ActorUserId)
                  .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<ClientResponseRound>(entity =>
        {
            entity.Property(response => response.Status).IsRequired();
            entity.Property(response => response.SubmittedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
            entity.HasIndex(response => new { response.RequisitionId, response.SubmittedAt });
            entity.HasOne(response => response.SubmittedBy)
                  .WithMany()
                  .HasForeignKey(response => response.SubmittedById)
                  .OnDelete(DeleteBehavior.SetNull);
            entity.HasOne(response => response.RecordedBy)
                  .WithMany()
                  .HasForeignKey(response => response.RecordedById)
                  .OnDelete(DeleteBehavior.SetNull);
            entity.HasMany(response => response.Responses)
                  .WithOne(partResponse => partResponse.ClientResponseRound)
                  .HasForeignKey(partResponse => partResponse.ClientResponseRoundId)
                  .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<ClientPartResponse>(entity =>
        {
            entity.Property(response => response.PartType).IsRequired().HasMaxLength(20);
            entity.Property(response => response.OfferNumber).HasMaxLength(20);
            entity.Property(response => response.Status).IsRequired()
                  .HasDefaultValue(nameof(ClientResponseStatus.Pending));
            entity.HasIndex(response => new { response.ClientResponseRoundId, response.PartType })
                  .IsUnique();
            entity.HasIndex(response => new { response.OfferNumber, response.OfferRevision })
                  .IsUnique();
            entity.HasIndex(response => response.Status);
            entity.HasOne(response => response.RecordedBy)
                  .WithMany()
                  .HasForeignKey(response => response.RecordedById)
                  .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<RequisitionAttachment>(entity =>
        {
            entity.Property(a => a.FileName).IsRequired();
            entity.Property(a => a.StoredFileName).IsRequired();
            entity.Property(a => a.PartType).HasMaxLength(20);
            entity.Property(a => a.UploadedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
            entity.HasIndex(a => new { a.RequisitionId, a.FileName });
            entity.HasOne(a => a.Requisition)
                  .WithMany(r => r.Attachments)
                  .HasForeignKey(a => a.RequisitionId)
                  .OnDelete(DeleteBehavior.Cascade);

            entity.HasOne(a => a.ClientResponseRound)
                  .WithMany(response => response.Attachments)
                  .HasForeignKey(a => a.ClientResponseRoundId)
                  .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<Notification>(entity =>
        {
            entity.Property(n => n.Type).IsRequired();
            entity.Property(n => n.Title).IsRequired();
            entity.Property(n => n.Message).IsRequired();
            entity.Property(n => n.DedupKey).IsRequired();
            entity.HasIndex(n => n.DedupKey).IsUnique();
            entity.HasIndex(n => n.ReadAt);
            entity.Property(n => n.CreatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
            entity.HasOne(n => n.Requisition)
                  .WithMany()
                  .HasForeignKey(n => n.RequisitionId)
                  .OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(n => n.RecipientUser)
                  .WithMany()
                  .HasForeignKey(n => n.RecipientUserId)
                  .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<AppUser>(entity =>
        {
            entity.Property(u => u.Username).IsRequired();
            entity.HasIndex(u => u.Username).IsUnique();
            entity.Property(u => u.DisplayName).IsRequired();
            entity.Property(u => u.PasswordHash).IsRequired();
            entity.Property(u => u.Role).IsRequired();
            entity.Property(u => u.CreatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");

            entity.HasOne(u => u.Manager)
                  .WithMany(u => u.Subordinates)
                  .HasForeignKey(u => u.ManagerId)
                  .OnDelete(DeleteBehavior.SetNull);

        });

        modelBuilder.Entity<Permission>(entity =>
        {
            entity.Property(p => p.Key).IsRequired().HasMaxLength(100);
            entity.HasIndex(p => p.Key).IsUnique();
            entity.Property(p => p.Category).IsRequired().HasMaxLength(50);
        });

        modelBuilder.Entity<RolePermission>(entity =>
        {
            entity.HasIndex(rp => new { rp.Role, rp.PermissionId }).IsUnique();
            entity.HasOne(rp => rp.Permission)
                  .WithMany()
                  .HasForeignKey(rp => rp.PermissionId)
                  .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<UserPermission>(entity =>
        {
            entity.HasIndex(up => new { up.UserId, up.PermissionId }).IsUnique();
            entity.HasOne(up => up.Permission)
                  .WithMany()
                  .HasForeignKey(up => up.PermissionId)
                  .OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(up => up.User)
                  .WithMany()
                  .HasForeignKey(up => up.UserId)
                  .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<DatabaseBackupRecord>(entity =>
        {
            entity.Property(b => b.Notes).IsRequired();
            entity.Property(b => b.CreatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
            entity.HasIndex(b => b.CreatedAt);
            entity.HasOne(b => b.CreatedBy)
                  .WithMany()
                  .HasForeignKey(b => b.CreatedById)
                  .OnDelete(DeleteBehavior.SetNull);
        });
    }
}