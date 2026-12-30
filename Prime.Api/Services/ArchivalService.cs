using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Prime.Api.Data;
using Prime.Api.Models;

namespace Prime.Api.Services;

public class ArchivalService : BackgroundService
{
    private readonly IServiceProvider _sp;
    private readonly ILogger<ArchivalService> _logger;
    private readonly bool _notificationsEnabled;

    public ArchivalService(IServiceProvider sp, ILogger<ArchivalService> logger, IConfiguration config)
    {
        _sp = sp;
        _logger = logger;
        _notificationsEnabled = config.GetValue("Notifications:Enabled", false);
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var scope = _sp.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<PrimeDbContext>();
                await ArchiveOldRecordsAsync(db, DateTime.UtcNow, _notificationsEnabled);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Archival job failed");
            }

            // Run daily at 2 AM UTC
            var nextRun = DateTime.UtcNow.Date.AddDays(1).AddHours(2);
            var delay = nextRun - DateTime.UtcNow;
            if (delay < TimeSpan.Zero) delay = TimeSpan.FromHours(1);

            try
            {
                await Task.Delay(delay, stoppingToken);
            }
            catch (OperationCanceledException) { }
        }
    }

    public static async Task<int> ArchiveOldRecordsAsync(
        PrimeDbContext db,
        DateTime now,
        bool notificationsEnabled = false)
    {
        var cutoff = now.AddDays(-60);

        var toArchive = await db.PurchaseRequisitions
            .Include(r => r.CreatedBy)
            .Where(r =>
                r.RequestStatus != nameof(RequestStatus.Archived) &&
                ((r.RequestStatus == nameof(RequestStatus.Completed) &&
                  (r.CompletedAt ?? r.UpdatedAt) < cutoff) ||
                 (r.RequestStatus == nameof(RequestStatus.Cancelled) &&
                  (r.CancelledAt ?? r.UpdatedAt) < cutoff)))
            .ToListAsync();

        if (toArchive.Count == 0) return 0;

        foreach (var r in toArchive)
        {
            var previousLifecycle = r.RequestStatus;
            r.RequestStatus = nameof(RequestStatus.Archived);
            r.ArchivedAt = now;

            db.RequisitionAuditLogs.Add(new RequisitionAuditLog
            {
                RequisitionId = r.Id,
                Action = "Archived",
                StatusFrom = previousLifecycle,
                StatusTo = nameof(RequestStatus.Archived),
                Notes = "Auto-archived 60 days after completion or cancellation.",
                CreatedAt = now
            });

            if (notificationsEnabled)
            {
                var recipientIds = new HashSet<int>();
                if (r.CreatedById is > 0) recipientIds.Add(r.CreatedById.Value);
                if (r.CreatedBy?.ManagerId is > 0) recipientIds.Add(r.CreatedBy.ManagerId.Value);
                foreach (var recipientId in recipientIds)
                {
                    var dedupKey = $"{NotificationTypes.RequestArchived}:{r.Id}:{recipientId}";
                    if (db.Notifications.Local.Any(n => n.DedupKey == dedupKey) ||
                        db.Notifications.Any(n => n.DedupKey == dedupKey))
                        continue;
                    db.Notifications.Add(new Notification
                    {
                        RequisitionId = r.Id,
                        RecipientUserId = recipientId,
                        Type = NotificationTypes.RequestArchived,
                        Title = $"تمت أرشفة الطلب: {r.Identifier}",
                        Message = "تمت أرشفة الطلب تلقائياً بعد 60 يوماً من إغلاقه.",
                        DedupKey = dedupKey,
                        CreatedAt = now
                    });
                }
            }
        }

        await db.SaveChangesAsync();
        return toArchive.Count;
    }
}
