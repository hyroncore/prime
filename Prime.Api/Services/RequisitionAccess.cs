using System.Security.Claims;
using Prime.Api.Models;

namespace Prime.Api.Services;

public static class RequisitionAccess
{
    public static IQueryable<PurchaseRequisition> ApplyScope(
        IQueryable<PurchaseRequisition> query,
        ClaimsPrincipal user)
    {
        if (user.IsInRole(UserRoles.Admin))
        {
            return query.Where(_ => false);
        }

        if (user.IsInRole(UserRoles.Manager))
        {
            var managerId = GetCurrentUserId(user);
            return query.Where(r =>
                r.CreatedById == managerId ||
                (r.CreatedBy != null && r.CreatedBy.ManagerId == managerId));
        }

        if (user.IsInRole(UserRoles.User))
        {
            var employeeId = GetCurrentUserId(user);
            return query.Where(r => r.CreatedById == employeeId);
        }

        return query.Where(_ => false);
    }

    public static bool CanAccess(PurchaseRequisition requisition, ClaimsPrincipal user)
    {
        if (user.IsInRole(UserRoles.Admin)) return false;

        if (user.IsInRole(UserRoles.Manager))
        {
            var managerId = GetCurrentUserId(user);
            return requisition.CreatedById == managerId ||
                requisition.CreatedBy?.ManagerId == managerId;
        }

        if (user.IsInRole(UserRoles.User))
        {
            return requisition.CreatedById == GetCurrentUserId(user);
        }

        return false;
    }

    public static int GetCurrentUserId(ClaimsPrincipal user)
    {
        var idClaim = user.FindFirstValue(ClaimTypes.NameIdentifier);
        return int.TryParse(idClaim, out var id) ? id : 0;
    }
}
