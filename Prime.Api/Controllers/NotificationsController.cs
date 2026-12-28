using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using Prime.Api.Data;
using Prime.Api.DTOs;
using Prime.Api.Models;
using Prime.Api.Services;
using System.Security.Claims;

namespace Prime.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/notifications")]
public class NotificationsController : ControllerBase
{
    private readonly PrimeDbContext _db;

    public NotificationsController(PrimeDbContext db)
    {
        _db = db;
    }

    [HttpGet]
    public async Task<ActionResult<NotificationsListDto>> List(
        [FromQuery] int limit = 50,
        [FromQuery] bool unreadOnly = false)
    {
        if (limit < 1) limit = 50;
        if (limit > 200) limit = 200;

        var query = VisibleNotifications(_db.Notifications.Where(n => n.DismissedAt == null));

        if (unreadOnly)
        {
            query = query.Where(n => n.ReadAt == null);
        }

        var items = await query
            .OrderByDescending(n => n.CreatedAt)
            .Take(limit)
            .Select(n => new NotificationDto(
                n.Id,
                n.RequisitionId,
                n.Requisition != null ? n.Requisition.Identifier : null,
                n.Type,
                n.Title,
                n.Message,
                n.CreatedAt,
                n.ReadAt))
            .ToListAsync();

        var unreadQuery = VisibleNotifications(
            _db.Notifications.Where(n => n.DismissedAt == null && n.ReadAt == null));

        var unreadCount = await unreadQuery.CountAsync();

        return Ok(new NotificationsListDto(items, unreadCount));
    }

    [HttpPost("{id:int}/read")]
    public async Task<IActionResult> MarkRead(int id)
    {
        var notification = await _db.Notifications
            .Include(n => n.Requisition)
                .ThenInclude(r => r!.CreatedBy)
            .FirstOrDefaultAsync(n => n.Id == id);
        if (notification is null)
        {
            return NotFound();
        }

        if (!CanSeeNotification(notification))
        {
            return Forbid();
        }

        notification.ReadAt ??= DateTime.UtcNow;
        await _db.SaveChangesAsync();
        return NoContent();
    }

    [HttpPost("read-all")]
    public async Task<IActionResult> MarkAllRead()
    {
        var now = DateTime.UtcNow;
        var query = VisibleNotifications(
            _db.Notifications.Where(n => n.DismissedAt == null && n.ReadAt == null));

        await query.ExecuteUpdateAsync(s => s.SetProperty(n => n.ReadAt, now));

        return NoContent();
    }

    private IQueryable<Notification> VisibleNotifications(IQueryable<Notification> query)
    {
        var user = ControllerContext.HttpContext?.User;
        if (user?.IsInRole(UserRoles.Admin) == true)
        {
            return query.Where(n => false);
        }

        if (!int.TryParse(user?.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
        {
            return query.Where(n => false);
        }

        var ownedNotifications = query.Where(n =>
            n.RecipientUserId == null &&
            n.Requisition != null &&
            n.Requisition.CreatedById == userId &&
            (n.Type == NotificationTypes.DueSoon ||
             n.Type == NotificationTypes.Overdue ||
             n.Type == NotificationTypes.SubmittedFollowUp ||
             n.Type == NotificationTypes.ManagerReviewAccepted ||
             n.Type == NotificationTypes.InternalApprovalGranted ||
             n.Type == NotificationTypes.RequisitionRevisionRequested));

        var visible = query
            .Where(n => n.RecipientUserId == userId)
            .Union(ownedNotifications);

        if (user?.IsInRole(UserRoles.Manager) == true)
        {
            var managedNotifications = query.Where(n =>
                n.RecipientUserId == null &&
                n.Requisition != null &&
                n.Requisition.CreatedBy != null &&
                n.Requisition.CreatedBy.ManagerId == userId &&
                (n.Type == NotificationTypes.ManagerInputRequested ||
                 n.Type == NotificationTypes.ManagerReviewRequested ||
                 n.Type == NotificationTypes.InternalApprovalRequested ||
                 n.Type == NotificationTypes.DueSoon ||
                 n.Type == NotificationTypes.Overdue ||
                 n.Type == NotificationTypes.SubmittedFollowUp));

            visible = visible.Union(managedNotifications);
        }

        return visible;
    }

    private static bool IsManagerNotification(string type) =>
        type == NotificationTypes.ManagerInputRequested ||
        type == NotificationTypes.ManagerReviewRequested ||
        type == NotificationTypes.InternalApprovalRequested;

    private static bool IsUserNotification(string type) =>
        type == NotificationTypes.ManagerReviewAccepted ||
        type == NotificationTypes.InternalApprovalGranted ||
        type == NotificationTypes.RequisitionRevisionRequested;

    private static bool IsReminderNotification(string type) =>
        type == NotificationTypes.DueSoon ||
        type == NotificationTypes.Overdue ||
        type == NotificationTypes.SubmittedFollowUp;

    private bool CanSeeNotification(Notification notification)
    {
        var user = ControllerContext.HttpContext?.User;
        if (user?.IsInRole(UserRoles.Admin) == true)
        {
            return false;
        }

        if (notification.RecipientUserId.HasValue)
        {
            return int.TryParse(user?.FindFirstValue(ClaimTypes.NameIdentifier), out var recipientId) &&
                notification.RecipientUserId.Value == recipientId;
        }

        if (!int.TryParse(user?.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
        {
            return false;
        }

        if (IsReminderNotification(notification.Type))
        {
            return notification.Requisition?.CreatedById == userId ||
                (user?.IsInRole(UserRoles.Manager) == true &&
                 notification.Requisition?.CreatedBy?.ManagerId == userId);
        }

        if (IsManagerNotification(notification.Type))
        {
            return user?.IsInRole(UserRoles.Manager) == true &&
                notification.Requisition?.CreatedBy?.ManagerId == userId;
        }

        if (IsUserNotification(notification.Type))
        {
            return notification.Requisition?.CreatedById == userId;
        }

        return false;
    }
}