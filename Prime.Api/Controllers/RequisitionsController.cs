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
[Authorize(Roles = "Manager,User")]
[Route("api/requisitions")]
public class RequisitionsController : ControllerBase
{
    private readonly PrimeDbContext _db;
    private readonly IWebHostEnvironment _env;
    private readonly bool _notificationsEnabled;

    public RequisitionsController(PrimeDbContext db, IWebHostEnvironment env, IConfiguration config)
    {
        _db = db;
        _env = env;
        _notificationsEnabled = config.GetValue("Notifications:Enabled", false);
    }

    [HttpGet]
    public async Task<ActionResult<PagedResultDto<RequisitionDto>>> List(
        [FromQuery] string? search = null,
        [FromQuery] int? clientId = null,
        [FromQuery] string? sectorCode = null,
        [FromQuery] string? status = null,
        [FromQuery] string? requestStatus = null,
        [FromQuery] string? listStatus = null,
        [FromQuery] string? offerMode = null,
        [FromQuery] DateTime? from = null,
        [FromQuery] DateTime? to = null,
        [FromQuery] DateTime? dueFrom = null,
        [FromQuery] DateTime? dueTo = null,
        [FromQuery] DateTime? createdFrom = null,
        [FromQuery] DateTime? createdTo = null,
        [FromQuery] bool actionRequired = false,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 10,
        [FromQuery] string? sortBy = null,
        [FromQuery] string? sortDirection = null)
    {
        if (User.IsInRole(UserRoles.Admin)) return Forbid();
        var query = RequisitionAccess.ApplyScope(_db.PurchaseRequisitions.AsQueryable(), User);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            query = query.Where(r =>
                r.Identifier.Contains(term) ||
                r.ExternalRef.Contains(term) ||
                r.Title.Contains(term) ||
                r.Client!.Name.Contains(term) ||
                r.Client.CompanyName.Contains(term));
        }

        if (clientId.HasValue) query = query.Where(r => r.ClientId == clientId.Value);
        if (!string.IsNullOrWhiteSpace(sectorCode)) query = query.Where(r => r.SectorCode == sectorCode);

        var lifecycleFilter = requestStatus ?? status;
        if (!string.IsNullOrWhiteSpace(lifecycleFilter))
        {
            var statuses = ParseFilter(lifecycleFilter);
            query = query.Where(r => statuses.Contains(r.RequestStatus));
        }

        if (!string.IsNullOrWhiteSpace(offerMode))
        {
            var modes = ParseFilter(offerMode);
            query = query.Where(r => r.OfferMode != null && modes.Contains(r.OfferMode));
        }

        if (from.HasValue)
        {
            var fromUtc = DateTime.SpecifyKind(from.Value.Date, DateTimeKind.Utc);
            query = query.Where(r => r.ReceivedAt >= fromUtc);
        }
        if (to.HasValue)
        {
            var toUtc = DateTime.SpecifyKind(to.Value.Date.AddDays(1), DateTimeKind.Utc);
            query = query.Where(r => r.ReceivedAt < toUtc);
        }
        if (dueFrom.HasValue)
        {
            var dueFromUtc = DateTime.SpecifyKind(dueFrom.Value.Date, DateTimeKind.Utc);
            query = query.Where(r => r.DueDate >= dueFromUtc);
        }
        if (dueTo.HasValue)
        {
            var dueToUtc = DateTime.SpecifyKind(dueTo.Value.Date.AddDays(1), DateTimeKind.Utc);
            query = query.Where(r => r.DueDate < dueToUtc);
        }
        if (createdFrom.HasValue)
        {
            var createdFromUtc = DateTime.SpecifyKind(createdFrom.Value.Date, DateTimeKind.Utc);
            query = query.Where(r => r.CreatedAt >= createdFromUtc);
        }
        if (createdTo.HasValue)
        {
            var createdToUtc = DateTime.SpecifyKind(createdTo.Value.Date.AddDays(1), DateTimeKind.Utc);
            query = query.Where(r => r.CreatedAt < createdToUtc);
        }

        var rows = (await IncludeOfferGraph(query).ToListAsync())
            .Select(requisition => new { Requisition = requisition, Status = OfferWorkflowService.DeriveListStatus(requisition) })
            .ToList();

        if (!string.IsNullOrWhiteSpace(listStatus))
        {
            var statuses = ParseFilter(listStatus);
            rows = rows.Where(row => statuses.Any(value =>
                string.Equals(value, row.Status.ToString(), StringComparison.OrdinalIgnoreCase))).ToList();
        }

        if (actionRequired)
        {
            rows = rows.Where(row => row.Status is
                OfferListStatus.NeedsFinancialReview or
                OfferListStatus.InManagerReview or
                OfferListStatus.WaitingForEmployee or
                OfferListStatus.ReadyToSend).ToList();
        }

        var totalCount = rows.Count;
        pageSize = Math.Clamp(pageSize, 1, 100);
        var totalPages = Math.Max(1, (int)Math.Ceiling(totalCount / (double)pageSize));
        page = Math.Clamp(page, 1, totalPages);

