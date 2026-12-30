using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Security.Claims;
using Prime.Api.Data;
using Prime.Api.DTOs;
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
    private readonly IFileStorage _storage;
    private readonly ILogger<AttachmentsController> _logger;

    public AttachmentsController(
        PrimeDbContext db,
        IFileStorage storage,
        ILogger<AttachmentsController> logger)
    {
        _db = db;
        _storage = storage;
        _logger = logger;
    }

    [HttpPost("requisitions/{id:int}/attachments")]
    [RequestSizeLimit(25L * 1024 * 1024)]
    public async Task<ActionResult<AttachmentDto>> Upload(
        int id,
        IFormFile file,
        [FromForm] int? clientResponseRoundId = null,
        [FromForm] string? partType = null)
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

        Models.ClientResponseRound? responseRound = null;
        if (clientResponseRoundId.HasValue)
        {
            responseRound = await _db.ClientResponseRounds
                .Include(round => round.Responses)
                .FirstOrDefaultAsync(round =>
                    round.Id == clientResponseRoundId.Value &&
                    round.RequisitionId == id);
            if (responseRound is null)
            {
                return BadRequest(new { message = "مرفق الرد لا يتبع هذا الطلب." });
            }

            var userId = GetCurrentUserId();
            if (requisition.CreatedById != userId || responseRound.RecordedById != userId)
            {
                return Forbid();
            }
        }

        string? normalizedPartType = null;
        if (!string.IsNullOrWhiteSpace(partType))
        {
            if (!clientResponseRoundId.HasValue)
            {
                return BadRequest(new { message = "مرفق الجزء يجب أن يكون مرتبطاً برد العميل." });
            }
            if (!OfferWorkflowService.TryParsePartType(partType, out var parsedPartType))
            {
                return BadRequest(new { message = "نوع الجزء يجب أن يكون Technical أو Financial." });
            }
            if (responseRound is null ||
                !responseRound.Responses.Any(response =>
                    response.PartType == parsedPartType.ToString()))
            {
                return BadRequest(new { message = "هذا الجزء لم يُرسل ضمن رد العميل المحدد." });
            }
            normalizedPartType = parsedPartType.ToString();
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

        var storedName = $"{Guid.NewGuid():N}{extension}";
        var storageKey = AttachmentStorageKeys.For(id, storedName);

        await using (var stream = file.OpenReadStream())
        {
            await _storage.SaveAsync(
                storageKey,
                stream,
                file.ContentType,
                HttpContext.RequestAborted);
        }

        var attachment = new Models.RequisitionAttachment
        {
            RequisitionId = id,
            FileName = file.FileName,
            StoredFileName = storedName,
            ContentType = file.ContentType,
            SizeBytes = file.Length,
            ClientResponseRoundId = clientResponseRoundId,
            PartType = normalizedPartType,
        };

        _db.RequisitionAttachments.Add(attachment);
        _db.RequisitionAuditLogs.Add(new Models.RequisitionAuditLog
        {
            RequisitionId = id,
            Action = clientResponseRoundId.HasValue ? "ClientResponseAttachmentAdded" : "AttachmentAdded",
            Notes = $"تم رفع المرفق {file.FileName}",
            ActorUserId = GetCurrentUserId(),
            ReviewType = requisition.ReviewType,
        });

        try
        {
            await _db.SaveChangesAsync();
        }
        catch (Exception)
        {
            try
            {
                await _storage.DeleteAsync(storageKey, CancellationToken.None);
            }
            catch (Exception cleanupException)
            {
                _logger.LogError(
                    cleanupException,
                    "Failed to delete storage object {StorageKey} after upload rollback for requisition {RequisitionId}",
                    storageKey,
                    id);
            }

            throw;
        }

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
            return NotFound(new { message = "المرفق غير موجود." });
        }

        if (attachment.Requisition is null ||
            !RequisitionAccess.CanAccess(attachment.Requisition, User))
        {
            return Forbid();
        }

        var storageKey = AttachmentStorageKeys.For(
            attachment.RequisitionId,
            attachment.StoredFileName);
        var stream = await _storage.OpenReadAsync(storageKey, HttpContext.RequestAborted);
        if (stream is null)
        {
            return NotFound(new { message = "الملف غير موجود." });
        }

        return File(stream, attachment.ContentType, attachment.FileName);
    }

    [Authorize(Policy = "req:edit")]
    [HttpDelete("attachments/{id:int}")]
    public async Task<IActionResult> Delete(int id)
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

        if (requisition.RequestStatus != nameof(Models.RequestStatus.Active) ||
            requisition.Status is not (nameof(Models.WorkflowStatus.Draft) or nameof(Models.WorkflowStatus.InProgress)))
        {
            return BadRequest(new { message = "Only attachments on active Draft or In Progress requests can be deleted." });
        }

        _db.RequisitionAttachments.Remove(attachment);
        await _db.SaveChangesAsync();

        var storageKey = AttachmentStorageKeys.For(
            attachment.RequisitionId,
            attachment.StoredFileName);
        try
        {
            await _storage.DeleteAsync(storageKey, CancellationToken.None);
        }
        catch (Exception exception)
        {
            _logger.LogError(
                exception,
                "Failed to delete storage object {StorageKey} for attachment {AttachmentId}",
                storageKey,
                id);
        }

        return NoContent();
    }

    private static AttachmentDto ToDto(Models.RequisitionAttachment a) => new(
        a.Id,
        a.RequisitionId,
        a.FileName,
        a.ContentType,
        a.SizeBytes,
        a.UploadedAt,
        a.ClientResponseRoundId,
        a.PartType);

    private int GetCurrentUserId()
    {
        var idClaim = User.FindFirstValue(ClaimTypes.NameIdentifier);
        return int.TryParse(idClaim, out var id) ? id : 0;
    }
}
