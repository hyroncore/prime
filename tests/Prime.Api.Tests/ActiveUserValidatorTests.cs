using System.Security.Claims;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Prime.Api.Data;
using Prime.Api.Models;
using Prime.Api.Services;

namespace Prime.Api.Tests;

public sealed class ActiveUserValidatorTests : IDisposable
{
    private readonly SqliteConnection _connection;
    private readonly PrimeDbContext _db;
    private readonly ActiveUserValidator _validator;

    public ActiveUserValidatorTests()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        _connection.Open();
        _db = new PrimeDbContext(new DbContextOptionsBuilder<PrimeDbContext>()
            .UseSqlite(_connection)
            .Options);
        _db.Database.EnsureCreated();
        _db.Users.AddRange(
            new AppUser
            {
                Id = 1,
                Username = "active",
                DisplayName = "Active User",
                Role = UserRoles.User,
                PasswordHash = "dummy",
                IsActive = true,
            },
            new AppUser
            {
                Id = 2,
                Username = "inactive",
                DisplayName = "Inactive User",
                Role = UserRoles.User,
                PasswordHash = "dummy",
                IsActive = false,
            });
        _db.SaveChanges();
        _validator = new ActiveUserValidator(_db);
    }

    [Fact]
    public async Task ActiveUserToken_IsAccepted()
    {
        Assert.True(await _validator.IsActiveAsync(PrincipalFor(1)));
    }

    [Fact]
    public async Task DeactivatedUserToken_IsRejected()
    {
        Assert.False(await _validator.IsActiveAsync(PrincipalFor(2)));
    }

    [Fact]
    public async Task MissingUserOrInvalidClaim_IsRejected()
    {
        Assert.False(await _validator.IsActiveAsync(PrincipalFor(999)));
        Assert.False(await _validator.IsActiveAsync(new ClaimsPrincipal(new ClaimsIdentity())));

        var missingId = new ClaimsPrincipal(new ClaimsIdentity(new[]
        {
            new Claim(ClaimTypes.NameIdentifier, "not-a-number"),
        }, "tests"));
        Assert.False(await _validator.IsActiveAsync(missingId));
    }

    private static ClaimsPrincipal PrincipalFor(int userId) => new(new ClaimsIdentity(new[]
    {
        new Claim(ClaimTypes.NameIdentifier, userId.ToString()),
    }, "tests"));

    public void Dispose()
    {
        _db.Dispose();
        _connection.Dispose();
    }
}