        var descending = string.Equals(sortDirection, "desc", StringComparison.OrdinalIgnoreCase);
        var ordered = (sortBy?.ToLowerInvariant(), descending) switch
        {
            ("identifier", false) => rows.OrderBy(row => row.Requisition.Identifier).ThenBy(row => row.Requisition.Id),
            ("identifier", true) => rows.OrderByDescending(row => row.Requisition.Identifier).ThenByDescending(row => row.Requisition.Id),
            ("clientname", false) => rows.OrderBy(row => row.Requisition.Client!.Name).ThenBy(row => row.Requisition.Id),
            ("clientname", true) => rows.OrderByDescending(row => row.Requisition.Client!.Name).ThenByDescending(row => row.Requisition.Id),
            ("requeststatus", false) => rows.OrderBy(row => row.Requisition.RequestStatus).ThenBy(row => row.Requisition.Id),
            ("requeststatus", true) => rows.OrderByDescending(row => row.Requisition.RequestStatus).ThenByDescending(row => row.Requisition.Id),
            ("liststatus", false) => rows.OrderBy(row => row.Status).ThenBy(row => row.Requisition.Id),
            ("liststatus", true) => rows.OrderByDescending(row => row.Status).ThenByDescending(row => row.Requisition.Id),
            ("assignedemployee", false) => rows.OrderBy(row => row.Requisition.CreatedBy!.DisplayName).ThenBy(row => row.Requisition.Id),
            ("assignedemployee", true) => rows.OrderByDescending(row => row.Requisition.CreatedBy!.DisplayName).ThenByDescending(row => row.Requisition.Id),
            ("title", false) => rows.OrderBy(row => row.Requisition.Title).ThenBy(row => row.Requisition.Id),
            ("title", true) => rows.OrderByDescending(row => row.Requisition.Title).ThenByDescending(row => row.Requisition.Id),
            ("createdat", false) => rows.OrderBy(row => row.Requisition.CreatedAt).ThenBy(row => row.Requisition.Id),
            ("createdat", true) => rows.OrderByDescending(row => row.Requisition.CreatedAt).ThenByDescending(row => row.Requisition.Id),
            ("receivedat", false) => rows.OrderBy(row => row.Requisition.ReceivedAt).ThenBy(row => row.Requisition.Id),
            ("receivedat", true) => rows.OrderByDescending(row => row.Requisition.ReceivedAt).ThenByDescending(row => row.Requisition.Id),
            ("duedate", false) => rows.OrderBy(row => row.Requisition.DueDate).ThenBy(row => row.Requisition.Id),
            ("duedate", true) => rows.OrderByDescending(row => row.Requisition.DueDate).ThenByDescending(row => row.Requisition.Id),
            ("updatedat", false) => rows.OrderBy(row => row.Requisition.UpdatedAt).ThenBy(row => row.Requisition.Id),
            ("updatedat", true) => rows.OrderByDescending(row => row.Requisition.UpdatedAt).ThenByDescending(row => row.Requisition.Id),
            (_, true) => rows.OrderByDescending(row => row.Requisition.CreatedAt).ThenByDescending(row => row.Requisition.Id),
            _ => rows.OrderByDescending(row => row.Requisition.CreatedAt).ThenByDescending(row => row.Requisition.Id),
        };

        var pageItems = ordered
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(row => ToDto(row.Requisition, row.Status))
            .ToList();

