using System.Security.Cryptography;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Prime.Api.Models;
using Prime.Api.Services;

namespace Prime.Api.Data;

public static class DbSeeder
{
    public const string AdminPasswordEnvVar = "PRIME_ADMIN_PASSWORD";
    public const string AdminResetEnvVar = "PRIME_RESET_ADMIN";

    public static void Seed(PrimeDbContext db)
    {
        // For test databases (in-memory SQLite), use EnsureCreated
        // For production databases with migrations, use Migrate
        var isSqlite = db.Database.ProviderName?.Contains("Sqlite", StringComparison.OrdinalIgnoreCase) == true;

        if (isSqlite && !db.Database.CanConnect())
        {
            db.Database.EnsureCreated();
        }
        else if (!isSqlite && db.Database.GetPendingMigrations().Any())
        {
            db.Database.Migrate();
        }
        else
        {
            db.Database.EnsureCreated();
        }
        
        SeedAdminUser(db);
        SeedPermissions(db);
    }

    private static void SeedAdminUser(PrimeDbContext db)
    {
        var overridePassword = Environment.GetEnvironmentVariable(AdminPasswordEnvVar);
        var resetRequested = Environment.GetEnvironmentVariable(AdminResetEnvVar) == "1";
        var admin = db.Users.SingleOrDefault(u => u.Username == "admin");
        var hasher = new PasswordHasher<AppUser>();

        if (admin is not null)
        {
            if (!string.IsNullOrEmpty(overridePassword) && resetRequested)
            {
                admin.PasswordHash = hasher.HashPassword(admin, overridePassword);
                db.SaveChanges();
                Console.WriteLine("=============================================");
                Console.WriteLine("تمت إعادة تعيين كلمة مرور المسؤول (PRIME_ADMIN_PASSWORD):");
                Console.WriteLine($"  اسم المستخدم: {admin.Username}");
                Console.WriteLine($"  كلمة المرور : {overridePassword}");
                Console.WriteLine("=============================================");
            }
            else if (!string.IsNullOrEmpty(overridePassword))
            {
                Console.WriteLine("[تحذير] PRIME_ADMIN_PASSWORD مضبوطة لكن PRIME_RESET_ADMIN=1 غير مضبوط —");
                Console.WriteLine("         تم تجاهل إعادة التعيين حتى لا تُستبدل كلمة مرور المسؤول الحالية.");
            }
            return;
        }

        var password = !string.IsNullOrEmpty(overridePassword)
            ? overridePassword
            : GeneratePassword(14);
        var user = new AppUser
        {
            Username = "admin",
            DisplayName = "مدير النظام",
            Role = UserRoles.Admin,
            PasswordHash = new PasswordHasher<AppUser>().HashPassword(new AppUser(), password),
        };

        db.Users.Add(user);
        db.SaveChanges();

        Console.WriteLine("=============================================");
        Console.WriteLine("تم إنشاء حساب المسؤول الأول:");
        Console.WriteLine($"  اسم المستخدم: {user.Username}");
        Console.WriteLine($"  كلمة المرور : {password}");
        Console.WriteLine("يرجى تغيير كلمة المرور بعد أول تسجيل دخول.");
        Console.WriteLine("=============================================");
    }

