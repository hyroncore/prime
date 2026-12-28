using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Security.Claims;
using Prime.Api.Data;
using Prime.Api.DTOs;
using Prime.Api.Models;
using Prime.Api.Services;

namespace Prime.Api.Controllers;

[ApiController]
[Route("api/dashboard")]
public class DashboardController : ControllerBase
{
    private readonly PrimeDbContext _db;
    private readonly ILogger<DashboardController> _logger;

    public DashboardController(PrimeDbContext db, ILogger<DashboardController> logger)
    {
        _db = db;
        _logger = logger;
    }

    [HttpGet("stats")]
    public async Task<ActionResult<DashboardStatsDto>> GetStats()
    {
        if (User.IsInRole(UserRoles.Admin)) return Forbid();
        try
        {
            var requisitions = RequisitionAccess.ApplyScope(
                _db.PurchaseRequisitions.AsQueryable(), User);
            var rows = await IncludeOfferGraph(requisitions).ToListAsync();
            var statuses = rows.ToDictionary(
                row => row.Id,
                row => OfferWorkflowService.DeriveListStatus(row));

            var totalCount = rows.Count;
            var openCount = rows.Count(r => r.RequestStatus == nameof(RequestStatus.Active));
            var newCount = CountStatus(OfferListStatus.WaitingForEmployee);
            var reviewCount = CountStatus(OfferListStatus.InManagerReview);
            var processingCount = CountStatus(OfferListStatus.ReadyToSend) +
                CountStatus(OfferListStatus.NeedsFinancialReview) +
                CountStatus(OfferListStatus.Processing);
            var submittedCount = CountStatus(OfferListStatus.WaitingForClient);
            var archivedCount = rows.Count(r => r.ArchivedAt != null);
            var cancelledCount = rows.Count(r => r.RequestStatus == nameof(RequestStatus.Cancelled));
            var wonCount = rows.Count(r => r.RequestStatus == nameof(RequestStatus.Completed));
            var lostCount = rows.Count(r =>
                r.RequestStatus == nameof(RequestStatus.Cancelled) &&
                r.EndReason == nameof(RequestEndReason.ClientRejected));
            var decided = wonCount + lostCount;
            var winRate = decided == 0 ? 0 : Math.Round((double)wonCount / decided * 100, 1);
            var now = DateTime.UtcNow;

            int CountStatus(OfferListStatus status) =>
                rows.Count(r => r.RequestStatus == nameof(RequestStatus.Active) && statuses[r.Id] == status);

            var overdue = rows
                .Where(r => r.RequestStatus == nameof(RequestStatus.Active) && r.DueDate < now.Date)
                .OrderBy(r => r.DueDate)
                .Take(10)
                .Select(r => ToUrgent(r, statuses[r.Id], now, null))
                .ToList();
            var overdueCount = rows.Count(r =>
                r.RequestStatus == nameof(RequestStatus.Active) && r.DueDate < now.Date);

            var sectorBreakdown = rows
                .GroupBy(r => r.SectorCode)
                .Select(group => new SectorBreakdownDto(
                    group.Key,
                    Sectors.GetName(group.Key),
                    group.Count(),
                    group.Count(r => r.RequestStatus == nameof(RequestStatus.Active))))
                .OrderByDescending(group => group.Total)
                .ToList();

            var clientBreakdown = rows
                .GroupBy(r => new { r.ClientId, r.Client!.Name })
                .Select(group => new ClientBreakdownDto(
                    group.Key.ClientId,
                    group.Key.Name,
                    group.Count(),
                    group.Count(r => r.RequestStatus == nameof(RequestStatus.Active)),
                    group.Count(r => r.RequestStatus == nameof(RequestStatus.Completed))))
                .OrderByDescending(group => group.Total)
                .ToList();

            var usersQuery = _db.Users.AsQueryable();
            var clientsQuery = _db.Clients.AsQueryable();
            if (!User.IsInRole(UserRoles.Admin))
            {
                if (User.IsInRole(UserRoles.Manager))
                {
                    var managerId = GetCurrentUserId();
                    usersQuery = usersQuery.Where(u => u.Id == managerId || u.ManagerId == managerId);
                    var scopedClientIds = requisitions.Select(r => r.ClientId);
                    clientsQuery = clientsQuery.Where(c => scopedClientIds.Contains(c.Id));
                }
                else
                {
                    var userId = GetCurrentUserId();
                    usersQuery = usersQuery.Where(u => u.Id == userId);
                    var scopedClientIds = requisitions.Select(r => r.ClientId);
                    clientsQuery = clientsQuery.Where(c => scopedClientIds.Contains(c.Id));
                }
            }

            var totalUsers = await usersQuery.CountAsync();
            var activeUsers = await usersQuery.CountAsync(u => u.IsActive);
            var totalClients = await clientsQuery.CountAsync();
            var activeClients = rows
                .Where(r => r.RequestStatus == nameof(RequestStatus.Active))
                .Select(r => r.ClientId)
                .Distinct()
                .Count();
            var recentUsers = await usersQuery
                .OrderByDescending(u => u.CreatedAt)
                .Take(5)
                .Select(u => new RecentUserDto(
                    u.Id,
                    u.Username,
                    u.DisplayName,
                    u.Role,
                    u.IsActive,
                    u.LastLoginAt))
                .ToListAsync();
            var topClients = clientBreakdown.Take(5).Select(group => new TopClientDto(
                group.ClientId,
                group.ClientName,
                group.Total,
                group.Won)).ToList();

            return Ok(new DashboardStatsDto(
                openCount, newCount, reviewCount, processingCount, overdueCount, submittedCount,
                archivedCount, wonCount, lostCount, cancelledCount, totalCount,
                winRate, overdue, sectorBreakdown, clientBreakdown, totalUsers, activeUsers,
                totalClients, activeClients, recentUsers, topClients));
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error fetching dashboard stats");
            return StatusCode(500, new { message = "حدث خطأ أثناء جلب إحصائيات لوحة التحكم" });
        }
    }