        return Ok(new PagedResultDto<RequisitionDto>(pageItems, totalCount, page, pageSize));
    }

    [HttpGet("stats")]
    public async Task<ActionResult<RequisitionStatsDto>> Stats(
        [FromQuery] string? search = null,
        [FromQuery] int? clientId = null,
        [FromQuery] string? sectorCode = null,
        [FromQuery] string? status = null,
        [FromQuery] string? listStatus = null,
        [FromQuery] string? offerMode = null)
    {
        if (User.IsInRole(UserRoles.Admin)) return Forbid();
        var query = RequisitionAccess.ApplyScope(_db.PurchaseRequisitions.AsQueryable(), User);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            query = query.Where(r =>
                r.Identifier.Contains(term) ||
                r.ExternalRef.Contains(term) ||
                r.Title.Contains(term) ||
                r.Client!.Name.Contains(term) ||
                r.Client.CompanyName.Contains(term));
        }
        if (clientId.HasValue) query = query.Where(r => r.ClientId == clientId.Value);
        if (!string.IsNullOrWhiteSpace(sectorCode)) query = query.Where(r => r.SectorCode == sectorCode);
        if (!string.IsNullOrWhiteSpace(status))
        {
            var statuses = ParseFilter(status);
            query = query.Where(r => statuses.Contains(r.RequestStatus));
        }
        if (!string.IsNullOrWhiteSpace(offerMode))
        {
            var modes = ParseFilter(offerMode);
            query = query.Where(r => r.OfferMode != null && modes.Contains(r.OfferMode));
        }

        var rows = (await IncludeOfferGraph(query).ToListAsync())
            .Select(requisition => new { Requisition = requisition, Status = OfferWorkflowService.DeriveListStatus(requisition) })
            .ToList();

        if (!string.IsNullOrWhiteSpace(listStatus))
        {
            var statuses = ParseFilter(listStatus);
            rows = rows.Where(row => statuses.Any(value =>
                string.Equals(value, row.Status.ToString(), StringComparison.OrdinalIgnoreCase))).ToList();
        }

        var now = DateTime.UtcNow;
        var total = rows.Count;
        var open = rows.Count(row => row.Requisition.RequestStatus == nameof(RequestStatus.Active));
        var overdue = rows.Count(row =>
            row.Requisition.RequestStatus == nameof(RequestStatus.Active) && row.Requisition.DueDate < now.Date);
        var approved = rows.Count(row => row.Requisition.RequestStatus == nameof(RequestStatus.Completed));
        var rejected = rows.Count(row => row.Status == OfferListStatus.ClientRejected);
        var decided = approved + rejected;
        var winRate = decided == 0 ? 0 : Math.Round((double)approved / decided * 100, 1);

        return Ok(new RequisitionStatsDto(total, open, overdue, approved, rejected, winRate));
    }

    [HttpGet("{id:int}")]
    public async Task<ActionResult<RequisitionDto>> GetById(int id)
    {
        if (User.IsInRole(UserRoles.Admin)) return Forbid();
        var requisition = await GetFullRequisitionAsync(id);
        if (requisition is null) return NotFound();
        if (!RequisitionAccess.CanAccess(requisition, User)) return Forbid();
        return Ok(ToDto(requisition, includeHistory: true));
    }

    [HttpPost]
    [Authorize(Policy = "req:create")]
    public async Task<ActionResult<RequisitionDto>> Create([FromBody] CreateRequisitionRequest request)
    {
        if (User.IsInRole(UserRoles.Admin)) return Forbid();
        var client = await _db.Clients.FirstOrDefaultAsync(c => c.Id == request.ClientId);
        if (client is null) return BadRequest(new { message = "عميل غير صالح." });
        if (!client.IsActive)
            return BadRequest(new { message = "لا يمكن اختيار عميل غير نشط." });
        if (!Sectors.IsValid(request.SectorCode))
            return BadRequest(new { message = "قسم غير صالح. يجب أن يكون الرمز بين 01 و 10." });
        if (string.IsNullOrWhiteSpace(request.Title))
            return BadRequest(new { message = "Title is required." });
        if (string.IsNullOrWhiteSpace(request.ExternalRef))
            return BadRequest(new { message = "ExternalRef is required." });

        var (identifier, _) = await RequisitionCodeGenerator.NextIdentifierAsync(
            _db,
            request.SectorCode);
        var now = DateTime.UtcNow;
        var requisition = new PurchaseRequisition
        {
            Identifier = identifier,
            ExternalRef = request.ExternalRef.Trim(),
            ClientId = client.Id,
            SectorCode = request.SectorCode,
            Title = request.Title.Trim(),
            DueDate = DateTime.SpecifyKind(request.DueDate.Date, DateTimeKind.Utc),
            ReceivedAt = request.ReceivedAt.HasValue
                ? DateTime.SpecifyKind(request.ReceivedAt.Value.Date, DateTimeKind.Utc)
                : now,
            RequestStatus = nameof(RequestStatus.Active),
            ClientNotes = request.ClientNotes,
            CreatedById = GetCurrentUserId(),
            CreatedAt = now,
            UpdatedAt = now,
            Parts =
            {
                new OfferPart
                {
                    PartType = nameof(OfferPartType.Technical),
                    Versions = { new OfferPartVersion { VersionNumber = 1, CreatedAt = now, UpdatedAt = now } },
                },
                new OfferPart
                {
                    PartType = nameof(OfferPartType.Financial),
                    Versions = { new OfferPartVersion { VersionNumber = 1, CreatedAt = now, UpdatedAt = now } },
                },
            },
        };

        _db.PurchaseRequisitions.Add(requisition);
        await _db.SaveChangesAsync();
        AddAudit(requisition, "Created", null, nameof(RequestStatus.Active), $"تم إنشاء الطلب بالمعرف {identifier}", now);
        await _db.SaveChangesAsync();
        requisition.Client = client;
        requisition.CreatedBy = await _db.Users.FindAsync(requisition.CreatedById);

        return CreatedAtAction(nameof(GetById), new { id = requisition.Id }, ToDto(requisition));
    }

    [HttpPost("{id:int}/parts/{partType}/versions")]
    [Authorize(Policy = "req:edit")]
    public async Task<ActionResult<RequisitionDto>> CreateVersion(
        int id,
        string partType,
        [FromBody] CreateVersionRequest request)
    {
        if (User.IsInRole(UserRoles.Admin)) return Forbid();
        var requisition = await GetFullRequisitionAsync(id);
        if (requisition is null) return NotFound();
        if (!CanEditRequisition(requisition)) return Forbid();
        if (requisition.RequestStatus != nameof(RequestStatus.Active))
            return BadRequest(new { message = "لا يمكن تعديل طلب مغلق." });

        var part = OfferWorkflowService.FindPart(requisition, partType);
        if (part is null) return BadRequest(new { message = "نوع الجزء غير صالح." });
        if (!OfferWorkflowService.CanCreateNextVersion(requisition, part))
            return BadRequest(new { message = "لا يمكن إنشاء نسخة جديدة إلا بعد طلب تعديلات على النسخة الحالية أو رد العميل بطلب تغييرات." });

        var current = OfferWorkflowService.CurrentVersion(part);
        var now = DateTime.UtcNow;
        var nextNumber = (current?.VersionNumber ?? 0) + 1;
        var version = new OfferPartVersion
        {
            OfferPartId = part.Id,
            VersionNumber = nextNumber,
            ChangeNote = string.IsNullOrWhiteSpace(request.ChangeNote) ? null : request.ChangeNote.Trim(),
            WorkflowStatus = nameof(OfferVersionStatus.Draft),
            CreatedAt = now,
            UpdatedAt = now,
        };
        part.Versions.Add(version);
        _db.OfferPartVersions.Add(version);
        requisition.UpdatedAt = now;

        if (part.PartType == nameof(OfferPartType.Technical) &&
            OfferWorkflowService.HasFinancialBeenSent(requisition))
        {
            OfferWorkflowService.FlagFinancialNeedsReview(requisition, now);
        }

        AddAudit(
            requisition,
            "VersionCreated",
            current?.WorkflowStatus,
            nameof(OfferVersionStatus.Draft),
            version.ChangeNote ?? $"تم إنشاء النسخة {nextNumber} للجزء {part.PartType}",
            now);
        await _db.SaveChangesAsync();

        return Ok(ToDto(requisition, includeHistory: true));
    }

    [HttpPut("{id:int}/parts/{partType}/versions/{versionId:int}")]
    [Authorize(Policy = "req:edit")]
    public async Task<ActionResult<RequisitionDto>> UpdateVersion(
        int id,
        string partType,
        int versionId,
        [FromBody] UpdateVersionRequest request)
    {
        if (User.IsInRole(UserRoles.Admin)) return Forbid();
        var requisition = await GetFullRequisitionAsync(id);
        if (requisition is null) return NotFound();
        if (!CanEditRequisition(requisition)) return Forbid();
        if (requisition.RequestStatus != nameof(RequestStatus.Active))
            return BadRequest(new { message = "لا يمكن تعديل طلب مغلق." });

        var part = OfferWorkflowService.FindPart(requisition, partType);
        if (part is null) return BadRequest(new { message = "نوع الجزء غير صالح." });
        var version = part.Versions.FirstOrDefault(candidate => candidate.Id == versionId);
        if (version is null) return NotFound();
        var current = OfferWorkflowService.CurrentVersion(part);
        if (current?.Id != version.Id || version.WorkflowStatus != nameof(OfferVersionStatus.Draft))
            return BadRequest(new { message = "يمكن تعديل النسخة المسودة الحالية فقط." });

        var now = DateTime.UtcNow;
        version.ChangeNote = string.IsNullOrWhiteSpace(request.ChangeNote) ? null : request.ChangeNote.Trim();
        version.UpdatedAt = now;
        requisition.UpdatedAt = now;

        AddAudit(requisition, "VersionUpdated", nameof(OfferVersionStatus.Draft), nameof(OfferVersionStatus.Draft), version.ChangeNote ?? "تم تحديث مسودة النسخة", now);
        await _db.SaveChangesAsync();

        return Ok(ToDto(requisition, includeHistory: true));
    }

    [HttpPost("{id:int}/parts/{partType}/versions/{versionId:int}/submit-review")]
    [Authorize(Policy = "req:submit_review")]
    public async Task<ActionResult<RequisitionDto>> SubmitVersionForReview(
        int id,
        string partType,
        int versionId,
        [FromBody] SubmitForReviewRequest request)
    {
        if (User.IsInRole(UserRoles.Admin)) return Forbid();
        var requisition = await GetFullRequisitionAsync(id);
        if (requisition is null) return NotFound();
        if (!IsAssignedEmployee(requisition)) return Forbid();
        if (requisition.RequestStatus != nameof(RequestStatus.Active))
            return BadRequest(new { message = "لا يمكن إرسال طلب مغلق للمراجعة." });

        var part = OfferWorkflowService.FindPart(requisition, partType);
        if (part is null) return BadRequest(new { message = "نوع الجزء غير صالح." });
        var version = part.Versions.FirstOrDefault(candidate => candidate.Id == versionId);
        if (version is null) return NotFound();
        var current = OfferWorkflowService.CurrentVersion(part);
        if (current?.Id != version.Id || version.WorkflowStatus != nameof(OfferVersionStatus.Draft))
            return BadRequest(new { message = "يمكن إرسال النسخة المسودة الحالية فقط للمراجعة." });
        if (string.IsNullOrWhiteSpace(request.Notes))
            return BadRequest(new { message = "ملاحظات الإرسال للمراجعة مطلوبة." });

        var now = DateTime.UtcNow;
        var previousStatus = version.WorkflowStatus;
        OfferWorkflowService.MarkSubmittedForReview(requisition, part, version, request.Notes.Trim(), now, GetCurrentUserId());
        AddAudit(
            requisition,
            "VersionSubmittedForReview",
            previousStatus,
            version.WorkflowStatus,
            request.Notes.Trim(),
            now,
            version.ReviewReason);
        AddWorkflowNotifications(
            requisition,
            version.ReviewReason == OfferReviewReasons.Initial
                ? NotificationTypes.InitialReviewRequested
                : NotificationTypes.RevisedWorkReviewRequested,
            $"مراجعة مطلوبة: {requisition.Identifier}",
            $"تم إرسال النسخة {version.VersionNumber} من الجزء {part.PartType} للمراجعة بواسطة {GetActorDisplayName()}.");
        await _db.SaveChangesAsync();

        return Ok(ToDto(requisition, includeHistory: true));
    }

    [HttpPost("{id:int}/parts/{partType}/versions/{versionId:int}/review")]
    [Authorize(Policy = "req:review_action")]
    public async Task<ActionResult<RequisitionDto>> ReviewVersion(
        int id,
        string partType,
        int versionId,
        [FromBody] ReviewActionRequest request)
    {
        if (User.IsInRole(UserRoles.Admin)) return Forbid();
        var requisition = await GetFullRequisitionAsync(id);
        if (requisition is null) return NotFound();
        if (!CanManageRequisition(requisition)) return Forbid();
        if (requisition.RequestStatus != nameof(RequestStatus.Active))
            return BadRequest(new { message = "لا يمكن مراجعة نسخة ضمن طلب مغلق." });

        var part = OfferWorkflowService.FindPart(requisition, partType);
        if (part is null) return BadRequest(new { message = "نوع الجزء غير صالح." });
        var version = part.Versions.FirstOrDefault(candidate => candidate.Id == versionId);
        if (version is null) return NotFound();
        var current = OfferWorkflowService.CurrentVersion(part);
        if (current?.Id != version.Id)
            return BadRequest(new { message = "يمكن مراجعة النسخة الحالية فقط." });
        if (string.IsNullOrWhiteSpace(request.Notes))
            return BadRequest(new { message = "ملاحظات المراجعة مطلوبة." });

        var action = request.Action?.Trim().ToLowerInvariant();
        var previousStatus = version.WorkflowStatus;
        var previousRequestStatus = requisition.RequestStatus;
        var now = DateTime.UtcNow;
        string? notificationType = NotificationTypes.ReviewApproved;
        string auditAction;

        if (version.WorkflowStatus == nameof(OfferVersionStatus.InReview))
        {
            if (action == "approve")
            {
                OfferWorkflowService.ApproveVersion(version, request.Notes.Trim(), now, GetCurrentUserId());
                auditAction = "VersionApproved";
                OfferWorkflowService.TryComplete(requisition, now);
            }
            else if (action == "changes-required")
            {
                OfferWorkflowService.RequestVersionChanges(version, request.Notes.Trim(), now, GetCurrentUserId());
                auditAction = "VersionChangesRequested";
                notificationType = NotificationTypes.RequisitionRevisionRequested;
            }
            else
            {
                return BadRequest(new { message = "الإجراء يجب أن يكون approve أو changes-required." });
            }
        }
        else if (version.WorkflowStatus == nameof(OfferVersionStatus.NeedsReview))
        {
            if (part.PartType != nameof(OfferPartType.Financial))
                return BadRequest(new { message = "حالة NeedsReview متاحة للجزء المالي فقط." });

            if (action == "confirm-unchanged")
            {
                if (!OfferWorkflowService.ConfirmFinancialUnchanged(
                        requisition, version, request.Notes.Trim(), now, GetCurrentUserId()))
                {
                    return BadRequest(new { message = "لا توجد نسخة مالية أُرسلت مسبقاً يمكن تأكيد بقائها دون تغيير." });
                }
                auditAction = "FinancialUnchangedConfirmed";
            }
            else if (action == "changes-required")
            {
                OfferWorkflowService.RequestVersionChanges(version, request.Notes.Trim(), now, GetCurrentUserId());
                auditAction = "VersionChangesRequested";
                notificationType = NotificationTypes.RequisitionRevisionRequested;
            }
            else
            {
                return BadRequest(new { message = "الإجراء يجب أن يكون confirm-unchanged أو changes-required." });
            }
        }
        else
        {
            return BadRequest(new { message = "هذه النسخة ليست بانتظار مراجعة المدير." });
        }

        requisition.UpdatedAt = now;
        AddAudit(requisition, auditAction, previousStatus, version.WorkflowStatus, request.Notes.Trim(), now, version.ReviewReason);

        var completed = previousRequestStatus != nameof(RequestStatus.Completed) &&
            requisition.RequestStatus == nameof(RequestStatus.Completed);
        if (completed)
        {
            AddAudit(requisition, "RequestCompleted", nameof(RequestStatus.Active), nameof(RequestStatus.Completed), "اكتمل الطلب تلقائياً باكتمال اعتماد الجزأين.", now);
        }

        AddWorkflowNotifications(
            requisition,
            completed ? NotificationTypes.RequestCompleted : notificationType ?? NotificationTypes.ReviewApproved,
            completed ? $"اكتمل الطلب: {requisition.Identifier}" : $"تمت مراجعة النسخة: {requisition.Identifier}",
            request.Notes.Trim());
        await _db.SaveChangesAsync();

        return Ok(ToDto(requisition, includeHistory: true));
    }

    [HttpPost("{id:int}/submit-to-client")]
    [Authorize(Policy = "req:request_submit")]
    public async Task<ActionResult<RequisitionDto>> SubmitToClient(
        int id,
        [FromBody] SubmitToClientRequest request)
    {
        if (User.IsInRole(UserRoles.Admin)) return Forbid();
        var requisition = await GetFullRequisitionAsync(id);
        if (requisition is null) return NotFound();
        if (!IsAssignedEmployee(requisition)) return Forbid();
        if (requisition.RequestStatus != nameof(RequestStatus.Active))
            return BadRequest(new { message = "لا يمكن إرسال طلب مغلق إلى العميل." });
        if (string.IsNullOrWhiteSpace(request.Notes))
            return BadRequest(new { message = "ملاحظات الإرسال إلى العميل مطلوبة." });

        var requestedTypes = (request.Parts ?? new List<string>())
            .Select(value => Enum.TryParse<OfferPartType>(value, true, out var parsed) ? (OfferPartType?)parsed : null)
            .ToList();
        if (requestedTypes.Count == 0 || requestedTypes.Any(value => value is null))
            return BadRequest(new { message = "يجب تحديد أجزاء صالحة للإرسال." });
        var partTypes = requestedTypes.Select(value => value!.Value).Distinct().ToList();
        if (partTypes.Count != requestedTypes.Count)
            return BadRequest(new { message = "لا يمكن تكرار الجزء في نفس الإرسال." });

        var now = DateTime.UtcNow;
        string? newMode = requisition.OfferMode;
        var firstSend = string.IsNullOrWhiteSpace(requisition.OfferMode);

        if (firstSend)
        {
            if (partTypes.Count == 2 && partTypes.Contains(OfferPartType.Technical) && partTypes.Contains(OfferPartType.Financial))
            {
                newMode = nameof(OfferMode.Combined);
            }
            else if (partTypes.Count == 1 && partTypes[0] == OfferPartType.Technical)
            {
                newMode = nameof(OfferMode.Split);
            }
            else
            {
                return BadRequest(new { message = "الإرسال الأول يجب أن يحتوي الجزأين معاً (Combined) أو الجزء الفني فقط (Split)." });
            }
        }
        else if (partTypes.Count != 1)
        {
            return BadRequest(new { message = "بعد الإرسال الأول يتم إرسال الجزء المتغير فقط." });
        }

        var selected = new List<(OfferPart Part, OfferPartVersion Version)>();
        foreach (var partType in partTypes)
        {
            var part = OfferWorkflowService.FindPart(requisition, partType);
            if (part is null) return BadRequest(new { message = "نوع الجزء غير صالح." });
            var version = OfferWorkflowService.CurrentVersion(part);
            if (version is null)
                return BadRequest(new { message = "لا توجد نسخة صالحة للإرسال." });
            if (version.WorkflowStatus == nameof(OfferVersionStatus.NeedsReview))
                return BadRequest(new { message = "يحتاج الجزء المالي إلى مراجعة المدير أولاً." });
            if (!OfferWorkflowService.IsAllowedToSend(requisition, part, version))
                return BadRequest(new { message = "لا يمكن إرسال هذا الجزء قبل اعتماد نسخته الحالية واستيفاء شروط الإرسال." });
            if (!OfferWorkflowService.HasNoNonSupersededResponse(version))
                return BadRequest(new { message = "هذه النسخة أُرسلت بالفعل؛ أنشئ نسخة جديدة قبل إعادة الإرسال." });
            if (partTypes.Count == 2 && partType == OfferPartType.Financial)
            {
                var technical = OfferWorkflowService.FindPart(requisition, OfferPartType.Technical);
                var technicalVersion = technical is null ? null : OfferWorkflowService.CurrentVersion(technical);
                if (part.PartType == nameof(OfferPartType.Financial) &&
                    technical is not null && technicalVersion is not null &&
                    !selected.Any(item => item.Part.Id == technical.Id))
                {
                    // Financial may be sent together with the technical part only when the
                    // technical part itself is ready and has never been sent.
                    if (!OfferWorkflowService.IsAllowedToSend(requisition, technical, technicalVersion) ||
                        !OfferWorkflowService.HasNoNonSupersededResponse(technicalVersion) ||
                        OfferWorkflowService.HasSentVersion(technical))
                    {
                        return BadRequest(new { message = "لا يمكن إرسال الجزء المالي مع الجزء الفني إلا إذا كان الفني جاهزاً للإرسال." });
                    }
                }
            }
            selected.Add((part, version));
        }

        requisition.OfferMode = newMode;
        var round = new ClientResponseRound
        {
            RequisitionId = requisition.Id,
            SubmittedAt = now,
            SubmittedById = GetCurrentUserId(),
            Notes = request.Notes.Trim(),
        };
        foreach (var (_, version) in selected)
        {
            var response = new ClientPartResponse
            {
                OfferPartVersionId = version.Id,
                OfferPartVersion = version,
                Status = nameof(ClientResponseStatus.Pending),
                PreviousWorkflowStatus = version.WorkflowStatus,
            };
            round.Responses.Add(response);
            version.ClientResponses.Add(response);
        }
        requisition.ClientResponseRounds.Add(round);
        _db.ClientResponseRounds.Add(round);
        requisition.UpdatedAt = now;

        AddAudit(
            requisition,
            firstSend ? "SubmittedToClient" : "ResubmittedToClient",
            null,
            newMode,
            request.Notes.Trim(),
            now);
        AddWorkflowNotifications(
            requisition,
            firstSend ? NotificationTypes.DocumentSubmittedToClient : NotificationTypes.DocumentResubmittedToClient,
            $"تم إرسال الطلب إلى العميل: {requisition.Identifier}",
            $"سُجل إرسال الطلب يدوياً بواسطة الموظف {GetActorDisplayName()}.");
        await _db.SaveChangesAsync();

        return Ok(ToDto(requisition, includeHistory: true));
    }

    [HttpPost("{id:int}/client-responses/{responseId:int}/record")]
    [Authorize(Policy = "req:request_submit")]
    public async Task<ActionResult<RequisitionDto>> RecordClientResponse(
        int id,
        int responseId,
        [FromBody] RecordClientResponseRequest request)
    {
        if (User.IsInRole(UserRoles.Admin)) return Forbid();
        var requisition = await GetFullRequisitionAsync(id);
        if (requisition is null) return NotFound();
        if (!IsAssignedEmployee(requisition)) return Forbid();
        if (requisition.RequestStatus != nameof(RequestStatus.Active))
            return BadRequest(new { message = "لا يمكن تسجيل رد عميل على طلب مغلق." });

        var response = requisition.Parts
            .SelectMany(part => part.Versions)
            .SelectMany(version => version.ClientResponses)
            .FirstOrDefault(candidate => candidate.Id == responseId);
        if (response is null) return NotFound();
        if (response.Status != nameof(ClientResponseStatus.Pending))
            return Conflict(new { message = "هذا الرد لم يعد بانتظار التسجيل." });

        if (!Enum.TryParse<ClientResponseStatus>(request.ResponseType, true, out var responseType) ||
            responseType is ClientResponseStatus.Pending or ClientResponseStatus.Superseded)
            return BadRequest(new { message = "نوع الرد يجب أن يكون Approved أو ChangesRequested أو DiscountRequested أو Rejected." });

        var version = response.OfferPartVersion ?? requisition.Parts
            .SelectMany(part => part.Versions)
            .First(candidate => candidate.Id == response.OfferPartVersionId);
        var part = version.OfferPart ?? requisition.Parts.First(candidate => candidate.Id == version.OfferPartId);
        if (OfferWorkflowService.CurrentVersion(part)?.Id != version.Id)
            return Conflict(new { message = "لا يمكن تسجيل رد على نسخة غير حالية." });
        if (responseType == ClientResponseStatus.DiscountRequested &&
            part.PartType != nameof(OfferPartType.Financial))
        {
            return BadRequest(new { message = "طلب الخصم متاح للجزء المالي فقط." });
        }

        if (requisition.RequestStatus != nameof(RequestStatus.Active))
            return BadRequest(new { message = "لا يمكن تسجيل رد عميل على طلب مغلق." });

        var now = DateTime.UtcNow;
        if (request.ResponseDate == default || request.ResponseDate > now.AddMinutes(5))
            return BadRequest(new { message = "تاريخ ووقت رد العميل مطلوبان وصحيحان." });

        response.OfferPartVersion ??= version;
        var result = OfferWorkflowService.ApplyClientResponse(
            requisition,
            response,
            responseType,
            DateTime.SpecifyKind(request.ResponseDate, DateTimeKind.Utc),
            string.IsNullOrWhiteSpace(request.Comments) ? null : request.Comments.Trim(),
            now,
            GetCurrentUserId());

        var notes = string.IsNullOrWhiteSpace(response.Comments)
            ? $"تم تسجيل رد العميل {responseType} يدوياً بواسطة {GetActorDisplayName()}."
            : $"{response.Comments}\n\nتم تسجيل رد العميل {responseType} يدوياً بواسطة {GetActorDisplayName()}.";
        AddAudit(
            requisition,
            $"ClientResponse{responseType}",
            nameof(ClientResponseStatus.Pending),
            responseType.ToString(),
            notes,
            now,
            version.ReviewReason);

        if (result.Completed)
        {
            AddAudit(
                requisition,
                "RequestCompleted",
                nameof(RequestStatus.Active),
                nameof(RequestStatus.Completed),
                "اكتمل الطلب تلقائياً باكتمال اعتماد الجزأين.",
                now);
        }

        var notificationType = responseType switch
        {
            ClientResponseStatus.Approved => NotificationTypes.ClientApprovalRecorded,
            ClientResponseStatus.Rejected => NotificationTypes.ClientRejectionRecorded,
            ClientResponseStatus.ChangesRequested => NotificationTypes.ClientChangesRequested,
            ClientResponseStatus.DiscountRequested => NotificationTypes.ClientChangesRequested,
            _ => throw new InvalidOperationException("Unsupported client response."),
        };
        AddWorkflowNotifications(
            requisition,
            result.Completed ? NotificationTypes.RequestCompleted : notificationType,
            result.Completed
                ? $"اكتمل الطلب: {requisition.Identifier}"
                : result.Cancelled
                    ? $"مرفوض من العميل: {requisition.Identifier}"
                    : $"تم تسجيل رد العميل: {requisition.Identifier}",
            notes);
        await _db.SaveChangesAsync();

        return Ok(ToDto(requisition, includeHistory: true));
    }

    [HttpPost("{id:int}/cancel")]
    [Authorize(Roles = "Manager")]
    public async Task<ActionResult<RequisitionDto>> Cancel(int id, [FromBody] RequestSubmitRequest request)
    {
        if (User.IsInRole(UserRoles.Admin)) return Forbid();
        var requisition = await GetFullRequisitionAsync(id);
        if (requisition is null) return NotFound();
        if (!CanManageRequisition(requisition)) return Forbid();
        if (requisition.RequestStatus != nameof(RequestStatus.Active))
            return BadRequest(new { message = "Only active requests can be cancelled." });
        if (string.IsNullOrWhiteSpace(request.Notes))
            return BadRequest(new { message = "A cancellation reason is required." });

        var now = DateTime.UtcNow;
        requisition.RequestStatus = nameof(RequestStatus.Cancelled);
        requisition.EndReason = nameof(RequestEndReason.ManagerCancelled);
        requisition.EndedAt = now;
        requisition.EndedById = GetCurrentUserId();
        OfferWorkflowService.SupersedePendingResponses(requisition);
        requisition.UpdatedAt = now;
        AddAudit(requisition, "RequestCancelled", nameof(RequestStatus.Active), nameof(RequestStatus.Cancelled), request.Notes.Trim(), now);
        AddWorkflowNotifications(
            requisition,
            NotificationTypes.RequestCancelled,
            $"أُلغي الطلب: {requisition.Identifier}",
            request.Notes.Trim());
        await _db.SaveChangesAsync();

        return Ok(ToDto(requisition, includeHistory: true));
    }

    [HttpPut("{id:int}")]
    [Authorize(Policy = "req:edit")]
    public async Task<ActionResult<RequisitionDto>> Update(int id, [FromBody] UpdateRequisitionRequest request)
    {
        if (User.IsInRole(UserRoles.Admin)) return Forbid();
        var requisition = await GetFullRequisitionAsync(id);
        if (requisition is null) return NotFound();
        if (!IsAssignedEmployee(requisition) && !CanManageRequisition(requisition)) return Forbid();
        if (requisition.RequestStatus != nameof(RequestStatus.Active))
            return BadRequest(new { message = "Only active requests can be edited." });

        var client = await _db.Clients.FirstOrDefaultAsync(c => c.Id == request.ClientId);
        if (client is null) return BadRequest(new { message = "عميل غير صالح." });
        if (!client.IsActive && requisition.ClientId != client.Id)
            return BadRequest(new { message = "لا يمكن اختيار عميل غير نشط." });
        if (!Sectors.IsValid(request.SectorCode))
            return BadRequest(new { message = "قسم غير صالح. يجب أن يكون الرمز بين 01 و 10." });
        if (string.IsNullOrWhiteSpace(request.Title))
            return BadRequest(new { message = "Title is required." });
        if (string.IsNullOrWhiteSpace(request.ExternalRef))
            return BadRequest(new { message = "ExternalRef is required." });

        var now = DateTime.UtcNow;
        var oldIdentifier = requisition.Identifier;
        requisition.ExternalRef = request.ExternalRef.Trim();
        requisition.ClientId = client.Id;
        if (requisition.SectorCode != request.SectorCode)
        {
            var (identifier, _) = await RequisitionCodeGenerator.NextIdentifierAsync(_db, request.SectorCode);
            requisition.Identifier = identifier;
        }
        requisition.SectorCode = request.SectorCode;
        requisition.Title = request.Title.Trim();
        requisition.DueDate = DateTime.SpecifyKind(request.DueDate.Date, DateTimeKind.Utc);
        if (request.ReceivedAt.HasValue)
            requisition.ReceivedAt = DateTime.SpecifyKind(request.ReceivedAt.Value.Date, DateTimeKind.Utc);
        requisition.ClientNotes = request.ClientNotes;
        requisition.UpdatedAt = now;

        AddAudit(
            requisition,
            "Updated",
            null,
            nameof(RequestStatus.Active),
            oldIdentifier != requisition.Identifier
                ? $"تم تعديل بيانات الطلب — تغيّر المعرف من {oldIdentifier} إلى {requisition.Identifier}"
                : "تم تعديل بيانات الطلب",
            now);
        await _db.SaveChangesAsync();
        requisition.Client = client;
        return Ok(ToDto(requisition, includeHistory: true));
    }

    [Authorize(Policy = "req:delete")]
    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id)
    {
        if (User.IsInRole(UserRoles.Admin)) return Forbid();
        var requisition = await _db.PurchaseRequisitions
            .Include(r => r.CreatedBy)
            .Include(r => r.Attachments)
            .Include(r => r.ClientResponseRounds)
            .FirstOrDefaultAsync(r => r.Id == id);
        if (requisition is null) return NotFound();
        if (!IsAssignedEmployee(requisition) && !CanManageRequisition(requisition)) return Forbid();
        if (requisition.RequestStatus != nameof(RequestStatus.Active) ||
            requisition.ClientResponseRounds.Count > 0)
            return BadRequest(new { message = "Only active requests that have not been sent to the client can be deleted." });

        var paths = requisition.Attachments
            .Select(a => Path.Combine(_env.ContentRootPath, "uploads", "requisitions", id.ToString(), a.StoredFileName))
            .ToList();
        _db.PurchaseRequisitions.Remove(requisition);
        await _db.SaveChangesAsync();
        foreach (var path in paths)
        {
            if (System.IO.File.Exists(path)) System.IO.File.Delete(path);
        }
        return NoContent();
    }

    private static List<string> ParseFilter(string value) =>
        value.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(item => item.Trim())
            .ToList();

    private static IQueryable<PurchaseRequisition> IncludeOfferGraph(IQueryable<PurchaseRequisition> query) =>
        query
            .Include(r => r.Client)
            .Include(r => r.CreatedBy)
            .Include(r => r.Parts).ThenInclude(p => p.Versions).ThenInclude(v => v.SubmittedBy)
            .Include(r => r.Parts).ThenInclude(p => p.Versions).ThenInclude(v => v.ReviewedBy)
            .Include(r => r.Parts).ThenInclude(p => p.Versions).ThenInclude(v => v.ClientResponses).ThenInclude(response => response.ClientResponseRound)
            .Include(r => r.Parts).ThenInclude(p => p.Versions).ThenInclude(v => v.Attachments);

    private Task<PurchaseRequisition?> GetFullRequisitionAsync(int id) =>
        IncludeOfferGraph(_db.PurchaseRequisitions.AsQueryable())
            .Include(r => r.Attachments)
            .Include(r => r.AuditLogs).ThenInclude(a => a.ActorUser)
            .Include(r => r.ClientResponseRounds).ThenInclude(round => round.SubmittedBy)
            .Include(r => r.ClientResponseRounds).ThenInclude(round => round.Responses).ThenInclude(response => response.RecordedBy)
            .Include(r => r.ClientResponseRounds).ThenInclude(round => round.Responses).ThenInclude(response => response.Attachments)
            .FirstOrDefaultAsync(r => r.Id == id);

    private void AddAudit(
        PurchaseRequisition requisition,
        string action,
        string? statusFrom,
        string? statusTo,
        string? notes,
        DateTime createdAt,
        string? reviewType = null)
    {
        var actorUserId = GetCurrentUserId();
        _db.RequisitionAuditLogs.Add(new RequisitionAuditLog
        {
            RequisitionId = requisition.Id,
            Action = action,
            StatusFrom = statusFrom,
            StatusTo = statusTo,
            Notes = notes,
            ReviewType = reviewType,
            ActorUserId = actorUserId > 0 ? actorUserId : null,
            CreatedAt = createdAt,
        });
    }

    private void AddWorkflowNotifications(
        PurchaseRequisition requisition,
        string type,
        string title,
        string message)
    {
        if (!_notificationsEnabled) return;

        var recipientIds = new HashSet<int>();
        if (requisition.CreatedById is > 0) recipientIds.Add(requisition.CreatedById.Value);
        if (requisition.CreatedBy?.ManagerId is > 0) recipientIds.Add(requisition.CreatedBy.ManagerId.Value);
        if (recipientIds.Count == 0)
        {
            AddNotification(requisition, type, title, message, null);
            return;
        }

        foreach (var recipientId in recipientIds)
            AddNotification(requisition, type, title, message, recipientId);
    }

    private void AddNotification(
        PurchaseRequisition requisition,
        string type,
        string title,
        string message,
        int? recipientUserId)
    {
        _db.Notifications.Add(new Notification
        {
            RequisitionId = requisition.Id,
            RecipientUserId = recipientUserId,
            Type = type,
            Title = title,
            Message = message,
            DedupKey = $"{type}:{requisition.Id}:{recipientUserId}:{Guid.NewGuid():N}",
            CreatedAt = DateTime.UtcNow,
        });
    }

    private bool IsAssignedEmployee(PurchaseRequisition requisition) =>
        requisition.CreatedById == GetCurrentUserId();

    private bool IsResponsibleManager(PurchaseRequisition requisition) =>
        requisition.CreatedBy?.ManagerId == GetCurrentUserId();

    private bool CanManageRequisition(PurchaseRequisition requisition) =>
        User.IsInRole(UserRoles.Manager) &&
        (IsResponsibleManager(requisition) || IsAssignedEmployee(requisition));

    private bool CanEditRequisition(PurchaseRequisition requisition) =>
        IsAssignedEmployee(requisition) || CanManageRequisition(requisition);

    private int GetCurrentUserId()
    {
        var idClaim = User.FindFirstValue(ClaimTypes.NameIdentifier);
        return int.TryParse(idClaim, out var id) ? id : 0;
    }

    private string GetActorDisplayName() =>
        User.FindFirstValue("display_name") ??
        User.FindFirstValue(ClaimTypes.Name) ??
        "الموظف";

    private static AttachmentDto ToAttachmentDto(RequisitionAttachment attachment) => new(
        attachment.Id,
        attachment.RequisitionId,
        attachment.OfferPartVersionId,
        attachment.ClientPartResponseId,
        attachment.FileName,
        attachment.ContentType,
        attachment.SizeBytes,
        attachment.UploadedAt);

    private static RequisitionDto ToDto(
        PurchaseRequisition requisition,
        OfferListStatus? status = null,
        bool includeHistory = false)
    {
        var rounds = requisition.ClientResponseRounds
            .OrderBy(round => round.SubmittedAt)
            .ThenBy(round => round.Id)
            .ToList();

        var parts = requisition.Parts
            .OrderBy(part => part.PartType == nameof(OfferPartType.Technical) ? 0 : 1)
            .Select(part => new OfferPartDto(
                part.Id,
                part.PartType,
                part.Versions
                    .OrderBy(version => version.VersionNumber)
                    .Select(version => new OfferPartVersionDto(
                        version.Id,
                        version.VersionNumber,
                        version.ChangeNote,
                        version.WorkflowStatus,
                        version.ReviewReason,
                        version.SubmittedAt,
                        version.SubmittedById,
                        version.SubmittedBy?.DisplayName,
                        version.SubmittedNotes,
                        version.ReviewedAt,
                        version.ReviewedById,
                        version.ReviewedBy?.DisplayName,
                        version.ReviewNotes,
                        version.NeedsReviewAt,
                        version.CreatedAt,
                        version.UpdatedAt,
                        includeHistory
                            ? version.Attachments
                                .Where(attachment => attachment.ClientPartResponseId == null)
                                .OrderBy(attachment => attachment.UploadedAt)
                                .Select(ToAttachmentDto)
                                .ToList()
                            : new List<AttachmentDto>()))
                    .ToList()))
            .ToList();

        return new RequisitionDto(
            requisition.Id,
            requisition.Identifier,
            requisition.ExternalRef,
            requisition.ClientId,
            requisition.Client?.Name ?? string.Empty,
            requisition.Client?.CompanyName ?? string.Empty,
            requisition.SectorCode,
            Sectors.GetName(requisition.SectorCode),
            requisition.Title,
            requisition.DueDate,
            requisition.RequestStatus,
            requisition.EndReason,
            requisition.OfferMode,
            (status ?? OfferWorkflowService.DeriveListStatus(requisition)).ToString(),
            requisition.EndedAt,
            requisition.ClientNotes,
            requisition.CreatedAt,
            requisition.ReceivedAt,
            includeHistory
                ? requisition.AuditLogs.OrderByDescending(log => log.CreatedAt)
                    .Select(log => new AuditLogDto(
                        log.Id,
                        log.Action,
                        log.StatusFrom,
                        log.StatusTo,
                        log.Notes,
                        log.CreatedAt,
                        log.ReviewType,
                        log.ActorUserId,
                        log.ActorUser?.DisplayName))
                    .ToList()
                : null,
            includeHistory
                ? requisition.Attachments.OrderByDescending(a => a.UploadedAt)
                    .Select(ToAttachmentDto)
                    .ToList()
                : null,
            requisition.CreatedById,
            requisition.CreatedBy?.DisplayName,
            requisition.CreatedBy?.ManagerId,
            parts,
            includeHistory
                ? rounds.Select(round => new ClientResponseRoundDto(
                    round.Id,
                    round.SubmittedAt,
                    round.SubmittedById,
                    round.SubmittedBy?.DisplayName,
                    round.Notes,
                    round.Responses
                        .OrderBy(response => response.Id)
                        .Select(response =>
                        {
                            var version = response.OfferPartVersion ?? requisition.Parts
                                .SelectMany(part => part.Versions)
                                .First(candidate => candidate.Id == response.OfferPartVersionId);
                            var part = version.OfferPart ?? requisition.Parts.First(candidate => candidate.Id == version.OfferPartId);
                            return new ClientPartResponseDto(
                                response.Id,
                                response.ClientResponseRoundId,
                                response.OfferPartVersionId,
                                part.PartType,
                                version.VersionNumber,
                                response.Status,
                                response.ResponseDate,
                                response.Comments,
                                response.RecordedById,
                                response.RecordedBy?.DisplayName,
                                response.RecordedAt,
                                response.Attachments.OrderBy(a => a.UploadedAt).Select(ToAttachmentDto).ToList());
                        })
                        .ToList()))
                    .ToList()
                : null,
            requisition.UpdatedAt);
    }
}
