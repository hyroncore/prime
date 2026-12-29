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
                await ArchiveOldRecordsAsync();
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Archival job failed");
            }

            // Run daily at 2 AM UTC
            var now = DateTime.UtcNow;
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

    private async Task ArchiveOldRecordsAsync()
    {
        using var scope = _sp.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PrimeDbContext>();

        var now = DateTime.UtcNow;
        var cutoff = now.AddDays(-60);

        var toArchive = await db.PurchaseRequisitions
            .Include(r => r.CreatedBy)
            .Where(r =>
                r.Status != nameof(WorkflowStatus.Archived) &&
                ((r.RequestStatus == nameof(RequestStatus.Completed) &&
                  (r.CompletedAt ?? r.UpdatedAt) < cutoff) ||
                 (r.RequestStatus == nameof(RequestStatus.Cancelled) &&
                  (r.CancelledAt ?? r.UpdatedAt) < cutoff)))
            .ToListAsync();

        if (toArchive.Count == 0) return;

        foreach (var r in toArchive)
        {
            var previousStatus = r.Status;
            r.Status = nameof(WorkflowStatus.Archived);
            r.ArchivedAt = now;

            db.RequisitionAuditLogs.Add(new RequisitionAuditLog
            {
                RequisitionId = r.Id,
                Action = "Archived",
                StatusFrom = previousStatus,
                StatusTo = nameof(WorkflowStatus.Archived),
                Notes = "Auto-archived 60 days after completion or cancellation.",
                CreatedAt = now
            });

            if (_notificationsEnabled)
            {
                var recipientIds = new HashSet<int>();
                if (r.CreatedById is > 0) recipientIds.Add(r.CreatedById.Value);
                if (r.CreatedBy?.ManagerId is > 0) recipientIds.Add(r.CreatedBy.ManagerId.Value);
                foreach (var recipientId in recipientIds)
                {
                    db.Notifications.Add(new Notification
                    {
                        RequisitionId = r.Id,
                        RecipientUserId = recipientId,
                        Type = NotificationTypes.RequestArchived,
                        Title = $"تمت أرشفة الطلب: {r.Identifier}",
                        Message = "تمت أرشفة الطلب تلقائياً بعد 60 يوماً من إغلاقه.",
                        DedupKey = $"{NotificationTypes.RequestArchived}:{r.Id}:{recipientId}",
                        CreatedAt = now
                    });
                }
            }
        }

        await db.SaveChangesAsync();
        _logger.LogInformation("Archived {Count} requisitions", toArchive.Count);
    }
}