    [HttpGet("user-stats")]
    [Authorize]
    public async Task<ActionResult<UserDashboardStatsDto>> GetUserStats()
    {
        if (User.IsInRole(UserRoles.Admin)) return Forbid();
        try
        {
            var userId = GetCurrentUserId();
            var userQuery = IncludeOfferGraph(_db.PurchaseRequisitions.Where(r => r.CreatedById == userId));
            var rows = await userQuery.ToListAsync();
            var statuses = rows.ToDictionary(
                row => row.Id,
                row => OfferWorkflowService.DeriveListStatus(row));

            var openCount = rows.Count(r => r.RequestStatus == nameof(RequestStatus.Active));
            var draftCount = rows.Count(r =>
                r.RequestStatus == nameof(RequestStatus.Active) &&
                r.Parts.Any(part =>
                    OfferWorkflowService.CurrentVersion(part)?.WorkflowStatus == nameof(OfferVersionStatus.Draft)));
            var awaitingReview = rows.Count(r =>
                r.RequestStatus == nameof(RequestStatus.Active) &&
                statuses[r.Id] is OfferListStatus.InManagerReview or OfferListStatus.NeedsFinancialReview);
            var awaitingClientResponse = rows.Count(r =>
                r.RequestStatus == nameof(RequestStatus.Active) &&
                statuses[r.Id] == OfferListStatus.WaitingForClient);
            var reviseCount = rows.Count(r =>
                r.RequestStatus == nameof(RequestStatus.Active) && IsRevisionNeeded(r));
            var wonCount = rows.Count(r => r.RequestStatus == nameof(RequestStatus.Completed));
            var lostCount = rows.Count(r =>
                r.RequestStatus == nameof(RequestStatus.Cancelled) &&
                r.EndReason == nameof(RequestEndReason.ClientRejected));
            var decided = wonCount + lostCount;
            var winRate = decided == 0 ? 0 : Math.Round((double)wonCount / decided * 100, 1);
            var now = DateTime.UtcNow;
            var overdueCount = rows.Count(r =>
                r.RequestStatus == nameof(RequestStatus.Active) && r.DueDate < now.Date);

            var actionRequired = rows
                .Where(r => r.RequestStatus == nameof(RequestStatus.Active) &&
                    statuses[r.Id] is OfferListStatus.WaitingForEmployee or OfferListStatus.ReadyToSend)
                .OrderBy(r => r.DueDate)
                .Select(r =>
                {
                    var nextAction = statuses[r.Id] == OfferListStatus.ReadyToSend
                        ? "أرسل النسخة المعتمدة إلى العميل"
                        : IsRevisionNeeded(r)
                            ? "نفّذ ملاحظات المدير أو تعديلات العميل ثم أرسل نسخة جديدة"
                            : "أكمل تجهيز أجزاء العرض وأرسلها للمراجعة";
                    return ToUrgent(r, statuses[r.Id], now, nextAction);
                })
                .ToList();

            return Ok(new UserDashboardStatsDto(
                openCount,
                draftCount,
                awaitingReview,
                awaitingClientResponse,
                reviseCount,
                overdueCount,
                wonCount,
                lostCount,
                winRate,
                actionRequired
            ));
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error fetching user stats");
            return StatusCode(500, new { message = "حدث خطأ أثناء جلب إحصائيات المستخدم" });
        }
    }

