using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Prime.Api.Authorization;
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
        Assert.Contains("req:submit_review", managerPermissions);
        Assert.Contains("req:request_submit", managerPermissions);
    }

    [Fact]
    public async Task Seed_ExistingDatabaseAddsManagerSubmitPermissions()
    {
        DbSeeder.Seed(_db);
        var submitReview = _db.Permissions.Single(p => p.Key == "req:submit_review");
        var requestSubmit = _db.Permissions.Single(p => p.Key == "req:request_submit");
        _db.RolePermissions.RemoveRange(_db.RolePermissions.Where(rp =>
            rp.Role == UserRoles.Manager &&
            (rp.PermissionId == submitReview.Id || rp.PermissionId == requestSubmit.Id)));
        _db.RolePermissions.Add(new RolePermission
        {
            Role = UserRoles.Manager,
            PermissionId = submitReview.Id,
            IsGranted = false,
        });
        _db.SaveChanges();

        DbSeeder.Seed(_db);

        var managerPermissions = _db.RolePermissions
            .Where(rp => rp.Role == UserRoles.Manager && rp.IsGranted)
            .Select(rp => rp.Permission!.Key)
            .ToList();
        Assert.Contains("req:submit_review", managerPermissions);
        Assert.Contains("req:request_submit", managerPermissions);
        Assert.True(_db.RolePermissions.Single(rp =>
            rp.Role == UserRoles.Manager &&
            rp.PermissionId == submitReview.Id).IsGranted);
    }

    [Fact]
    public void Seed_AdminHasNoRequisitionPermissions()
    {
        DbSeeder.Seed(_db);

        var adminPermissions = _db.RolePermissions
            .Where(rp => rp.Role == UserRoles.Admin && rp.IsGranted)
            .Select(rp => rp.Permission!.Key)
            .ToList();

        Assert.Contains("admin:manage_system", adminPermissions);
        Assert.DoesNotContain(adminPermissions, key => key.StartsWith("req:", StringComparison.Ordinal));
    }

    [Fact]
    public void Seed_UserDefaultsIncludeDeletePermission()
    {
        DbSeeder.Seed(_db);

        var userPermissions = _db.RolePermissions
            .Where(rp => rp.Role == UserRoles.User && rp.IsGranted)
            .Select(rp => rp.Permission!.Key)
            .ToList();

        Assert.Contains("req:create", userPermissions);
        Assert.Contains("req:edit", userPermissions);
        Assert.Contains("req:delete", userPermissions);
        Assert.Contains("req:submit_review", userPermissions);
        Assert.Contains("req:request_submit", userPermissions);
    }

    [Fact]
    public async Task Seed_ExistingDatabaseRemovesAdminRequisitionGrantsAndAddsUserDelete()
    {
        DbSeeder.Seed(_db);
        var admin = _db.Users.Single(u => u.Username == "admin");
        var userDelete = _db.Permissions.Single(p => p.Key == "req:delete");
        var adminEdit = _db.Permissions.Single(p => p.Key == "req:edit");

        // Simulate a legacy database that granted requisition permissions to Admin
        // and had not yet granted req:delete to User.
        _db.RolePermissions.RemoveRange(_db.RolePermissions.Where(rp =>
            rp.Role == UserRoles.User && rp.PermissionId == userDelete.Id));
        _db.RolePermissions.AddRange(
            new RolePermission { Role = UserRoles.Admin, PermissionId = userDelete.Id, IsGranted = true },
            new RolePermission { Role = UserRoles.Admin, PermissionId = adminEdit.Id, IsGranted = true });
        _db.UserPermissions.Add(new UserPermission
        {
            UserId = admin.Id,
            PermissionId = adminEdit.Id,
            IsGranted = true,
        });
        _db.SaveChanges();

        DbSeeder.Seed(_db);

        var adminRolePermissions = _db.RolePermissions
            .Include(rp => rp.Permission)
            .Where(rp => rp.Role == UserRoles.Admin && rp.IsGranted)
            .ToList();
        Assert.DoesNotContain(adminRolePermissions, rp =>
            rp.Permission!.Key.StartsWith("req:", StringComparison.Ordinal));
        var adminOverrides = _db.UserPermissions
            .Include(up => up.Permission)
            .Where(up => up.UserId == admin.Id)
            .ToList();
        Assert.DoesNotContain(adminOverrides, up =>
            up.Permission!.Key.StartsWith("req:", StringComparison.Ordinal));
        Assert.True(_db.RolePermissions.Any(rp =>
            rp.Role == UserRoles.User &&
            rp.PermissionId == userDelete.Id &&
            rp.IsGranted));

        // Even if an override is added afterwards, the central service denies Admin req:*.
        _db.UserPermissions.Add(new UserPermission
        {
            UserId = admin.Id,
            PermissionId = adminEdit.Id,
            IsGranted = true,
        });
        await _db.SaveChangesAsync();

        var permissionService = new PermissionService(_db);
        var effective = await permissionService.GetEffectivePermissionsAsync(admin.Id);
        Assert.Contains("admin:manage_system", effective);
        Assert.DoesNotContain(effective, key => key.StartsWith("req:", StringComparison.Ordinal));
    }

    [Fact]
    public async Task PermissionHandler_DeniesAdminRequisitionPermissionEvenWithOverride()
    {
        DbSeeder.Seed(_db);
        var admin = _db.Users.Single(u => u.Username == "admin");
        var editPermission = _db.Permissions.Single(p => p.Key == "req:edit");
        _db.UserPermissions.Add(new UserPermission
        {
            UserId = admin.Id,
            PermissionId = editPermission.Id,
            IsGranted = true,
        });
        await _db.SaveChangesAsync();

        var httpContext = new DefaultHttpContext
        {
            User = new ClaimsPrincipal(new ClaimsIdentity(new[]
            {
                new Claim(ClaimTypes.NameIdentifier, admin.Id.ToString()),
                new Claim(ClaimTypes.Role, UserRoles.Admin),
            }, "tests")),
        };
        var accessor = new HttpContextAccessor { HttpContext = httpContext };
        var handler = new PermissionHandler(_db, accessor);
        var requirement = new PermissionRequirement("req:edit");
        var context = new AuthorizationHandlerContext(
            new[] { requirement },
            httpContext.User,
            resource: null);

        await ((IAuthorizationHandler)handler).HandleAsync(context);

        Assert.False(context.HasSucceeded);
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

        var managerWriteKeys = new[]
        {
            "req:create", "req:edit", "req:delete", "req:submit_review", "req:request_submit"
        };
        var oldManagerGrants = _db.RolePermissions
            .Where(rp => rp.Role == UserRoles.Manager &&
                (rp.Permission!.Key == "req:create" ||
                 rp.Permission.Key == "req:edit" ||
                 rp.Permission.Key == "req:delete" ||
                 rp.Permission.Key == "req:submit_review" ||
                 rp.Permission.Key == "req:request_submit"))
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
        Assert.Contains("req:submit_review", managerPermissions);
        Assert.Contains("req:request_submit", managerPermissions);

        var deniedPermissions = await permissionService.GetEffectivePermissionsAsync(deniedManager.Id);
        Assert.DoesNotContain("req:create", deniedPermissions);
        Assert.Contains("req:edit", deniedPermissions);
        Assert.Contains("req:delete", deniedPermissions);
        Assert.Contains("req:submit_review", deniedPermissions);
        Assert.Contains("req:request_submit", deniedPermissions);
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