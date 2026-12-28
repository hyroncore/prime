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
[Authorize]
[Route("api")]
public class AttachmentsController : ControllerBase
{
    private const long MaxSizeBytes = 10L * 1024 * 1024;
    private const int MaxPerRequisition = 10;

    private static readonly string[] AllowedExtensions =
    {
        ".pdf", ".jpg", ".jpeg", ".png", ".gif", ".webp",
        ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx",
        ".zip", ".rar", ".7z", ".dwg", ".dxf", ".txt", ".csv",
    };

    private readonly PrimeDbContext _db;
    private readonly IWebHostEnvironment _env;

    public AttachmentsController(PrimeDbContext db, IWebHostEnvironment env)
    {
        _db = db;
        _env = env;
    }

    [HttpPost("requisitions/{id:int}/attachments")]
    [RequestSizeLimit(25L * 1024 * 1024)]
    public async Task<ActionResult<AttachmentDto>> Upload(
        int id,
        IFormFile file,
        [FromForm] int offerPartVersionId,
        [FromForm] int? clientPartResponseId = null)
    {
        if (User.IsInRole(UserRoles.Admin)) return Forbid();
        var requisition = await _db.PurchaseRequisitions
            .Include(r => r.CreatedBy)
            .FirstOrDefaultAsync(r => r.Id == id);

        if (requisition is null)
        {
            return NotFound();
        }

        if (!RequisitionAccess.CanAccess(requisition, User))
        {
            return Forbid();
        }

        var userId = GetCurrentUserId();
        var version = await _db.OfferPartVersions
            .Include(v => v.OfferPart)!
                .ThenInclude(p => p!.Versions)
            .FirstOrDefaultAsync(v =>
                v.Id == offerPartVersionId &&
                v.OfferPart != null &&
                v.OfferPart.RequisitionId == id);
        if (version is null)
        {
            return BadRequest(new { message = "المرفق يجب أن يرتبط بنسخة تابعة لهذا الطلب." });
        }

        ClientPartResponse? clientResponse = null;
        if (clientPartResponseId.HasValue)
        {
            clientResponse = await _db.ClientPartResponses
                .FirstOrDefaultAsync(response =>
                    response.Id == clientPartResponseId.Value &&
                    response.OfferPartVersionId == version.Id);
            if (clientResponse is null)
            {
                return BadRequest(new { message = "مرفق الرد لا يتبع هذه النسخة." });
            }

            if (requisition.CreatedById != userId || clientResponse.RecordedById != userId)
            {
                return Forbid();
            }
        }
        else
        {
            var canEdit = requisition.CreatedById == userId ||
                (User.IsInRole(UserRoles.Manager) && requisition.CreatedBy?.ManagerId == userId);
            if (!canEdit)
            {
                return Forbid();
            }

            if (requisition.RequestStatus != nameof(RequestStatus.Active) ||
                OfferWorkflowService.CurrentVersion(version.OfferPart)?.Id != version.Id ||
                version.WorkflowStatus != nameof(OfferVersionStatus.Draft))
            {
                return BadRequest(new { message = "يمكن إضافة المرفقات إلى النسخة المسودة الحالية فقط." });
            }
        }

        if (file is null || file.Length == 0)
        {
            return BadRequest(new { message = "لم يتم اختيار ملف." });
        }

        var extension = Path.GetExtension(file.FileName).ToLowerInvariant();
        if (!AllowedExtensions.Contains(extension))
        {
            return BadRequest(new { message = $"امتداد الملف غير مسموح به: {extension}" });
        }

        if (file.Length > MaxSizeBytes)
        {
            return BadRequest(new { message = "حجم الملف يتجاوز الحد الأقصى (10 ميغابايت)." });
        }

        var count = await _db.RequisitionAttachments
            .CountAsync(a => a.RequisitionId == id);

        if (count >= MaxPerRequisition)
        {
            return BadRequest(new { message = "لا يمكن إضافة أكثر من 10 مرفقات للطلب." });
        }

        var folder = Path.Combine(_env.ContentRootPath, "uploads", "requisitions", id.ToString());
        Directory.CreateDirectory(folder);

        var storedName = $"{Guid.NewGuid():N}{extension}";
        var path = Path.Combine(folder, storedName);

        await using (var stream = System.IO.File.Create(path))
        {
            await file.CopyToAsync(stream);
        }

        var attachment = new RequisitionAttachment
        {
            RequisitionId = id,
            OfferPartVersionId = version.Id,
            ClientPartResponseId = clientResponse?.Id,
            FileName = file.FileName,
            StoredFileName = storedName,
            ContentType = file.ContentType,
            SizeBytes = file.Length,
        };

        _db.RequisitionAttachments.Add(attachment);
        _db.RequisitionAuditLogs.Add(new RequisitionAuditLog
        {
            RequisitionId = id,
            Action = clientResponse is not null ? "ClientResponseAttachmentAdded" : "AttachmentAdded",
            Notes = $"تم رفع المرفق {file.FileName}",
            ActorUserId = userId,
            ReviewType = version.ReviewReason,
            CreatedAt = DateTime.UtcNow,
        });
        await _db.SaveChangesAsync();

        return CreatedAtAction(nameof(Download), new { id = attachment.Id }, ToDto(attachment));
    }