    [HttpGet("user-activity")]
    [Authorize]
    public async Task<ActionResult<List<UserRecentActivityDto>>> GetUserActivity(
        [FromQuery] int limit = 8)
    {
        if (User.IsInRole(UserRoles.Admin)) return Forbid();
        try
        {
            var userId = GetCurrentUserId();
            limit = Math.Clamp(limit, 1, 50);
            var activities = await _db.RequisitionAuditLogs
                .AsNoTracking()
                .Where(log => log.Requisition != null && log.Requisition.CreatedById == userId)
                .OrderByDescending(log => log.CreatedAt)
                .ThenByDescending(log => log.Id)
                .Take(limit)
                .Select(log => new UserRecentActivityDto(
                    log.Id,
                    log.RequisitionId,
                    log.Requisition!.Identifier,
                    log.Action,
                    log.StatusFrom,
                    log.StatusTo,
                    log.Notes,
                    log.CreatedAt,
                    log.ActorUser != null ? log.ActorUser.DisplayName : null))
                .ToListAsync();

            return Ok(activities);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error fetching user activity");
            return StatusCode(500, new { message = "حدث خطأ أثناء جلب سجل النشاط" });
        }
    }

    [HttpGet("admin-stats")]
    [Authorize(Roles = "Admin")]
    public async Task<ActionResult<AdminDashboardStatsDto>> GetAdminStats()
    {
        try
        {
            const string adminRole = "Admin";
            const string managerRole = "Manager";
            const string userRole = "User";

            var usersByRole = await _db.Users
                .GroupBy(u => u.Role)
                .Select(group => new
                {
                    Role = group.Key,
                    Total = group.Count(),
                    Active = group.Count(u => u.IsActive)
                })
                .ToDictionaryAsync(group => group.Role);
            var totalUsers = usersByRole.Values.Sum(group => group.Total);
            var activeUsers = usersByRole.Values.Sum(group => group.Active);
            var inactiveUsers = totalUsers - activeUsers;
            var adminCount = usersByRole.GetValueOrDefault(adminRole)?.Total ?? 0;
            var managerCount = usersByRole.GetValueOrDefault(managerRole)?.Total ?? 0;
            var userCount = usersByRole.GetValueOrDefault(userRole)?.Total ?? 0;
            var totalClients = await _db.Clients.CountAsync();

            // Admin dashboard must not expose requisition-derived data.
            const int activeClients = 0;
            var topClients = new List<TopClientDto>();

            var recentUsers = await _db.Users
                .OrderByDescending(u => u.CreatedAt)
                .Take(5)
                .Select(u => new RecentUserDto(
                    u.Id,
                    u.Username,
                    u.DisplayName,
                    u.Role,
                    u.IsActive,
                    u.LastLoginAt))
                .ToListAsync();

            return Ok(new AdminDashboardStatsDto(
                totalUsers,
                activeUsers,
                inactiveUsers,
                adminCount,
                managerCount,
                userCount,
                totalClients,
                activeClients,
                recentUsers,
                topClients));
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error fetching admin stats");
            return StatusCode(500, new { message = "حدث خطأ أثناء جلب إحصائيات الإدارة" });
        }
    }

