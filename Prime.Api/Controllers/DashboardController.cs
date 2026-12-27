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
        try
        {
            var requisitions = RequisitionAccess.ApplyScope(
                _db.PurchaseRequisitions.AsQueryable(), User);
            var workflowCounts = await requisitions
                .GroupBy(r => r.Status)
                .Select(group => new { Status = group.Key, Count = group.Count() })
                .ToDictionaryAsync(group => group.Status, group => group.Count);
            int CountWorkflow(string status) => workflowCounts.GetValueOrDefault(status);
            var totalCount = await requisitions.CountAsync();
            var openCount = await requisitions
                .CountAsync(r => r.RequestStatus == nameof(RequestStatus.Active));
            var newCount = CountWorkflow(nameof(WorkflowStatus.Draft));
            var reviewCount = CountWorkflow(nameof(WorkflowStatus.InReview));
            var processingCount = CountWorkflow(nameof(WorkflowStatus.InProgress));
            var submittedCount = CountWorkflow(nameof(WorkflowStatus.SentToClient));
            var archivedCount = CountWorkflow(nameof(WorkflowStatus.Archived));
            var cancelledCount = await requisitions.CountAsync(r =>
                r.RequestStatus == nameof(RequestStatus.Cancelled));
            var completedOutcomes = await requisitions
                .Where(r => r.RequestStatus == nameof(RequestStatus.Completed))
                .Select(r => r.ClientResponses
                    .OrderByDescending(response => response.SubmittedAt)
                    .Select(response => response.Status)
                    .FirstOrDefault())
                .ToListAsync();
            var wonCount = completedOutcomes.Count(status => status == nameof(ClientResponseStatus.Approved));
            var lostCount = completedOutcomes.Count(status => status == nameof(ClientResponseStatus.Rejected));
            var decided = wonCount + lostCount;
            var winRate = decided == 0 ? 0 : Math.Round((double)wonCount / decided * 100, 1);
            var now = DateTime.UtcNow;

            var overdueQuery = requisitions
                .Where(r => r.RequestStatus == nameof(RequestStatus.Active) && r.DueDate < now.Date);
            var overdueCount = await overdueQuery.CountAsync();
            var overdueRows = await overdueQuery
                .OrderBy(r => r.DueDate)
                .Take(10)
                .Select(r => new
                {
                    r.Id,
                    r.Identifier,
                    r.Title,
                    ClientName = r.Plant!.Client!.Name,
                    PlantName = r.Plant.Name,
                    r.DueDate,
                    r.Status
                })
                .ToListAsync();
            var overdue = overdueRows.Select(r => new UrgentRequisitionDto(
                r.Id,
                r.Identifier,
                r.Title,
                r.ClientName,
                r.PlantName,
                r.DueDate,
                r.Status,
                (int)Math.Ceiling((r.DueDate - now).TotalDays))).ToList();

            var sectorRows = await requisitions
                .GroupBy(r => r.SectorCode)
                .Select(group => new
                {
                    SectorCode = group.Key,
                    Total = group.Count(),
                    Open = group.Count(r => r.RequestStatus == nameof(RequestStatus.Active))
                })
                .OrderByDescending(group => group.Total)
                .ToListAsync();
            var sectorBreakdown = sectorRows.Select(group => new SectorBreakdownDto(
                group.SectorCode,
                Sectors.GetName(group.SectorCode),
                group.Total,
                group.Open)).ToList();

            var clientRows = await requisitions
                .GroupBy(r => new { r.Plant!.ClientId, r.Plant.Client!.Name })
                .Select(group => new
                {
                    group.Key.ClientId,
                    ClientName = group.Key.Name,
                    Total = group.Count(),
                    Open = group.Count(r => r.RequestStatus == nameof(RequestStatus.Active))
                })
                .OrderByDescending(group => group.Total)
                .ToListAsync();
            var wonByClient = await requisitions
                .Where(r => r.RequestStatus == nameof(RequestStatus.Completed))
                .Select(r => new
                {
                    r.Plant!.ClientId,
                    Outcome = r.ClientResponses
                        .OrderByDescending(response => response.SubmittedAt)
                        .Select(response => response.Status)
                        .FirstOrDefault()
                })
                .Where(r => r.Outcome == nameof(ClientResponseStatus.Approved))
                .GroupBy(r => r.ClientId)
                .Select(group => new { ClientId = group.Key, Won = group.Count() })
                .ToDictionaryAsync(group => group.ClientId, group => group.Won);
            var clientBreakdown = clientRows.Select(group => new ClientBreakdownDto(
                group.ClientId,
                group.ClientName,
                group.Total,
                group.Open,
                wonByClient.GetValueOrDefault(group.ClientId))).ToList();

            var usersQuery = _db.Users.AsQueryable();
            var clientsQuery = _db.Clients.AsQueryable();
            if (!User.IsInRole(UserRoles.Admin))
            {
                if (User.IsInRole(UserRoles.Manager))
                {
                    var managerId = GetCurrentUserId();
                    usersQuery = usersQuery.Where(u => u.Id == managerId || u.ManagerId == managerId);
                    var scopedClientIds = requisitions.Select(r => r.Plant!.ClientId);
                    clientsQuery = clientsQuery.Where(c => scopedClientIds.Contains(c.Id));
                }
                else
                {
                    var userId = GetCurrentUserId();
                    usersQuery = usersQuery.Where(u => u.Id == userId);
                    var scopedClientIds = requisitions.Select(r => r.Plant!.ClientId);
                    clientsQuery = clientsQuery.Where(c => scopedClientIds.Contains(c.Id));
                }
            }

            var totalUsers = await usersQuery.CountAsync();
            var activeUsers = await usersQuery.CountAsync(u => u.IsActive);
            var totalClients = await clientsQuery.CountAsync();
            var activeClients = await requisitions
                .Where(r => r.RequestStatus == nameof(RequestStatus.Active))
                .Select(r => r.Plant!.ClientId)
                .Distinct()
                .CountAsync();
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
            var topClients = clientRows.Take(5).Select(group => new TopClientDto(
                group.ClientId,
                group.ClientName,
                group.Total,
                wonByClient.GetValueOrDefault(group.ClientId))).ToList();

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
        try
        {
            var userId = GetCurrentUserId();
            var userQuery = _db.PurchaseRequisitions.Where(r => r.CreatedById == userId);
            var openCount = await userQuery.CountAsync(r =>
                r.RequestStatus == nameof(RequestStatus.Active));
            var draftCount = await userQuery.CountAsync(r =>
                r.RequestStatus == nameof(RequestStatus.Active) &&
                r.Status == nameof(WorkflowStatus.Draft));
            var awaitingReview = await userQuery.CountAsync(r =>
                r.RequestStatus == nameof(RequestStatus.Active) &&
                r.Status == nameof(WorkflowStatus.InReview));
            var awaitingClientResponse = await userQuery.CountAsync(r =>
                r.RequestStatus == nameof(RequestStatus.Active) &&
                r.Status == nameof(WorkflowStatus.SentToClient) &&
                r.ClientResponses
                    .OrderByDescending(response => response.SubmittedAt)
                    .Select(response => response.Status)
                    .FirstOrDefault() == nameof(ClientResponseStatus.Pending));
            var reviseCount = await userQuery.CountAsync(r =>
                r.RequestStatus == nameof(RequestStatus.Active) &&
                r.Status == nameof(WorkflowStatus.InProgress) &&
                r.RevisedAt != null);
            var completedOutcomes = await userQuery
                .Where(r => r.RequestStatus == nameof(RequestStatus.Completed))
                .Select(r => r.ClientResponses
                    .OrderByDescending(response => response.SubmittedAt)
                    .Select(response => response.Status)
                    .FirstOrDefault())
                .ToListAsync();
            var wonCount = completedOutcomes.Count(status => status == nameof(ClientResponseStatus.Approved));
            var lostCount = completedOutcomes.Count(status => status == nameof(ClientResponseStatus.Rejected));

            var decided = wonCount + lostCount;
            var winRate = decided == 0 ? 0 : Math.Round((double)wonCount / decided * 100, 1);

            var now = DateTime.UtcNow;
            var overdueCount = await userQuery.CountAsync(
                r => r.RequestStatus == nameof(RequestStatus.Active) && r.DueDate < now.Date);

            var actionRequiredRows = await userQuery
                .Where(r =>
                    r.RequestStatus == nameof(RequestStatus.Active) &&
                    (
                        r.Status == nameof(WorkflowStatus.Draft) ||
                        r.Status == nameof(WorkflowStatus.InProgress) ||
                        (
                            r.Status == nameof(WorkflowStatus.SentToClient) &&
                            (
                                r.ClientResponses
                                    .OrderByDescending(response => response.SubmittedAt)
                                    .Select(response => response.Status)
                                    .FirstOrDefault() == nameof(ClientResponseStatus.Approved) ||
                                r.ClientResponses
                                    .OrderByDescending(response => response.SubmittedAt)
                                    .Select(response => response.Status)
                                    .FirstOrDefault() == nameof(ClientResponseStatus.Rejected)
                            )
                        )
                    ))
                .Select(r => new
                {
                    r.Id,
                    r.Identifier,
                    r.Title,
                    ClientName = r.Plant!.Client!.Name,
                    PlantName = r.Plant.Name,
                    r.DueDate,
                    r.Status,
                    LatestResponseStatus = r.ClientResponses
                        .OrderByDescending(response => response.SubmittedAt)
                        .Select(response => response.Status)
                        .FirstOrDefault(),
                    LatestAuditAction = r.AuditLogs
                        .OrderByDescending(log => log.CreatedAt)
                        .Select(log => log.Action)
                        .FirstOrDefault()
                })
                .OrderBy(r => r.DueDate)
                .ToListAsync();
            var actionRequired = actionRequiredRows.Select(r => new UrgentRequisitionDto(
                r.Id,
                r.Identifier,
                r.Title,
                r.ClientName,
                r.PlantName,
                r.DueDate,
                r.Status,
                (int)Math.Ceiling((r.DueDate - now).TotalDays),
                r.Status switch
                {
                    nameof(WorkflowStatus.Draft) => "أكمل بيانات الطلب ثم أرسله للمراجعة",
                    nameof(WorkflowStatus.InProgress) when
                        r.LatestResponseStatus == nameof(ClientResponseStatus.ChangesRequested) =>
                            "جهّز تعديلات العميل ثم أرسل العمل المعدّل للمراجعة",
                    nameof(WorkflowStatus.InProgress) when
                        r.LatestAuditAction == "ReviewChangesRequired" =>
                            "نفّذ ملاحظات المدير ثم أرسل العمل المعدّل للمراجعة",
                    nameof(WorkflowStatus.InProgress) =>
                        "جهّز المستندات وأرسلها إلى العميل",
                    nameof(WorkflowStatus.SentToClient) =>
                        "استكمل الإغلاق وأكمل الطلب",
                    _ => null
                })).ToList();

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
            var totalPlants = await _db.Plants.CountAsync();

            var activeClients = await _db.PurchaseRequisitions
                .Where(r => r.RequestStatus == nameof(RequestStatus.Active))
                .Select(r => r.Plant!.ClientId)
                .Distinct()
                .CountAsync();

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

            var topClientRows = await _db.PurchaseRequisitions
                .GroupBy(r => new { r.Plant!.ClientId, r.Plant.Client!.Name })
                .Select(group => new
                {
                    group.Key.ClientId,
                    ClientName = group.Key.Name,
                    Total = group.Count()
                })
                .OrderByDescending(group => group.Total)
                .Take(5)
                .ToListAsync();
            var topClientIds = topClientRows.Select(group => group.ClientId).ToList();
            var topClientWins = await _db.PurchaseRequisitions
                .Where(r =>
                    topClientIds.Contains(r.Plant!.ClientId) &&
                    r.RequestStatus == nameof(RequestStatus.Completed))
                .Select(r => new
                {
                    r.Plant!.ClientId,
                    Outcome = r.ClientResponses
                        .OrderByDescending(response => response.SubmittedAt)
                        .Select(response => response.Status)
                        .FirstOrDefault()
                })
                .Where(r => r.Outcome == nameof(ClientResponseStatus.Approved))
                .GroupBy(r => r.ClientId)
                .Select(group => new { ClientId = group.Key, Won = group.Count() })
                .ToDictionaryAsync(group => group.ClientId, group => group.Won);
            var topClients = topClientRows.Select(group => new TopClientDto(
                group.ClientId,
                group.ClientName,
                group.Total,
                topClientWins.GetValueOrDefault(group.ClientId))).ToList();

            return Ok(new AdminDashboardStatsDto(
                totalUsers,
                activeUsers,
                inactiveUsers,
                adminCount,
                managerCount,
                userCount,
                totalClients,
                activeClients,
                totalPlants,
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
    [Authorize(Roles = "Manager,Admin")]
    public async Task<ActionResult<ManagerDashboardStatsDto>> GetManagerStats()
    {
        try
        {
            var userId = GetCurrentUserId();
            var isAdmin = User.IsInRole(UserRoles.Admin);

            var teamUsers = await _db.Users
                .Where(u => u.IsActive
                    && u.Role == UserRoles.User
                    && (isAdmin || u.ManagerId == userId))
                .ToListAsync();
            var teamUserIds = teamUsers.Select(u => u.Id).ToList();

            IQueryable<PurchaseRequisition> requisitionsQuery = _db.PurchaseRequisitions;
            if (!isAdmin)
            {
                requisitionsQuery = requisitionsQuery
                    .Where(r => r.CreatedById.HasValue && teamUserIds.Contains(r.CreatedById.Value));
            }

            var teamRows = await requisitionsQuery
                .Select(r => new
                {
                    r.CreatedById,
                    r.RequestStatus,
                    r.Status,
                    r.RevisedAt,
                    LatestResponse = r.ClientResponses
                        .OrderByDescending(response => response.SubmittedAt)
                        .Select(response => response.Status)
                        .FirstOrDefault()
                })
                .ToListAsync();
            var teamVolume = teamRows.Count;
            var pendingReview = teamRows.Count(r =>
                r.RequestStatus == nameof(RequestStatus.Active) &&
                r.Status == nameof(WorkflowStatus.InReview));
            var wonCount = teamRows.Count(r =>
                r.RequestStatus == nameof(RequestStatus.Completed) &&
                r.LatestResponse == nameof(ClientResponseStatus.Approved));
            var lostCount = teamRows.Count(r =>
                r.RequestStatus == nameof(RequestStatus.Completed) &&
                r.LatestResponse == nameof(ClientResponseStatus.Rejected));
            var decided = wonCount + lostCount;
            var winRate = decided == 0 ? 0 : Math.Round((double)wonCount / decided * 100, 1);

            var now = DateTime.UtcNow;

            var pendingReviewRows = await requisitionsQuery
                .Where(r =>
                    r.RequestStatus == nameof(RequestStatus.Active) &&
                    r.Status == nameof(WorkflowStatus.InReview))
                .OrderBy(r => r.DueDate)
                .Select(r => new
                {
                    r.Id,
                    r.Identifier,
                    r.Title,
                    ClientName = r.Plant!.Client!.Name,
                    PlantName = r.Plant.Name,
                    r.DueDate,
                    r.Status
                })
                .ToListAsync();
            var pendingReviews = pendingReviewRows.Select(r => new UrgentRequisitionDto(
                r.Id,
                r.Identifier,
                r.Title,
                r.ClientName,
                r.PlantName,
                r.DueDate,
                r.Status,
                (int)Math.Ceiling((r.DueDate - now).TotalDays))).ToList();

            var teamPerformance = teamUsers.Select(user =>
            {
                var userRows = teamRows.Where(row => row.CreatedById == user.Id).ToList();
                var userOpen = userRows.Count(row =>
                    row.RequestStatus == nameof(RequestStatus.Active));
                var userRevise = userRows.Count(row =>
                    row.RequestStatus == nameof(RequestStatus.Active) &&
                    row.Status == nameof(WorkflowStatus.InProgress) &&
                    row.RevisedAt != null);
                var userSubmitted = userRows.Count(row =>
                    row.RequestStatus == nameof(RequestStatus.Active) &&
                    row.Status == nameof(WorkflowStatus.SentToClient));
                var userWon = userRows.Count(row =>
                    row.RequestStatus == nameof(RequestStatus.Completed) &&
                    row.LatestResponse == nameof(ClientResponseStatus.Approved));
                var userLost = userRows.Count(row =>
                    row.RequestStatus == nameof(RequestStatus.Completed) &&
                    row.LatestResponse == nameof(ClientResponseStatus.Rejected));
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
                pendingReviews
            ));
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
        try
        {
            IQueryable<PurchaseRequisition> query = _db.PurchaseRequisitions;
            if (User.IsInRole(UserRoles.Manager) && !User.IsInRole(UserRoles.Admin))
            {
                var managerId = GetCurrentUserId();
                query = query.Where(r => r.CreatedBy != null && r.CreatedBy.ManagerId == managerId);
            }

            var reviewCount = await query
                .Where(r =>
                    r.RequestStatus == nameof(RequestStatus.Active) &&
                    r.Status == nameof(WorkflowStatus.InReview))
                .CountAsync();

            var archiveCount = await query
                .Where(r => r.Status == nameof(WorkflowStatus.Archived))
                .CountAsync();

            return Ok(new WorkflowCountsDto(reviewCount, archiveCount));
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error fetching workflow counts");
            return StatusCode(500, new { message = "حدث خطأ أثناء جلب إحصائيات تدفق العمل" });
        }
    }

    private int GetCurrentUserId()
    {
        var idClaim = User.FindFirstValue(System.Security.Claims.ClaimTypes.NameIdentifier);
        return int.TryParse(idClaim, out var id) ? id : 0;
    }
}