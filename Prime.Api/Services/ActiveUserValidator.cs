using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Prime.Api.Data;

namespace Prime.Api.Services;

public class ActiveUserValidator
{
    private readonly PrimeDbContext _db;

    public ActiveUserValidator(PrimeDbContext db)
    {
        _db = db;
    }

    public async Task<bool> IsActiveAsync(ClaimsPrincipal? principal, CancellationToken ct = default)
    {
        var idClaim = principal?.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!int.TryParse(idClaim, out var userId)) return false;

        return await _db.Users
            .AsNoTracking()
            .AnyAsync(user => user.Id == userId && user.IsActive, ct);
    }
}