    [HttpGet("requisitions/{id:int}/attachments")]
    public async Task<ActionResult<List<AttachmentDto>>> List(int id)
    {
        if (User.IsInRole(UserRoles.Admin)) return Forbid();
        var requisition = await _db.PurchaseRequisitions
            .Include(r => r.CreatedBy)
            .FirstOrDefaultAsync(r => r.Id == id);
        if (requisition is null)
        {
            return NotFound();
        }

        if (!RequisitionAccess.CanAccess(requisition, User))
        {
            return Forbid();
        }

        var attachments = await _db.RequisitionAttachments
            .Where(a => a.RequisitionId == id)
            .OrderByDescending(a => a.UploadedAt)
            .ToListAsync();

        return Ok(attachments.Select(ToDto).ToList());
    }

    [HttpGet("attachments/{id:int}/download")]
    public async Task<IActionResult> Download(int id)
    {
        if (User.IsInRole(UserRoles.Admin)) return Forbid();
        var attachment = await _db.RequisitionAttachments
            .Include(a => a.Requisition)!
                .ThenInclude(r => r!.CreatedBy)
            .FirstOrDefaultAsync(a => a.Id == id);

        if (attachment is null)
        {
            return NotFound();
        }

        if (attachment.Requisition is null ||
            !RequisitionAccess.CanAccess(attachment.Requisition, User))
        {
            return Forbid();
        }

        var path = Path.Combine(
            _env.ContentRootPath,
            "uploads",
            "requisitions",
            attachment.RequisitionId.ToString(),
            attachment.StoredFileName);

        if (!System.IO.File.Exists(path))
        {
            return NotFound();
        }

        return PhysicalFile(path, attachment.ContentType, attachment.FileName);
    }

    [Authorize(Policy = "req:edit")]
    [HttpDelete("attachments/{id:int}")]
    public async Task<IActionResult> Delete(int id)
    {
        if (User.IsInRole(UserRoles.Admin)) return Forbid();
        var attachment = await _db.RequisitionAttachments
            .Include(a => a.Requisition)!
                .ThenInclude(r => r!.CreatedBy)
            .Include(a => a.OfferPartVersion)!
                .ThenInclude(v => v!.OfferPart)!
                .ThenInclude(p => p!.Versions)
            .Include(a => a.ClientPartResponse)
            .FirstOrDefaultAsync(a => a.Id == id);

        if (attachment is null)
        {
            return NotFound();
        }

        var requisition = attachment.Requisition;
        if (requisition is null)
        {
            return Forbid();
        }

        var currentUserId = GetCurrentUserId();
        var canEdit = requisition.CreatedById == currentUserId ||
            (User.IsInRole(UserRoles.Manager) && requisition.CreatedBy?.ManagerId == currentUserId);
        if (!canEdit)
        {
            return Forbid();
        }

        var version = attachment.OfferPartVersion;
        var isCurrentVersion = version is not null &&
            OfferWorkflowService.CurrentVersion(version.OfferPart)?.Id == version.Id;
        var canDelete = requisition.RequestStatus == nameof(RequestStatus.Active) &&
            isCurrentVersion &&
            (attachment.ClientPartResponseId is null
                ? version?.WorkflowStatus == nameof(OfferVersionStatus.Draft)
                : attachment.ClientPartResponse?.Status != nameof(ClientResponseStatus.Superseded));
        if (!canDelete)
        {
            return BadRequest(new { message = "لا يمكن حذف المرفق إلا من النسخة المسودة الحالية لطلب نشط." });
        }

        _db.RequisitionAttachments.Remove(attachment);
        await _db.SaveChangesAsync();

        var path = Path.Combine(
            _env.ContentRootPath,
            "uploads",
            "requisitions",
            attachment.RequisitionId.ToString(),
            attachment.StoredFileName);

        if (System.IO.File.Exists(path))
        {
            System.IO.File.Delete(path);
        }

        return NoContent();
    }

    private static AttachmentDto ToDto(RequisitionAttachment a) => new(
        a.Id,
        a.RequisitionId,
        a.OfferPartVersionId,
        a.ClientPartResponseId,
        a.FileName,
        a.ContentType,
        a.SizeBytes,
        a.UploadedAt);

    private int GetCurrentUserId()
    {
        var idClaim = User.FindFirstValue(ClaimTypes.NameIdentifier);
        return int.TryParse(idClaim, out var id) ? id : 0;
    }
}