    private static void SeedPermissions(PrimeDbContext db)
    {
        var permissions = new List<Permission>
        {
            // Requisition permissions
            new() { Key = "req:create", Description = "Create new requisition draft", Category = "requisition" },
            new() { Key = "req:edit", Description = "Edit requisition details", Category = "requisition" },
            new() { Key = "req:delete", Description = "Delete an active draft requisition", Category = "requisition" },
            new() { Key = "req:submit_review", Description = "Submit an active draft for initial manager review", Category = "requisition" },
            new() { Key = "req:review_action", Description = "Approve, request changes, or reject a manager review", Category = "requisition" },
            new() { Key = "req:request_submit", Description = "Submit work, client responses, and completion actions", Category = "requisition" },
            
            // Admin
            new() { Key = "admin:manage_system", Description = "Manage users and permission matrix", Category = "admin" },
        };

        var obsoletePermissions = db.Permissions
            .Where(permission =>
                permission.Key == "req:approve_internal" ||
                permission.Key == "req:request_revision" ||
                permission.Key == "req:mark_outcome")
            .ToList();
        if (obsoletePermissions.Count > 0)
        {
            foreach (var obsoletePermission in obsoletePermissions)
            {
                db.UserPermissions.RemoveRange(db.UserPermissions.Where(permission =>
                    permission.PermissionId == obsoletePermission.Id));
                db.RolePermissions.RemoveRange(db.RolePermissions.Where(permission =>
                    permission.PermissionId == obsoletePermission.Id));
                db.Permissions.Remove(obsoletePermission);
            }
            db.SaveChanges();
        }

        foreach (var perm in permissions)
        {
            var existing = db.Permissions.FirstOrDefault(p => p.Key == perm.Key);
            if (existing is null)
            {
                db.Permissions.Add(perm);
            }
            else if (existing.Description != perm.Description)
            {
                existing.Description = perm.Description;
            }
        }
        db.SaveChanges();

        // Admin supervises the system only and must never retain requisition permissions.
        var adminReqRolePermissions = db.RolePermissions
            .Include(rp => rp.Permission)
            .Where(rp => rp.Role == UserRoles.Admin)
            .ToList()
            .Where(rp => rp.Permission is not null &&
                         rp.Permission.Key.StartsWith("req:", StringComparison.Ordinal))
            .ToList();
        if (adminReqRolePermissions.Count > 0)
        {
            db.RolePermissions.RemoveRange(adminReqRolePermissions);
        }

        var adminUserIds = db.Users
            .Where(u => u.Role == UserRoles.Admin)
            .Select(u => u.Id)
            .ToList();
        var adminReqOverrides = db.UserPermissions
            .Include(up => up.Permission)
            .Where(up => adminUserIds.Contains(up.UserId))
            .ToList()
            .Where(up => up.Permission is not null &&
                         up.Permission.Key.StartsWith("req:", StringComparison.Ordinal))
            .ToList();
        if (adminReqOverrides.Count > 0)
        {
            db.UserPermissions.RemoveRange(adminReqOverrides);
        }
        db.SaveChanges();

        // Seed default role permissions
        var defaults = new Dictionary<string, string[]>
        {
            ["Admin"] = new[] { "admin:manage_system" },
            ["Manager"] = new[] { "req:create", "req:edit", "req:delete", "req:review_action", "req:submit_review", "req:request_submit" },
            ["User"] = new[] { "req:create", "req:edit", "req:delete", "req:submit_review", "req:request_submit" }
        };

        foreach (var (role, perms) in defaults)
        {
            foreach (var permKey in perms)
            {
                var perm = db.Permissions.First(p => p.Key == permKey);
                var existing = db.RolePermissions
                    .FirstOrDefault(rp => rp.Role == role && rp.PermissionId == perm.Id);
                if (existing is null)
                {
                    db.RolePermissions.Add(new RolePermission { Role = role, PermissionId = perm.Id, IsGranted = true });
                }
                else if (!existing.IsGranted &&
                    ((role == UserRoles.User && permKey == "req:delete") ||
                     (role == UserRoles.Manager &&
                      (permKey == "req:submit_review" || permKey == "req:request_submit"))))
                {
                    existing.IsGranted = true;
                }
            }
        }
        db.SaveChanges();
    }

    private const string Alphabet =
        "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$%&*";

    private static string GeneratePassword(int length)
    {
        var bytes = RandomNumberGenerator.GetBytes(length);
        var chars = new char[length];
        for (var i = 0; i < length; i++)
        {
            chars[i] = Alphabet[bytes[i] % Alphabet.Length];
        }
        return new string(chars);
    }
}