using System.Diagnostics;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Npgsql;
using Prime.Api.Data;
using Prime.Api.DTOs;
using Prime.Api.Models;
using Prime.Api.Services;

namespace Prime.Api.Controllers;

[ApiController]
[Route("api/admin")]
[Authorize(Roles = "Admin")]
public class AdminController : ControllerBase
{
    private readonly PrimeDbContext _db;
    private readonly DatabaseBackupService _backupService;
    private readonly ILogger<AdminController> _logger;
    private readonly IConfiguration _configuration;
    private static readonly DateTime _serverStartedAt = DateTime.UtcNow;

    public AdminController(
        PrimeDbContext db, 
        DatabaseBackupService backupService, 
        ILogger<AdminController> logger,
        IConfiguration configuration)
    {
        _db = db;
        _backupService = backupService;
        _logger = logger;
        _configuration = configuration;
    }

    /// <summary>
    /// Detailed system health check for Neon PostgreSQL
    /// </summary>
    [HttpGet("system/health")]
    public async Task<ActionResult<SystemHealthDto>> GetSystemHealth()
    {
        var stopwatch = Stopwatch.StartNew();
        
        // Database ping
        var dbHealthy = false;
        var latencyMs = 0L;
        string? dbError = null;
        
        try
        {
            await _db.Database.ExecuteSqlRawAsync("SELECT 1");
            stopwatch.Stop();
            latencyMs = stopwatch.ElapsedMilliseconds;
            dbHealthy = true;
        }
        catch (Exception ex)
        {
            stopwatch.Stop();
            latencyMs = stopwatch.ElapsedMilliseconds;
            dbError = "تعذر الاتصال بقاعدة البيانات";
            _logger.LogError(ex, "Database health check failed");
        }

        // Table record counts
        var tableCounts = await _db.Database.SqlQueryRaw<TableCountsDto>(
            """
            SELECT
                CAST((SELECT COUNT(*) FROM "Users") AS INTEGER) AS "Users",
                CAST((SELECT COUNT(*) FROM "Users" WHERE "IsActive" = TRUE) AS INTEGER) AS "ActiveUsers",
                CAST((SELECT COUNT(*) FROM "Clients") AS INTEGER) AS "Clients",
                CAST((SELECT COUNT(*) FROM "PurchaseRequisitions") AS INTEGER) AS "Requisitions",
                CAST((SELECT COUNT(*) FROM "RequisitionAuditLogs") AS INTEGER) AS "AuditLogs",
                CAST((SELECT COUNT(*) FROM "RequisitionAttachments") AS INTEGER) AS "Attachments",
                CAST((SELECT COUNT(*) FROM "ClientResponseRounds") AS INTEGER) AS "ClientResponseRounds",
                CAST((SELECT COUNT(*) FROM "Notifications") AS INTEGER) AS "Notifications",
                CAST((SELECT COUNT(*) FROM "Permissions") AS INTEGER) AS "Permissions",
                CAST((SELECT COUNT(*) FROM "RequisitionSequences") AS INTEGER) AS "RequisitionSequences",
                CAST((SELECT COUNT(*) FROM "RolePermissions") AS INTEGER) AS "RolePermissions",
                CAST((SELECT COUNT(*) FROM "UserPermissions") AS INTEGER) AS "UserPermissions",
                CAST((SELECT COUNT(*) FROM "DatabaseBackupRecords") AS INTEGER) AS "BackupRecords"
            """)
            .SingleAsync();

        // Admin must not see requisition-derived counts; backup export is unaffected.
        tableCounts = tableCounts with
        {
            Requisitions = 0,
            AuditLogs = 0,
            Attachments = 0,
            ClientResponseRounds = 0,
            RequisitionSequences = 0,
        };

        // Determine health status
        var status = dbHealthy
            ? (latencyMs > 200 ? "متدهور" : "سليم")
            : "غير متاح";

        // Get the most recent backup metadata.
        var lastBackup = await _db.DatabaseBackupRecords
            .OrderByDescending(b => b.CreatedAt)
            .Select(b => new { b.CreatedAt, b.Notes })
            .FirstOrDefaultAsync();

        var systemHealth = new SystemHealthDto(
            status,
            GetDatabaseProvider(),
            latencyMs,
            dbError,
            GetUptimeArabic(),
            Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT") == "Development" ? "تطوير" : "إنتاج",
            tableCounts,
            lastBackup?.CreatedAt,
            lastBackup?.Notes,
            DateTime.UtcNow,
            _serverStartedAt
        );

        return Ok(systemHealth);
    }

