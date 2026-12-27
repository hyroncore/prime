using Microsoft.AspNetCore.Identity;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Prime.Api.Data;
using Prime.Api.Models;
using Prime.Api.Services;

namespace Prime.Api.Tests;

public class DbSeederTests : IDisposable
{
    private readonly SqliteConnection _connection;
    private readonly PrimeDbContext _db;
    private readonly PasswordHasher<AppUser> _hasher = new();

    public DbSeederTests()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        _connection.Open();
        var options = new DbContextOptionsBuilder<PrimeDbContext>()
            .UseSqlite(_connection)
            .Options;
        _db = new PrimeDbContext(options);
        _db.Database.EnsureCreated();
    }

    public void Dispose()
    {
        _db.Dispose();
        _connection.Dispose();
    }

    [Fact]
    public void Seed_CreatesAdminOnce()
    {
        DbSeeder.Seed(_db);
        DbSeeder.Seed(_db);

        var admins = _db.Users.Where(u => u.Role == UserRoles.Admin).ToList();
        Assert.Single(admins);
        Assert.Equal("admin", admins[0].Username);
        Assert.NotNull(admins[0].PasswordHash);
    }

    [Fact]
    public void Seed_AdminPassword_Verifies()
    {
        DbSeeder.Seed(_db);

        var admin = _db.Users.Single(u => u.Username == "admin");
        var result = _hasher.VerifyHashedPassword(admin, admin.PasswordHash, "wrong");
        Assert.Equal(PasswordVerificationResult.Failed, result);
    }

    [Fact]
    public void Seed_WithEnvVarOnly_DoesNotOverwriteExistingAdminPassword()
    {
        DbSeeder.Seed(_db);
        var before = _db.Users.Single(u => u.Username == "admin").PasswordHash;

        Environment.SetEnvironmentVariable(DbSeeder.AdminPasswordEnvVar, "LingeringPass123");
        try
        {
            DbSeeder.Seed(_db);

            var admin = _db.Users.Single(u => u.Username == "admin");
            Assert.Equal(before, admin.PasswordHash);
            var result = _hasher.VerifyHashedPassword(admin, admin.PasswordHash, "LingeringPass123");
            Assert.Equal(PasswordVerificationResult.Failed, result);
        }
        finally
        {
            Environment.SetEnvironmentVariable(DbSeeder.AdminPasswordEnvVar, null);
        }
    }

    [Fact]
    public void Seed_WithEnvVarAndResetFlag_ResetsExistingAdminPassword()
    {
        Environment.SetEnvironmentVariable(DbSeeder.AdminPasswordEnvVar, "RecoveryPass123");
        Environment.SetEnvironmentVariable(DbSeeder.AdminResetEnvVar, "1");
        try
        {
            DbSeeder.Seed(_db);
            DbSeeder.Seed(_db);

            var admin = _db.Users.Single(u => u.Username == "admin");
            var result = _hasher.VerifyHashedPassword(admin, admin.PasswordHash, "RecoveryPass123");
            Assert.NotEqual(PasswordVerificationResult.Failed, result);
        }
        finally
        {
            Environment.SetEnvironmentVariable(DbSeeder.AdminPasswordEnvVar, null);
            Environment.SetEnvironmentVariable(DbSeeder.AdminResetEnvVar, null);
        }
    }

    [Fact]
    public void Seed_ManagerDefaultsIncludeRequisitionWritePermissions()
    {
        DbSeeder.Seed(_db);

        var managerPermissions = _db.RolePermissions
            .Where(rp => rp.Role == UserRoles.Manager && rp.IsGranted)
            .Select(rp => rp.Permission!.Key)
            .ToList();

        Assert.Contains("req:create", managerPermissions);
        Assert.Contains("req:edit", managerPermissions);
        Assert.Contains("req:delete", managerPermissions);
        Assert.Contains("req:review_action", managerPermissions);
    }

    [Fact]
    public async Task Seed_ExistingDatabaseAddsManagerGrantsWithoutOverwritingUserOverrides()
    {
        DbSeeder.Seed(_db);
        var manager = new AppUser
        {
            Username = "manager",
            DisplayName = "Manager",
            Role = UserRoles.Manager,
            PasswordHash = "dummy",
            IsActive = true,
        };
        var deniedManager = new AppUser
        {
            Username = "denied-manager",
            DisplayName = "Denied Manager",
            Role = UserRoles.Manager,
            PasswordHash = "dummy",
            IsActive = true,
        };
        _db.Users.AddRange(manager, deniedManager);
        _db.SaveChanges();

        var managerWriteKeys = new[] { "req:create", "req:edit", "req:delete" };
        var oldManagerGrants = _db.RolePermissions
            .Where(rp => rp.Role == UserRoles.Manager &&
                (rp.Permission!.Key == "req:create" ||
                 rp.Permission.Key == "req:edit" ||
                 rp.Permission.Key == "req:delete"))
            .ToList();
        _db.RolePermissions.RemoveRange(oldManagerGrants);

        var createPermission = _db.Permissions.Single(p => p.Key == "req:create");
        _db.UserPermissions.Add(new UserPermission
        {
            UserId = deniedManager.Id,
            PermissionId = createPermission.Id,
            IsGranted = false,
        });
        _db.SaveChanges();

        DbSeeder.Seed(_db);

        var restoredGrants = _db.RolePermissions
            .Where(rp => rp.Role == UserRoles.Manager && rp.IsGranted)
            .Select(rp => rp.Permission!.Key)
            .ToList();
        Assert.All(managerWriteKeys, key => Assert.Contains(key, restoredGrants));

        var overrideRow = _db.UserPermissions.Single(up =>
            up.UserId == deniedManager.Id && up.PermissionId == createPermission.Id);
        Assert.False(overrideRow.IsGranted);

        var permissionService = new PermissionService(_db);
        var managerPermissions = await permissionService.GetEffectivePermissionsAsync(manager.Id);
        Assert.Contains("req:create", managerPermissions);
        Assert.Contains("req:edit", managerPermissions);
        Assert.Contains("req:delete", managerPermissions);

        var deniedPermissions = await permissionService.GetEffectivePermissionsAsync(deniedManager.Id);
        Assert.DoesNotContain("req:create", deniedPermissions);
        Assert.Contains("req:edit", deniedPermissions);
        Assert.Contains("req:delete", deniedPermissions);
    }

    [Fact]
    public void Seed_RemovesObsoleteWorkflowPermissionsAndAssignments()
    {
        DbSeeder.Seed(_db);
        var admin = _db.Users.Single(u => u.Username == "admin");
        var obsoletePermission = new Permission
        {
            Key = "req:approve_internal",
            Description = "Obsolete workflow permission",
            Category = "requisition",
        };
        _db.Permissions.Add(obsoletePermission);
        _db.SaveChanges();
        _db.RolePermissions.Add(new RolePermission
        {
            Role = UserRoles.Admin,
            PermissionId = obsoletePermission.Id,
            IsGranted = true,
        });
        _db.UserPermissions.Add(new UserPermission
        {
            UserId = admin.Id,
            PermissionId = obsoletePermission.Id,
            IsGranted = true,
        });
        _db.SaveChanges();

        DbSeeder.Seed(_db);

        Assert.False(_db.Permissions.Any(permission => permission.Key == obsoletePermission.Key));
        Assert.False(_db.RolePermissions.Any(permission => permission.PermissionId == obsoletePermission.Id));
        Assert.False(_db.UserPermissions.Any(permission => permission.PermissionId == obsoletePermission.Id));
    }
}