    [HttpGet("manager-stats")]
    [Authorize(Roles = "Manager")]
    public async Task<ActionResult<ManagerDashboardStatsDto>> GetManagerStats()
    {
        if (User.IsInRole(UserRoles.Admin)) return Forbid();
        try
        {
            var userId = GetCurrentUserId();
            var teamUsers = await _db.Users
                .Where(u => u.IsActive &&
                    u.Role == UserRoles.User &&
                    u.ManagerId == userId)
                .ToListAsync();
            var teamUserIds = teamUsers.Select(u => u.Id).ToList();

            var requisitionsQuery = _db.PurchaseRequisitions
                .Where(r => r.CreatedById == userId ||
                    (r.CreatedById.HasValue && teamUserIds.Contains(r.CreatedById.Value)));
            var teamRows = await IncludeOfferGraph(requisitionsQuery).ToListAsync();
            var statuses = teamRows.ToDictionary(
                row => row.Id,
                row => OfferWorkflowService.DeriveListStatus(row));

            var teamVolume = teamRows.Count;
            var pendingReview = teamRows.Count(r =>
                r.RequestStatus == nameof(RequestStatus.Active) &&
                statuses[r.Id] is OfferListStatus.InManagerReview or OfferListStatus.NeedsFinancialReview);
            var wonCount = teamRows.Count(r => r.RequestStatus == nameof(RequestStatus.Completed));
            var lostCount = teamRows.Count(r =>
                r.RequestStatus == nameof(RequestStatus.Cancelled) &&
                r.EndReason == nameof(RequestEndReason.ClientRejected));
            var decided = wonCount + lostCount;
            var winRate = decided == 0 ? 0 : Math.Round((double)wonCount / decided * 100, 1);
            var now = DateTime.UtcNow;

            var pendingReviews = teamRows
                .Where(r => r.RequestStatus == nameof(RequestStatus.Active) &&
                    statuses[r.Id] is OfferListStatus.InManagerReview or OfferListStatus.NeedsFinancialReview)
                .OrderBy(r => r.DueDate)
                .Select(r => ToUrgent(r, statuses[r.Id], now, null))
                .ToList();

            var teamPerformance = teamUsers.Select(user =>
            {
                var userRows = teamRows.Where(row => row.CreatedById == user.Id).ToList();
                var userOpen = userRows.Count(row => row.RequestStatus == nameof(RequestStatus.Active));
                var userRevise = userRows.Count(row =>
                    row.RequestStatus == nameof(RequestStatus.Active) && IsRevisionNeeded(row));
                var userSubmitted = userRows.Count(row =>
                    row.RequestStatus == nameof(RequestStatus.Active) &&
                    statuses[row.Id] == OfferListStatus.WaitingForClient);
                var userWon = userRows.Count(row => row.RequestStatus == nameof(RequestStatus.Completed));
                var userLost = userRows.Count(row =>
                    row.RequestStatus == nameof(RequestStatus.Cancelled) &&
                    row.EndReason == nameof(RequestEndReason.ClientRejected));
                var userDecided = userWon + userLost;
                var userWinRate = userDecided == 0
                    ? 0
                    : Math.Round((double)userWon / userDecided * 100, 1);

                return new TeamMemberStatsDto(
                    user.Id,
                    user.DisplayName,
                    userOpen,
                    userRevise,
                    userSubmitted,
                    userWon,
                    userWinRate);
            }).ToList();

            return Ok(new ManagerDashboardStatsDto(
                teamVolume,
                pendingReview,
                winRate,
                wonCount,
                lostCount,
                teamPerformance,
                pendingReviews));
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error fetching manager stats");
            return StatusCode(500, new { message = "حدث خطأ أثناء جلب إحصائيات المدير" });
        }
    }

    [HttpGet("workflow-counts")]
    [Authorize(Policy = "req:review_action")]
    public async Task<ActionResult<WorkflowCountsDto>> GetWorkflowCounts()
    {
        if (User.IsInRole(UserRoles.Admin)) return Forbid();
        try
        {
            var managerId = GetCurrentUserId();
            var query = _db.PurchaseRequisitions
                .Where(r => r.CreatedById == managerId ||
                    (r.CreatedBy != null && r.CreatedBy.ManagerId == managerId));
            var rows = await IncludeOfferGraph(query).ToListAsync();
            var reviewCount = rows.Count(r =>
                r.RequestStatus == nameof(RequestStatus.Active) &&
                OfferWorkflowService.DeriveListStatus(r) is
                    OfferListStatus.InManagerReview or OfferListStatus.NeedsFinancialReview);
            var archiveCount = rows.Count(r => r.ArchivedAt != null);

            return Ok(new WorkflowCountsDto(reviewCount, archiveCount));
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error fetching workflow counts");
            return StatusCode(500, new { message = "حدث خطأ أثناء جلب إحصائيات تدفق العمل" });
        }
    }

    private static IQueryable<PurchaseRequisition> IncludeOfferGraph(IQueryable<PurchaseRequisition> query) =>
        query
            .Include(r => r.Client)
            .Include(r => r.CreatedBy)
            .Include(r => r.Parts).ThenInclude(p => p.Versions).ThenInclude(v => v.ClientResponses).ThenInclude(response => response.ClientResponseRound)
            .Include(r => r.Parts).ThenInclude(p => p.Versions).ThenInclude(v => v.Attachments);

    private static bool IsRevisionNeeded(PurchaseRequisition requisition) =>
        requisition.Parts
            .Select(OfferWorkflowService.CurrentVersion)
            .Where(version => version is not null)
            .Any(version =>
                version!.WorkflowStatus == nameof(OfferVersionStatus.ChangesRequested) ||
                OfferWorkflowService.LatestResponse(version)?.Status is
                    nameof(ClientResponseStatus.ChangesRequested) or
                    nameof(ClientResponseStatus.DiscountRequested));

    private static UrgentRequisitionDto ToUrgent(
        PurchaseRequisition requisition,
        OfferListStatus status,
        DateTime now,
        string? nextAction) => new(
            requisition.Id,
            requisition.Identifier,
            requisition.Title,
            requisition.Client?.Name ?? string.Empty,
            requisition.Client?.CompanyName ?? string.Empty,
            requisition.DueDate,
            status.ToString(),
            (int)Math.Ceiling((requisition.DueDate - now).TotalDays),
            nextAction);

    private int GetCurrentUserId()
    {
        var idClaim = User.FindFirstValue(ClaimTypes.NameIdentifier);
        return int.TryParse(idClaim, out var id) ? id : 0;
    }
}