    /// <summary>
    /// Export database data as a JSON file and record its metadata
    /// </summary>
    [HttpPost("backup/export")]
    public async Task<IActionResult> ExportBackup()
    {
        int? userId = int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;
        _logger.LogInformation("Admin {UserId} requested database backup export", userId);

        try
        {
            var stream = await _backupService.CreateBackupAsync(HttpContext.RequestAborted);

            var createdAt = DateTime.UtcNow;
            var fileName = $"prime-backup-{createdAt:yyyy-MM-dd-HHmmss}.json";
            var backupRecord = new DatabaseBackupRecord
            {
                CreatedById = userId,
                CreatedAt = createdAt,
                Notes = "نسخة احتياطية لبيانات النظام بصيغة JSON",
                FileSize = stream.Length,
            };
            _db.DatabaseBackupRecords.Add(backupRecord);
            await _db.SaveChangesAsync();

            return File(stream, "application/json", fileName);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to export database backup");
            return StatusCode(500, new { message = "فشل في تصدير النسخة الاحتياطية" });
        }
    }

    /// <summary>
    /// Get recorded database backups
    /// </summary>
    [HttpGet("backup/history")]
    public async Task<ActionResult<BackupHistoryResponseDto>> GetBackupHistory()
    {
        var backupRecords = _db.DatabaseBackupRecords;
        var totalCount = await backupRecords.CountAsync();
        var history = await backupRecords
            .OrderByDescending(b => b.CreatedAt)
            .Take(20)
            .Select(b => new BackupHistoryDto(
                b.Id,
                b.CreatedAt,
                b.CreatedById,
                b.Notes,
                b.FileSize
            ))
            .ToListAsync();

        return Ok(new BackupHistoryResponseDto(totalCount, history));
    }

    private string GetUptimeArabic()
    {
        var uptime = TimeSpan.FromMilliseconds(Environment.TickCount64);
        var parts = new List<string>();
        if (uptime.Days > 0) parts.Add($"{uptime.Days} يوم");
        if (uptime.Hours > 0) parts.Add($"{uptime.Hours} ساعة");
        if (uptime.Minutes > 0) parts.Add($"{uptime.Minutes} دقيقة");
        return parts.Count > 0 ? string.Join("، ", parts) : "أقل من دقيقة";
    }

    private string GetDatabaseProvider()
    {
        var configuredProvider = _configuration["Database:Provider"];
        if (!string.IsNullOrWhiteSpace(configuredProvider))
        {
            return configuredProvider.Trim();
        }

        var connectionString = _configuration["DATABASE_URL"]
            ?? _configuration["POSTGRES_URL"]
            ?? _configuration["POSTGRESQL_URL"]
            ?? _configuration["PGDATABASE_URL"]
            ?? _configuration.GetConnectionString("PrimeDb");

        var host = string.IsNullOrWhiteSpace(connectionString)
            ? null
            : TryGetDatabaseHost(connectionString);

        return host is not null
            && (host.Equals("neon.tech", StringComparison.OrdinalIgnoreCase)
                || host.EndsWith(".neon.tech", StringComparison.OrdinalIgnoreCase))
            ? "Neon PostgreSQL"
            : "PostgreSQL";
    }

    private static string? TryGetDatabaseHost(string connectionString)
    {
        try
        {
            if (connectionString.Contains("Host=", StringComparison.OrdinalIgnoreCase)
                || connectionString.Contains("Server=", StringComparison.OrdinalIgnoreCase))
            {
                return new NpgsqlConnectionStringBuilder(connectionString).Host;
            }

            var url = connectionString.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase)
                ? $"postgresql://{connectionString["postgres://".Length..]}"
                : connectionString;
            if (!url.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase))
            {
                url = $"postgresql://{url}";
            }

            return Uri.TryCreate(url, UriKind.Absolute, out var uri) ? uri.Host : null;
        }
        catch
        {
            return null;
        }
    }
}