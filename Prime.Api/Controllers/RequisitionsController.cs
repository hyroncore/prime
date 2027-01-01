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
    private readonly IFileStorage _storage;
    private readonly ILogger<RequisitionsController> _logger;
    private readonly bool _notificationsEnabled;

    public RequisitionsController(
        PrimeDbContext db,
        IFileStorage storage,
        ILogger<RequisitionsController> logger,
        IConfiguration config)
    {
        _db = db;
        _storage = storage;
        _logger = logger;
        _notificationsEnabled = config.GetValue("Notifications:Enabled", false);
    }

    [HttpGet]
    public async Task<ActionResult<PagedResultDto<RequisitionDto>>> List(
        [FromQuery] string? search = null,
        [FromQuery] int? clientId = null,
        [FromQuery] string? sectorCode = null,
        [FromQuery] string? status = null,
        [FromQuery] string? requestStatus = null,
        [FromQuery] string? workflowStatus = null,
        [FromQuery] DateTime? from = null,
        [FromQuery] DateTime? to = null,
        [FromQuery] DateTime? dueFrom = null,
        [FromQuery] DateTime? dueTo = null,
        [FromQuery] DateTime? createdFrom = null,
        [FromQuery] DateTime? createdTo = null,
        [FromQuery] string? clientResponseStatus = null,
        [FromQuery] bool actionRequired = false,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 10,
        [FromQuery] string? sortBy = null,
        [FromQuery] string? sortDirection = null)
    {
        if (User.IsInRole(UserRoles.Admin)) return Forbid();
        var query = RequisitionAccess.ApplyScope(_db.PurchaseRequisitions.AsQueryable(), User);
        if (!string.IsNullOrWhiteSpace(search))
            query = ApplySearch(query, search);

        if (clientId.HasValue) query = query.Where(r => r.ClientId == clientId.Value);
        if (!string.IsNullOrWhiteSpace(sectorCode)) query = query.Where(r => r.SectorCode == sectorCode);

        var lifecycleFilter = requestStatus ?? status;
        if (!string.IsNullOrWhiteSpace(lifecycleFilter))
        {
            var statuses = ParseFilter(lifecycleFilter);
            query = query.Where(r => statuses.Contains(r.RequestStatus));
        }

        if (!string.IsNullOrWhiteSpace(workflowStatus))
        {
            var statuses = ParseFilter(workflowStatus);
            query = query.Where(r => statuses.Contains(r.Status));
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
        if (!string.IsNullOrWhiteSpace(clientResponseStatus))
        {
            var responseStatuses = ParseFilter(clientResponseStatus);
            query = query.Where(r => responseStatuses.Contains(
                r.ClientResponses
                    .OrderByDescending(response => response.SubmittedAt)
                    .Select(response => response.Status)
                    .FirstOrDefault()!));
        }
        if (actionRequired)
        {
            query = query.Where(r =>
                r.RequestStatus == nameof(RequestStatus.Active) &&
                (
                    r.Status == nameof(WorkflowStatus.Draft) ||
                    r.Status == nameof(WorkflowStatus.InProgress) ||
                    r.Status == nameof(WorkflowStatus.ApprovedByClient) ||
                    r.Status == nameof(WorkflowStatus.UnderSupply) ||
                    (
                        r.Status == nameof(WorkflowStatus.SentToClient) &&
                        r.ClientResponses
                            .OrderByDescending(response => response.SubmittedAt)
                            .Select(response => response.Status)
                            .FirstOrDefault() == nameof(ClientResponseStatus.Rejected)
                    )
                ));
        }

        var totalCount = await query.CountAsync();
        pageSize = Math.Clamp(pageSize, 1, 100);
        var totalPages = Math.Max(1, (int)Math.Ceiling(totalCount / (double)pageSize));
        page = Math.Clamp(page, 1, totalPages);

        var descending = string.Equals(sortDirection, "desc", StringComparison.OrdinalIgnoreCase);
        var ordered = (sortBy?.ToLowerInvariant(), descending) switch
        {
            ("identifier", false) => query.OrderBy(r => r.Identifier).ThenBy(r => r.Id),
            ("identifier", true) => query.OrderByDescending(r => r.Identifier).ThenByDescending(r => r.Id),
            ("clientname", false) => query.OrderBy(r => r.Client!.Name).ThenBy(r => r.Id),
            ("clientname", true) => query.OrderByDescending(r => r.Client!.Name).ThenByDescending(r => r.Id),
            ("requeststatus", false) => query.OrderBy(r => r.RequestStatus).ThenBy(r => r.Id),
            ("requeststatus", true) => query.OrderByDescending(r => r.RequestStatus).ThenByDescending(r => r.Id),
            ("workflowstatus", false) => query.OrderBy(r => r.Status).ThenBy(r => r.Id),
            ("workflowstatus", true) => query.OrderByDescending(r => r.Status).ThenByDescending(r => r.Id),
            ("assignedemployee", false) => query.OrderBy(r => r.CreatedBy!.DisplayName).ThenBy(r => r.Id),
            ("assignedemployee", true) => query.OrderByDescending(r => r.CreatedBy!.DisplayName).ThenByDescending(r => r.Id),
            ("title", false) => query.OrderBy(r => r.Title).ThenBy(r => r.Id),
            ("title", true) => query.OrderByDescending(r => r.Title).ThenByDescending(r => r.Id),
            ("createdat", false) => query.OrderBy(r => r.CreatedAt).ThenBy(r => r.Id),
            ("createdat", true) => query.OrderByDescending(r => r.CreatedAt).ThenByDescending(r => r.Id),
            ("receivedat", false) => query.OrderBy(r => r.ReceivedAt).ThenBy(r => r.Id),
            ("receivedat", true) => query.OrderByDescending(r => r.ReceivedAt).ThenByDescending(r => r.Id),
            ("duedate", false) => query.OrderBy(r => r.DueDate).ThenBy(r => r.Id),
            ("duedate", true) => query.OrderByDescending(r => r.DueDate).ThenByDescending(r => r.Id),
            ("updatedat", false) => query.OrderBy(r => r.UpdatedAt).ThenBy(r => r.Id),
            ("updatedat", true) => query.OrderByDescending(r => r.UpdatedAt).ThenByDescending(r => r.Id),
            (_, true) => query.OrderByDescending(r => r.CreatedAt).ThenByDescending(r => r.Id),
            _ => query.OrderByDescending(r => r.CreatedAt).ThenByDescending(r => r.Id),
        };

        var requisitions = await ordered
            .Include(r => r.Client)
            .Include(r => r.CreatedBy)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync();

        return Ok(new PagedResultDto<RequisitionDto>(
            requisitions.Select(requisition => ToDto(requisition)).ToList(),
            totalCount,
            page,
            pageSize));
    }

    [HttpGet("stats")]
    public async Task<ActionResult<RequisitionStatsDto>> Stats(
        [FromQuery] string? search = null,
        [FromQuery] int? clientId = null,
        [FromQuery] string? sectorCode = null,
        [FromQuery] string? status = null,
        [FromQuery] string? workflowStatus = null)
    {
        if (User.IsInRole(UserRoles.Admin)) return Forbid();
        var query = RequisitionAccess.ApplyScope(_db.PurchaseRequisitions.AsQueryable(), User);
        if (!string.IsNullOrWhiteSpace(search))
            query = ApplySearch(query, search);
        if (clientId.HasValue) query = query.Where(r => r.ClientId == clientId.Value);
        if (!string.IsNullOrWhiteSpace(sectorCode)) query = query.Where(r => r.SectorCode == sectorCode);
        if (!string.IsNullOrWhiteSpace(status))
        {
            var statuses = ParseFilter(status);
            query = query.Where(r => statuses.Contains(r.RequestStatus));
        }
        if (!string.IsNullOrWhiteSpace(workflowStatus))
        {
            var statuses = ParseFilter(workflowStatus);
            query = query.Where(r => statuses.Contains(r.Status));
        }

        var now = DateTime.UtcNow;
        var total = await query.CountAsync();
        var open = await query.CountAsync(r => r.RequestStatus == nameof(RequestStatus.Active));
        var overdue = await query.CountAsync(r =>
            r.RequestStatus == nameof(RequestStatus.Active) && r.DueDate < now.Date);
        var outcomes = await query
            .SelectMany(r => r.ClientResponses)
            .Where(c => c.Status == nameof(ClientResponseStatus.Approved) ||
                        c.Status == nameof(ClientResponseStatus.Rejected))
            .GroupBy(c => c.Status)
            .Select(g => new { Status = g.Key, Count = g.Select(c => c.RequisitionId).Distinct().Count() })
            .ToListAsync();
        var approved = outcomes.Where(o => o.Status == nameof(ClientResponseStatus.Approved)).Sum(o => o.Count);
        var rejected = outcomes.Where(o => o.Status == nameof(ClientResponseStatus.Rejected)).Sum(o => o.Count);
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
            Status = nameof(WorkflowStatus.Draft),
            ClientNotes = request.ClientNotes,
            CreatedById = GetCurrentUserId(),
            CreatedAt = now,
            UpdatedAt = now,
        };

        _db.PurchaseRequisitions.Add(requisition);
        await _db.SaveChangesAsync();
        AddAudit(requisition, "Created", null, requisition.Status, $"تم إنشاء الطلب بالمعرف {identifier}", now);
        await _db.SaveChangesAsync();
        requisition.Client = client;
        requisition.CreatedBy = await _db.Users.FindAsync(requisition.CreatedById);

        return CreatedAtAction(nameof(GetById), new { id = requisition.Id }, ToDto(requisition));
    }

    [HttpPost("{id:int}/submit-review")]
    [Authorize(Policy = "req:submit_review")]
    public async Task<ActionResult<RequisitionDto>> SubmitForReview(
        int id,
        [FromBody] SubmitForReviewRequest request)
    {
        if (User.IsInRole(UserRoles.Admin)) return Forbid();
        var requisition = await GetFullRequisitionAsync(id);
        if (requisition is null) return NotFound();
        if (!IsAssignedEmployee(requisition)) return Forbid();
        if (requisition.RequestStatus != nameof(RequestStatus.Active) ||
            requisition.Status != nameof(WorkflowStatus.Draft))
            return BadRequest(new { message = "Only active Draft requests can be submitted for review." });

        var now = DateTime.UtcNow;
        var previousStatus = requisition.Status;
        requisition.Status = nameof(WorkflowStatus.InReview);
        requisition.ReviewType = nameof(RequisitionReviewType.InitialReview);
        requisition.UpdatedAt = now;
        AddAudit(requisition, "ReviewSubmitted", previousStatus, requisition.Status, request.Notes, now, requisition.ReviewType);
        AddWorkflowNotifications(
            requisition,
            NotificationTypes.InitialReviewRequested,
            $"مراجعة أولية مطلوبة: {requisition.Identifier}",
            $"تم إرسال الطلب للمراجعة الأولية بواسطة الموظف {GetActorDisplayName()}.");
        await _db.SaveChangesAsync();

        return Ok(ToDto(requisition));
    }

    [HttpPost("{id:int}/review")]
    [Authorize(Policy = "req:review_action")]
    public async Task<ActionResult<RequisitionDto>> ReviewAction(
        int id,
        [FromBody] ReviewActionRequest request)
    {
        if (User.IsInRole(UserRoles.Admin)) return Forbid();
        var requisition = await GetFullRequisitionAsync(id);
        if (requisition is null) return NotFound();
        if (requisition.RequestStatus != nameof(RequestStatus.Active) ||
            requisition.Status != nameof(WorkflowStatus.InReview) ||
            !Enum.TryParse<RequisitionReviewType>(requisition.ReviewType, out var reviewType))
            return BadRequest(new { message = "This request is not awaiting a valid manager review." });
        if (!CanManageRequisition(requisition)) return Forbid();
        if (request.Action is not ("approve" or "changes-required" or "reject"))
            return BadRequest(new { message = "Action must be 'approve', 'changes-required', or 'reject'." });
        if (string.IsNullOrWhiteSpace(request.Notes))
            return BadRequest(new { message = "Review comments are required." });

        var now = DateTime.UtcNow;
        var previousStatus = requisition.Status;
        var previousReviewType = requisition.ReviewType;
        string action;
        string notificationType;
        string notificationTitle;
        string notificationMessage;
        var sentResponses = new List<ClientPartResponse>();

        if (request.Action == "reject")
        {
            requisition.RequestStatus = nameof(RequestStatus.Cancelled);
            requisition.CancelledAt = now;
            requisition.ReviewType = null;
            action = "ReviewRejected";
            notificationType = NotificationTypes.RequestCancelled;
            notificationTitle = $"تم إلغاء الطلب: {requisition.Identifier}";
            notificationMessage = request.Notes.Trim();
        }
        else if (request.Action == "changes-required")
        {
            requisition.Status = nameof(WorkflowStatus.InProgress);
            requisition.ReviewType = null;
            requisition.RevisionNotes = request.Notes.Trim();
            requisition.RevisedAt = now;
            requisition.RevisedById = GetCurrentUserId();
            action = "ReviewChangesRequired";
            notificationType = NotificationTypes.RequisitionRevisionRequested;
            notificationTitle = $"تعديلات مطلوبة: {requisition.Identifier}";
            notificationMessage = request.Notes.Trim();
        }
        else
        {
            requisition.Status = reviewType switch
            {
                RequisitionReviewType.InitialReview or RequisitionReviewType.ClientChangesReview
                    => nameof(WorkflowStatus.InProgress),
                RequisitionReviewType.RevisedWorkReview => nameof(WorkflowStatus.SentToClient),
                _ => throw new InvalidOperationException("Unsupported review type."),
            };
            requisition.ReviewType = null;
            requisition.RevisedAt = null;
            action = "ReviewApproved";
            notificationType = NotificationTypes.ReviewApproved;
            notificationTitle = $"اكتملت مراجعة الطلب: {requisition.Identifier}";
            notificationMessage = request.Notes.Trim();

            if (reviewType == RequisitionReviewType.InitialReview)
            {
                requisition.ApprovedById = GetCurrentUserId();
                requisition.InternalApprovedAt = now;
            }
            if (reviewType == RequisitionReviewType.RevisedWorkReview)
            {
                var partsToResend = OfferWorkflowService.PartsNeedingRevision(requisition);
                if (partsToResend.Count == 0 && OfferWorkflowService.IsCombined(requisition))
                {
                    partsToResend.Add(OfferPartType.Technical);
                    partsToResend.Add(OfferPartType.Financial);
                }
                else if (partsToResend.Count == 0 && OfferWorkflowService.IsSeparate(requisition))
                {
                    partsToResend.Add(OfferPartType.Technical);
                }

                if (partsToResend.Count > 0)
                {
                    sentResponses = await CreatePendingResponseRoundAsync(
                        requisition,
                        now,
                        partsToResend.Select(partType => (partType, (string?)null)),
                        requisition.CreatedById);
                }
                else
                {
                    sentResponses = await CreatePendingResponseRoundAsync(
                        requisition,
                        now,
                        submittedById: requisition.CreatedById);
                }

                notificationType = NotificationTypes.DocumentResubmittedToClient;
                notificationTitle = $"تمت مراجعة إعادة الإرسال: {requisition.Identifier}";
                notificationMessage = $"اعتمد المدير العمل المعدل وأعيد الطلب إلى مرحلة الإرسال للعميل.";
            }
        }

        requisition.UpdatedAt = now;
        AddAudit(
            requisition,
            action,
            previousStatus,
            requisition.Status,
            request.Notes.Trim(),
            now,
            previousReviewType,
            OfferNumbering.BuildReferenceList(sentResponses));
        AddWorkflowNotifications(requisition, notificationType, notificationTitle, notificationMessage);
        await _db.SaveChangesAsync();

        return Ok(ToDto(requisition, includeHistory: true));
    }

    [HttpPut("{id:int}/offer-type")]
    [HttpPatch("{id:int}/offer-type")]
    [Authorize(Policy = "req:request_submit")]
    public async Task<ActionResult<RequisitionDto>> SetOfferType(
        int id,
        [FromBody] SetOfferTypeRequest request)
    {
        if (User.IsInRole(UserRoles.Admin)) return Forbid();
        var requisition = await GetFullRequisitionAsync(id);
        if (requisition is null) return NotFound();
        if (!IsAssignedEmployee(requisition)) return Forbid();
        if (requisition.RequestStatus != nameof(RequestStatus.Active) ||
            requisition.Status != nameof(WorkflowStatus.InProgress))
            return BadRequest(new { message = "Offer type can only be selected while the request is In Progress." });
        if (requisition.ClientResponses.Count > 0 || requisition.SubmittedAt is not null)
            return BadRequest(new { message = "Offer type is locked after the first submission to the client." });
        if (!OfferWorkflowService.TryParseOfferType(request.OfferType, out var offerType))
            return BadRequest(new { message = "OfferType must be Combined or Separate." });

        var now = DateTime.UtcNow;
        var previousOfferType = requisition.OfferType;
        requisition.OfferType = offerType.ToString();
        requisition.UpdatedAt = now;
        AddAudit(
            requisition,
            "OfferTypeSet",
            requisition.Status,
            requisition.Status,
            previousOfferType is null
                ? $"Offer type set to {requisition.OfferType}."
                : $"Offer type changed from {previousOfferType} to {requisition.OfferType}.",
            now);
        await _db.SaveChangesAsync();

        return Ok(ToDto(requisition, includeHistory: true));
    }

    [HttpGet("{id:int}/offer-workspace")]
    [Authorize(Policy = "req:request_submit")]
    public async Task<ActionResult<OfferWorkspaceDto>> GetOfferWorkspace(int id)
    {
        if (User.IsInRole(UserRoles.Admin)) return Forbid();
        var requisition = await GetFullRequisitionAsync(id);
        if (requisition is null) return NotFound();
        if (!IsAssignedEmployee(requisition)) return Forbid();

        return Ok(await BuildOfferWorkspaceAsync(requisition));
    }

    [HttpPut("{id:int}/offer-drafts/{partType}")]
    [Authorize(Policy = "req:request_submit")]
    public async Task<ActionResult<OfferWorkspaceDto>> SaveOfferDraft(
        int id,
        string partType,
        [FromBody] SaveOfferDraftRequest request)
    {
        if (User.IsInRole(UserRoles.Admin)) return Forbid();
        var requisition = await GetFullRequisitionAsync(id);
        if (requisition is null) return NotFound();
        if (!IsAssignedEmployee(requisition)) return Forbid();
        if (!OfferWorkflowService.TryParsePartType(partType, out var parsedPartType))
            return BadRequest(new { message = "PartType must be Technical or Financial." });
        if (!CanEditOfferDraft(requisition, parsedPartType))
            return BadRequest(new { message = "Offer drafts can only be edited while preparing an offer in progress." });

        var partName = parsedPartType.ToString();
        var draft = await _db.OfferDrafts.FirstOrDefaultAsync(item =>
            item.RequisitionId == requisition.Id && item.PartType == partName);
        if (draft is null)
        {
            _db.OfferDrafts.Add(new OfferDraft
            {
                RequisitionId = requisition.Id,
                PartType = partName,
                Notes = request.Notes,
            });
        }
        else
        {
            draft.Notes = request.Notes;
        }

        await _db.SaveChangesAsync();
        return Ok(await BuildOfferWorkspaceAsync(requisition));
    }

    [HttpDelete("{id:int}/offer-drafts/{partType}")]
    [Authorize(Policy = "req:request_submit")]
    public async Task<IActionResult> DeleteOfferDraft(int id, string partType)
    {
        if (User.IsInRole(UserRoles.Admin)) return Forbid();
        var requisition = await GetFullRequisitionAsync(id);
        if (requisition is null) return NotFound();
        if (!IsAssignedEmployee(requisition)) return Forbid();
        if (!OfferWorkflowService.TryParsePartType(partType, out var parsedPartType))
            return BadRequest(new { message = "PartType must be Technical or Financial." });
        if (!CanEditOfferDraft(requisition, parsedPartType))
            return BadRequest(new { message = "Offer drafts can only be edited while preparing an offer in progress." });

        var partName = parsedPartType.ToString();
        var draft = await _db.OfferDrafts.FirstOrDefaultAsync(item =>
            item.RequisitionId == requisition.Id && item.PartType == partName);
        if (draft is not null)
        {
            _db.OfferDrafts.Remove(draft);
            await _db.SaveChangesAsync();
        }

        return NoContent();
    }

    [HttpPost("{id:int}/submit-to-client")]
    [Authorize(Policy = "req:request_submit")]
    public async Task<ActionResult<RequisitionDto>> SubmitToClient(
        int id,
        [FromBody] RequestSubmitRequest request)
    {
        if (User.IsInRole(UserRoles.Admin)) return Forbid();
        var strategy = _db.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync(() => SubmitToClientInTransactionAsync(id, request));
    }

    private async Task<ActionResult<RequisitionDto>> SubmitToClientInTransactionAsync(
        int id,
        RequestSubmitRequest request)
    {
        _db.ChangeTracker.Clear();
        await using var transaction = await _db.Database.BeginTransactionAsync();
        var requisition = await GetFullRequisitionAsync(id);
        if (requisition is null) return NotFound();
        if (!IsAssignedEmployee(requisition)) return Forbid();
        if (requisition.RequestStatus != nameof(RequestStatus.Active) ||
            requisition.Status != nameof(WorkflowStatus.InProgress))
            return BadRequest(new { message = "Only active In Progress requests can be submitted to the client." });
        if (requisition.RevisedAt is not null || OfferWorkflowService.HasOutstandingRevision(requisition))
            return BadRequest(new { message = "Revised work must pass manager review before resubmission to the client." });
        if (!OfferWorkflowService.TryParseOfferType(requisition.OfferType, out var offerType))
            return BadRequest(new { message = "Select an offer type before sending to the client." });

        List<(OfferPartType PartType, string? Notes)> parts;
        if (requisition.ClientResponses.Count == 0)
        {
            parts = offerType == OfferType.Combined
                ? new List<(OfferPartType, string?)>
                {
                    (OfferPartType.Technical, NormalizeNotes(request.TechnicalNotes ?? request.Notes)),
                    (OfferPartType.Financial, NormalizeNotes(request.FinancialNotes ?? request.Notes)),
                }
                : new List<(OfferPartType, string?)>
                {
                    (OfferPartType.Technical, NormalizeNotes(request.TechnicalNotes ?? request.Notes)),
                };
        }
        else if (OfferWorkflowService.CanSendFinancialSeparately(requisition))
        {
            parts = new List<(OfferPartType, string?)>
            {
                (OfferPartType.Financial, NormalizeNotes(request.FinancialNotes ?? request.Notes)),
            };
        }
        else
        {
            return BadRequest(new { message = "This request cannot be sent to the client in its current state." });
        }

        var now = DateTime.UtcNow;
        var previousStatus = requisition.Status;
        if (!requisition.OfferSequenceYear.HasValue || !requisition.OfferSequenceValue.HasValue)
        {
            var offerYear = now.Year;
            var offerSequence = await OfferNumbering.NextSequenceInTransactionAsync(_db, offerYear);
            requisition.OfferSequenceYear = offerYear;
            requisition.OfferSequenceValue = offerSequence;
        }

        var sentPartTypes = parts.Select(part => part.PartType.ToString()).ToList();
        var sentDrafts = await _db.OfferDrafts
            .Where(draft => draft.RequisitionId == requisition.Id && sentPartTypes.Contains(draft.PartType))
            .ToListAsync();
        if (sentDrafts.Count > 0)
            _db.OfferDrafts.RemoveRange(sentDrafts);

        requisition.Status = nameof(WorkflowStatus.SentToClient);
        var sentResponses = await CreatePendingResponseRoundAsync(requisition, now, parts);
        requisition.UpdatedAt = now;
        var auditNotes = NormalizeNotes(request.Notes) ??
            string.Join(" | ", parts
                .Where(part => part.Notes is not null)
                .Select(part => $"{part.PartType}: {part.Notes}"));
        if (string.IsNullOrWhiteSpace(auditNotes)) auditNotes = null;
        AddAudit(
            requisition,
            "SubmittedToClient",
            previousStatus,
            requisition.Status,
            auditNotes,
            now,
            offerReference: OfferNumbering.BuildReferenceList(sentResponses));
        AddWorkflowNotifications(
            requisition,
            NotificationTypes.DocumentSubmittedToClient,
            $"تم إرسال الطلب إلى العميل: {requisition.Identifier}",
            $"سُجل إرسال الطلب يدوياً بواسطة الموظف {GetActorDisplayName()}.");
        await _db.SaveChangesAsync();
        await transaction.CommitAsync();

        return Ok(ToDto(requisition, includeHistory: true));
    }

    [HttpPost("{id:int}/record-client-response")]
    [Authorize(Policy = "req:request_submit")]
    public async Task<ActionResult<RequisitionDto>> RecordClientResponse(
        int id,
        [FromBody] RecordClientResponseRequest request)
    {
        if (User.IsInRole(UserRoles.Admin)) return Forbid();
        var requisition = await GetFullRequisitionAsync(id);
        if (requisition is null) return NotFound();
        if (!IsAssignedEmployee(requisition)) return Forbid();
        if (requisition.RequestStatus != nameof(RequestStatus.Active) ||
            requisition.Status != nameof(WorkflowStatus.SentToClient))
            return BadRequest(new { message = "Client responses can only be recorded for active requests sent to the client." });
        if (!OfferWorkflowService.TryParseResponseType(request.ResponseType, out var responseType))
            return BadRequest(new { message = "ResponseType must be Approved, Rejected, ChangesRequested, or DiscountRequested." });
        if (responseType == ClientResponseStatus.DiscountRequested &&
            (!OfferWorkflowService.TryParsePartType(request.PartType, out var discountPartType) ||
             discountPartType != OfferPartType.Financial))
            return BadRequest(new { message = "Discount can only be requested for the financial offer." });
        if (request.ResponseDate == default || request.ResponseDate > DateTime.UtcNow.AddMinutes(5))
            return BadRequest(new { message = "A valid client response date is required." });

        var round = OfferWorkflowService.PendingRound(requisition);
        if (round is null)
            return Conflict(new { message = "There is no pending client response round to update." });

        var now = DateTime.UtcNow;
        var previousStatus = requisition.Status;
        var responseDateUtc = DateTime.SpecifyKind(request.ResponseDate, DateTimeKind.Utc);
        var comments = NormalizeNotes(request.Comments);
        var currentUserId = GetCurrentUserId();
        var transitionedToApprovedByClient = false;

        if (round.Responses.Count > 0)
        {
            if (!OfferWorkflowService.TryParsePartType(request.PartType, out var partType))
                return BadRequest(new { message = "PartType must be Technical or Financial for a per-part client response." });

            var partResponse = round.Responses.FirstOrDefault(response =>
                response.PartType == partType.ToString());
            if (partResponse is null)
                return BadRequest(new { message = "The selected offer part was not sent in the pending round." });
            if (partResponse.Status != nameof(ClientResponseStatus.Pending))
                return Conflict(new { message = "A client response has already been recorded for this offer part." });

            partResponse.Status = responseType.ToString();
            partResponse.ResponseDate = responseDateUtc;
            partResponse.Comments = comments;
            partResponse.RecordedById = currentUserId;
            partResponse.RecordedAt = now;

            round.Status = OfferWorkflowService.AggregateRoundStatus(round.Responses);
            round.ResponseDate = responseDateUtc;
            round.Comments = comments;
            round.RecordedById = currentUserId;

            if (OfferWorkflowService.ShouldStartClientChangesReview(round))
            {
                requisition.Status = nameof(WorkflowStatus.InReview);
                requisition.ReviewType = nameof(RequisitionReviewType.ClientChangesReview);
            }
            else if (round.Responses.All(response =>
                         response.Status != nameof(ClientResponseStatus.Pending)))
            {
                if (OfferWorkflowService.ShouldReturnSeparateToInProgress(requisition, round))
                {
                    requisition.Status = nameof(WorkflowStatus.InProgress);
                    requisition.ReviewType = null;
                }
                else if (requisition.Status == nameof(WorkflowStatus.SentToClient) &&
                         HasBothPartsApproved(requisition))
                {
                    requisition.Status = nameof(WorkflowStatus.ApprovedByClient);
                    requisition.ReviewType = null;
                    transitionedToApprovedByClient = true;
                }
            }

            requisition.OutcomeRecordedAt = responseDateUtc;
            requisition.OutcomeRecordedById = currentUserId;
            requisition.UpdatedAt = now;

            var partAction = $"ClientResponse{responseType}";
            var partNotes = comments is null
                ? $"Client response {responseType} for {partType} was manually recorded by {GetActorDisplayName()}."
                : $"{comments}\n\nClient response {responseType} for {partType} was manually recorded by {GetActorDisplayName()}.";
            AddAudit(
                requisition,
                partAction,
                previousStatus,
                requisition.Status,
                partNotes,
                now,
                requisition.ReviewType);
            if (transitionedToApprovedByClient)
                RecordApprovedByClientTransition(requisition, previousStatus, now);
            else
                AddClientResponseNotification(requisition, responseType);
            await _db.SaveChangesAsync();

            return Ok(ToDto(requisition, includeHistory: true));
        }

        if (!string.IsNullOrWhiteSpace(request.PartType))
            return BadRequest(new { message = "This request has no per-part client response round." });

        round.Status = responseType.ToString();
        round.ResponseDate = responseDateUtc;
        round.Comments = comments;
        round.RecordedById = currentUserId;
        if (responseType is ClientResponseStatus.ChangesRequested or ClientResponseStatus.DiscountRequested)
        {
            requisition.Status = nameof(WorkflowStatus.InReview);
            requisition.ReviewType = nameof(RequisitionReviewType.ClientChangesReview);
        }
        else if (responseType == ClientResponseStatus.Approved &&
                 requisition.Status == nameof(WorkflowStatus.SentToClient) &&
                 HasBothPartsApproved(requisition))
        {
            requisition.Status = nameof(WorkflowStatus.ApprovedByClient);
            requisition.ReviewType = null;
            transitionedToApprovedByClient = true;
        }
        requisition.OutcomeRecordedAt = responseDateUtc;
        requisition.OutcomeRecordedById = currentUserId;
        requisition.UpdatedAt = now;

        var action = $"ClientResponse{responseType}";
        var notes = comments is null
            ? $"Client response {responseType} was manually recorded by {GetActorDisplayName()}."
            : $"{comments}\n\nClient response {responseType} was manually recorded by {GetActorDisplayName()}.";
        AddAudit(
            requisition,
            action,
            previousStatus,
            requisition.Status,
            notes,
            now,
            requisition.ReviewType);
        if (transitionedToApprovedByClient)
            RecordApprovedByClientTransition(requisition, previousStatus, now);
        else
            AddClientResponseNotification(requisition, responseType);
        await _db.SaveChangesAsync();

        return Ok(ToDto(requisition, includeHistory: true));
    }

    [HttpPost("{id:int}/submit-revised-work")]
    [Authorize(Policy = "req:request_submit")]
    public async Task<ActionResult<RequisitionDto>> SubmitRevisedWork(
        int id,
        [FromBody] RequestSubmitRequest request)
    {
        if (User.IsInRole(UserRoles.Admin)) return Forbid();
        var requisition = await GetFullRequisitionAsync(id);
        if (requisition is null) return NotFound();
        if (!IsAssignedEmployee(requisition)) return Forbid();
        if (requisition.RequestStatus != nameof(RequestStatus.Active) ||
            requisition.Status != nameof(WorkflowStatus.InProgress))
            return BadRequest(new { message = "Only active In Progress requests can be submitted for revised-work review." });
        if (!OfferWorkflowService.HasOutstandingRevision(requisition) && requisition.RevisedAt is null)
            return BadRequest(new { message = "Revised-work review is only available after changes have been requested." });

        var now = DateTime.UtcNow;
        var previousStatus = requisition.Status;
        var notes = NormalizeNotes(request.Notes);
        requisition.Status = nameof(WorkflowStatus.InReview);
        requisition.ReviewType = nameof(RequisitionReviewType.RevisedWorkReview);
        requisition.UpdatedAt = now;
        AddAudit(
            requisition,
            "RevisedWorkSubmittedForReview",
            previousStatus,
            requisition.Status,
            notes,
            now,
            requisition.ReviewType);
        AddWorkflowNotifications(
            requisition,
            NotificationTypes.RevisedWorkReviewRequested,
            $"مراجعة العمل المعدل مطلوبة: {requisition.Identifier}",
            notes ?? "Revised work submitted for review.");
        await _db.SaveChangesAsync();

        return Ok(ToDto(requisition, includeHistory: true));
    }

    [HttpPost("{id:int}/complete")]
    [Authorize(Policy = "req:request_submit")]
    public async Task<ActionResult<RequisitionDto>> Complete(int id, [FromBody] RequestSubmitRequest request)
    {
        if (User.IsInRole(UserRoles.Admin)) return Forbid();
        var requisition = await GetFullRequisitionAsync(id);
        if (requisition is null) return NotFound();
        if (!IsAssignedEmployee(requisition)) return Forbid();
        if (requisition.Status is nameof(WorkflowStatus.ApprovedByClient)
            or nameof(WorkflowStatus.UnderSupply)
            or nameof(WorkflowStatus.Supplied))
            return Conflict(new { message = "This request has already moved past client approval. Use the supply workflow instead." });
        if (requisition.RequestStatus != nameof(RequestStatus.Active) ||
            requisition.Status != nameof(WorkflowStatus.SentToClient))
            return BadRequest(new { message = "Only active requests sent to the client can be completed." });
        if (!OfferWorkflowService.CanComplete(requisition, out var dueToRejection))
            return BadRequest(new { message = "Both offer parts must be approved or at least one part must be rejected before completion." });

        var now = DateTime.UtcNow;
        var notes = NormalizeNotes(request.Notes);
        if (!dueToRejection && HasBothPartResponsesApproved(requisition))
        {
            var previousStatus = requisition.Status;
            requisition.Status = nameof(WorkflowStatus.ApprovedByClient);
            requisition.ReviewType = null;
            requisition.UpdatedAt = now;
            RecordApprovedByClientTransition(requisition, previousStatus, now, notes);
            await _db.SaveChangesAsync();

            return Ok(ToDto(requisition, includeHistory: true));
        }

        requisition.RequestStatus = nameof(RequestStatus.Completed);
        requisition.CompletedAt = now;
        requisition.UpdatedAt = now;
        AddAudit(requisition, "RequestCompleted", requisition.Status, requisition.Status, notes, now);
        AddWorkflowNotifications(
            requisition,
            NotificationTypes.RequestCompleted,
            $"اكتملت معالجة الطلب: {requisition.Identifier}",
            notes ?? "Request completed.");
        await _db.SaveChangesAsync();

        return Ok(ToDto(requisition, includeHistory: true));
    }

    [HttpPost("{id:int}/start-supply")]
    [Authorize(Policy = "req:request_submit")]
    public async Task<ActionResult<RequisitionDto>> StartSupply(
        int id,
        [FromBody] RequestSubmitRequest? request = null)
    {
        if (User.IsInRole(UserRoles.Admin)) return Forbid();
        var requisition = await GetFullRequisitionAsync(id);
        if (requisition is null) return NotFound();
        if (!IsAssignedEmployee(requisition)) return Forbid();
        if (requisition.RequestStatus != nameof(RequestStatus.Active) ||
            requisition.Status != nameof(WorkflowStatus.ApprovedByClient))
            return Conflict(new { message = "Supply can only be started for active requests approved by the client." });

        var now = DateTime.UtcNow;
        var notes = NormalizeNotes(request?.Notes);
        var previousStatus = requisition.Status;
        requisition.Status = nameof(WorkflowStatus.UnderSupply);
        requisition.UpdatedAt = now;
        AddAudit(requisition, "SupplyStarted", previousStatus, requisition.Status, notes, now);
        AddWorkflowNotifications(
            requisition,
            NotificationTypes.UnderSupply,
            $"بدأ توريد الطلب: {requisition.Identifier}",
            notes ?? "Supply has started.",
            deterministicDedup: true);
        await _db.SaveChangesAsync();

        return Ok(ToDto(requisition, includeHistory: true));
    }

    [HttpPost("{id:int}/confirm-supply")]
    [Authorize(Policy = "req:request_submit")]
    public async Task<ActionResult<RequisitionDto>> ConfirmSupply(
        int id,
        [FromBody] RequestSubmitRequest? request = null)
    {
        if (User.IsInRole(UserRoles.Admin)) return Forbid();
        var requisition = await GetFullRequisitionAsync(id);
        if (requisition is null) return NotFound();
        if (!IsAssignedEmployee(requisition)) return Forbid();
        if (requisition.Status == nameof(WorkflowStatus.Supplied))
            return Ok(ToDto(requisition, includeHistory: true));
        if (requisition.RequestStatus != nameof(RequestStatus.Active) ||
            requisition.Status != nameof(WorkflowStatus.UnderSupply))
            return Conflict(new { message = "Supply can only be confirmed while the request is under supply." });

        var now = DateTime.UtcNow;
        var notes = NormalizeNotes(request?.Notes);
        var previousStatus = requisition.Status;
        requisition.Status = nameof(WorkflowStatus.Supplied);
        requisition.RequestStatus = nameof(RequestStatus.Completed);
        requisition.CompletedAt = now;
        requisition.UpdatedAt = now;
        AddAudit(requisition, "SupplyConfirmed", previousStatus, requisition.Status, notes, now);
        AddWorkflowNotifications(
            requisition,
            NotificationTypes.Supplied,
            $"تم توريد الطلب: {requisition.Identifier}",
            notes ?? "Supply has been confirmed.",
            deterministicDedup: true);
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
        if (!User.IsInRole(UserRoles.Manager) || !IsResponsibleManager(requisition)) return Forbid();
        if (requisition.RequestStatus != nameof(RequestStatus.Active))
            return BadRequest(new { message = "Only active requests can be cancelled." });
        if (string.IsNullOrWhiteSpace(request.Notes))
            return BadRequest(new { message = "A cancellation reason is required." });

        var now = DateTime.UtcNow;
        requisition.RequestStatus = nameof(RequestStatus.Cancelled);
        requisition.CancelledAt = now;
        requisition.ReviewType = null;
        requisition.UpdatedAt = now;
        AddAudit(requisition, "RequestCancelled", requisition.Status, requisition.Status, request.Notes.Trim(), now);
        AddWorkflowNotifications(
            requisition,
            NotificationTypes.RequestCancelled,
            $"أُلغي الطلب: {requisition.Identifier}",
            request.Notes.Trim());
        await _db.SaveChangesAsync();

        return Ok(ToDto(requisition));
    }

    [HttpPut("{id:int}")]
    [Authorize(Policy = "req:edit")]
    public async Task<ActionResult<RequisitionDto>> Update(int id, [FromBody] UpdateRequisitionRequest request)
    {
        if (User.IsInRole(UserRoles.Admin)) return Forbid();
        var requisition = await GetFullRequisitionAsync(id);
        if (requisition is null) return NotFound();
        if (!IsAssignedEmployee(requisition) && !CanManageRequisition(requisition)) return Forbid();
        if (requisition.RequestStatus != nameof(RequestStatus.Active) ||
            requisition.Status is not (nameof(WorkflowStatus.Draft) or nameof(WorkflowStatus.InProgress)))
            return BadRequest(new { message = "Only active Draft or In Progress requests can be edited." });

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
        var previousStatus = requisition.Status;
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
            previousStatus,
            requisition.Status,
            oldIdentifier != requisition.Identifier
                ? $"تم تعديل بيانات الطلب — تغيّر المعرف من {oldIdentifier} إلى {requisition.Identifier}"
                : "تم تعديل بيانات الطلب",
            now);
        await _db.SaveChangesAsync();
        requisition.Client = client;
        return Ok(ToDto(requisition));
    }

    [Authorize(Policy = "req:delete")]
    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id)
    {
        if (User.IsInRole(UserRoles.Admin)) return Forbid();
        var requisition = await _db.PurchaseRequisitions
            .Include(r => r.Attachments)
            .FirstOrDefaultAsync(r => r.Id == id);
        if (requisition is null) return NotFound();
        if (!IsAssignedEmployee(requisition) && !CanManageRequisition(requisition)) return Forbid();
        if (requisition.Status != nameof(WorkflowStatus.Draft) ||
            requisition.RequestStatus != nameof(RequestStatus.Active))
            return BadRequest(new { message = "Only active Draft requests can be deleted." });

        var storageKeys = requisition.Attachments
            .Select(a => AttachmentStorageKeys.For(id, a.StoredFileName))
            .ToList();
        _db.PurchaseRequisitions.Remove(requisition);
        await _db.SaveChangesAsync();

        foreach (var storageKey in storageKeys)
        {
            try
            {
                await _storage.DeleteAsync(storageKey, CancellationToken.None);
            }
            catch (Exception exception)
            {
                _logger.LogError(
                    exception,
                    "Failed to delete storage object {StorageKey} for deleted requisition {RequisitionId}",
                    storageKey,
                    id);
            }
        }

        return NoContent();
    }

    private static IQueryable<PurchaseRequisition> ApplySearch(
        IQueryable<PurchaseRequisition> query,
        string search)
    {
        var term = search.Trim();
        var offerTerm = term;
        int? offerRevision = null;
        const string revisionMarker = " rev. ";
        var revisionIndex = term.IndexOf(revisionMarker, StringComparison.OrdinalIgnoreCase);
        if (revisionIndex > 0 &&
            int.TryParse(term[(revisionIndex + revisionMarker.Length)..].Trim(), out var revision))
        {
            offerTerm = term[..revisionIndex].Trim();
            offerRevision = revision;
        }
        var offerTermLower = offerTerm.ToLower();

        return query.Where(r =>
            r.Identifier.Contains(term) ||
            r.ExternalRef.Contains(term) ||
            r.Title.Contains(term) ||
            r.Client!.Name.Contains(term) ||
            r.Client.CompanyName.Contains(term) ||
            r.ClientResponses.Any(round => round.Responses.Any(part =>
                part.OfferNumber != null &&
                part.OfferNumber.ToLower().Contains(offerTermLower) &&
                (!offerRevision.HasValue || part.OfferRevision == offerRevision.Value))));
    }

    private static List<string> ParseFilter(string value) =>
        value.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(item => item.Trim())
            .ToList();

    private Task<PurchaseRequisition?> GetFullRequisitionAsync(int id) =>
        _db.PurchaseRequisitions
            .Include(r => r.Client)
            .Include(r => r.CreatedBy)
            .Include(r => r.AuditLogs).ThenInclude(a => a.ActorUser)
            .Include(r => r.Attachments)
            .Include(r => r.ClientResponses).ThenInclude(response => response.SubmittedBy)
            .Include(r => r.ClientResponses).ThenInclude(response => response.RecordedBy)
            .Include(r => r.ClientResponses).ThenInclude(response => response.Attachments)
            .Include(r => r.ClientResponses).ThenInclude(response => response.Responses)
                .ThenInclude(partResponse => partResponse.RecordedBy)
            .FirstOrDefaultAsync(r => r.Id == id);

    private static string? NormalizeNotes(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private static bool CanEditOfferDraft(PurchaseRequisition requisition, OfferPartType partType)
    {
        if (requisition.RequestStatus != nameof(RequestStatus.Active) ||
            requisition.Status != nameof(WorkflowStatus.InProgress))
            return false;
        if (requisition.RevisedAt is not null || OfferWorkflowService.HasOutstandingRevision(requisition))
            return false;
        if (requisition.ClientResponses.Count == 0)
            return requisition.SubmittedAt is null;

        return partType == OfferPartType.Financial &&
               OfferWorkflowService.IsSeparate(requisition) &&
               OfferWorkflowService.CanSendFinancialSeparately(requisition);
    }

    private async Task<OfferWorkspaceDto> BuildOfferWorkspaceAsync(PurchaseRequisition requisition)
    {
        var draftEntities = await _db.OfferDrafts
            .AsNoTracking()
            .Where(draft => draft.RequisitionId == requisition.Id)
            .ToListAsync();
        var drafts = draftEntities
            .OrderBy(draft => draft.PartType == nameof(OfferPartType.Technical) ? 0 : 1)
            .ThenBy(draft => draft.Id)
            .Select(draft => new OfferDraftDto(draft.Id, draft.RequisitionId, draft.PartType, draft.Notes))
            .ToList();

        var offerYear = requisition.OfferSequenceYear;
        var offerSequence = requisition.OfferSequenceValue;
        if (!offerYear.HasValue || !offerSequence.HasValue)
        {
            offerYear = DateTime.UtcNow.Year;
            var currentValue = await _db.OfferSequences
                .AsNoTracking()
                .Where(sequence => sequence.Year == offerYear.Value)
                .Select(sequence => (int?)sequence.CurrentValue)
                .FirstOrDefaultAsync();
            var nextValue = (currentValue ?? 0) + 1;
            offerSequence = nextValue <= OfferNumbering.MaxSequence ? nextValue : (int?)null;
        }

        string? expectedTechnicalNumber = null;
        string? expectedFinancialNumber = null;
        if (offerYear.HasValue && offerSequence.HasValue)
        {
            expectedTechnicalNumber = OfferNumbering.BuildNumber(
                OfferPartType.Technical,
                offerYear.Value,
                offerSequence.Value);
            expectedFinancialNumber = OfferNumbering.BuildNumber(
                OfferPartType.Financial,
                offerYear.Value,
                offerSequence.Value);
        }

        return new OfferWorkspaceDto(drafts, expectedTechnicalNumber, expectedFinancialNumber);
    }

    private static bool HasBothPartResponsesApproved(PurchaseRequisition requisition)
    {
        var latestParts = OfferWorkflowService.LatestPartResponses(requisition);
        var technicalApproved = latestParts.Any(response =>
            response.PartType == nameof(OfferPartType.Technical) &&
            response.Status == nameof(ClientResponseStatus.Approved));
        var financialApproved = latestParts.Any(response =>
            response.PartType == nameof(OfferPartType.Financial) &&
            response.Status == nameof(ClientResponseStatus.Approved));
        return technicalApproved && financialApproved;
    }

    private static bool HasBothPartsApproved(PurchaseRequisition requisition)
    {
        var latestParts = OfferWorkflowService.LatestPartResponses(requisition);
        if (latestParts.Count > 0)
            return HasBothPartResponsesApproved(requisition);
        return OfferWorkflowService.LatestRound(requisition)?.Status ==
               nameof(ClientResponseStatus.Approved);
    }

    private void RecordApprovedByClientTransition(
        PurchaseRequisition requisition,
        string? previousStatus,
        DateTime now,
        string? notes = null)
    {
        AddAudit(
            requisition,
            "ApprovedByClient",
            previousStatus,
            requisition.Status,
            notes ?? "Both offer parts were approved by the client.",
            now,
            requisition.ReviewType);
        AddWorkflowNotifications(
            requisition,
            NotificationTypes.ApprovedByClient,
            $"اعتمد العميل الطلب: {requisition.Identifier}",
            "وافق العميل على العرض. يمكن الآن بدء التوريد.",
            deterministicDedup: true);
    }

    private void AddClientResponseNotification(
        PurchaseRequisition requisition,
        ClientResponseStatus responseType)
    {
        var notificationType = responseType switch
        {
            ClientResponseStatus.Approved => NotificationTypes.ClientApprovalRecorded,
            ClientResponseStatus.Rejected => NotificationTypes.ClientRejectionRecorded,
            ClientResponseStatus.ChangesRequested or ClientResponseStatus.DiscountRequested
                => NotificationTypes.ClientChangesRequested,
            _ => throw new InvalidOperationException("Unsupported client response."),
        };
        AddWorkflowNotifications(
            requisition,
            notificationType,
            $"تم تسجيل رد العميل: {requisition.Identifier}",
            $"تم تسجيل الرد «{responseType}» يدوياً بواسطة الموظف {GetActorDisplayName()}.");
    }

    private Task<List<ClientPartResponse>> CreatePendingResponseRoundAsync(
        PurchaseRequisition requisition,
        DateTime now,
        int? submittedById = null) =>
        CreatePendingResponseRoundAsync(requisition, now, null, submittedById);

    private async Task<List<ClientPartResponse>> CreatePendingResponseRoundAsync(
        PurchaseRequisition requisition,
        DateTime now,
        IEnumerable<(OfferPartType PartType, string? Notes)>? parts,
        int? submittedById = null)
    {
        requisition.SubmittedAt = now;
        requisition.SubmittedById = submittedById ?? GetCurrentUserId();
        var round = new ClientResponseRound
        {
            RequisitionId = requisition.Id,
            Status = nameof(ClientResponseStatus.Pending),
            SubmittedAt = now,
            SubmittedById = requisition.SubmittedById,
        };

        var sentResponses = new List<ClientPartResponse>();
        var partList = parts?.ToList();
        if (partList is { Count: > 0 })
        {
            var offerYear = requisition.OfferSequenceYear;
            var offerSequence = requisition.OfferSequenceValue;
            var hasOfferNumber = offerYear.HasValue && offerSequence.HasValue;

            foreach (var (partType, notes) in partList)
            {
                var partName = partType.ToString();
                var priorRevisions = requisition.ClientResponses
                    .SelectMany(existingRound => existingRound.Responses)
                    .Where(response => response.PartType == partName)
                    .Select(response => response.OfferRevision ?? 0)
                    .ToList();
                var priorCount = requisition.ClientResponses
                    .SelectMany(existingRound => existingRound.Responses)
                    .Count(response => response.PartType == partName);
                var nextRevision = priorCount == 0
                    ? 0
                    : Math.Max(
                        priorCount,
                        priorRevisions.Max() + 1);

                var partResponse = new ClientPartResponse
                {
                    PartType = partName,
                    Status = nameof(ClientResponseStatus.Pending),
                    SubmissionNotes = notes,
                    OfferNumber = hasOfferNumber
                        ? OfferNumbering.BuildNumber(partType, offerYear!.Value, offerSequence!.Value)
                        : null,
                    OfferRevision = nextRevision,
                };
                round.Responses.Add(partResponse);
                sentResponses.Add(partResponse);
            }
        }
        _db.ClientResponseRounds.Add(round);
        if (!requisition.ClientResponses.Contains(round))
            requisition.ClientResponses.Add(round);
        return sentResponses;
    }

    private void AddAudit(
        PurchaseRequisition requisition,
        string action,
        string? statusFrom,
        string? statusTo,
        string? notes,
        DateTime createdAt,
        string? reviewType = null,
        string? offerReference = null)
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
            OfferReference = offerReference,
            ActorUserId = actorUserId > 0 ? actorUserId : null,
            CreatedAt = createdAt,
        });
    }

    private void AddWorkflowNotifications(
        PurchaseRequisition requisition,
        string type,
        string title,
        string message,
        bool deterministicDedup = false)
    {
        if (!_notificationsEnabled) return;

        var recipientIds = new HashSet<int>();
        if (requisition.CreatedById is > 0) recipientIds.Add(requisition.CreatedById.Value);
        if (requisition.CreatedBy?.ManagerId is > 0) recipientIds.Add(requisition.CreatedBy.ManagerId.Value);
        if (recipientIds.Count == 0)
        {
            var dedupKey = deterministicDedup ? $"{type}:{requisition.Id}:" : null;
            AddNotification(requisition, type, title, message, null, dedupKey);
            return;
        }

        foreach (var recipientId in recipientIds)
        {
            var dedupKey = deterministicDedup ? $"{type}:{requisition.Id}:{recipientId}" : null;
            AddNotification(requisition, type, title, message, recipientId, dedupKey);
        }
    }

    private void AddNotification(
        PurchaseRequisition requisition,
        string type,
        string title,
        string message,
        int? recipientUserId,
        string? dedupKey = null)
    {
        var key = dedupKey ?? $"{type}:{requisition.Id}:{recipientUserId}:{Guid.NewGuid():N}";
        if (dedupKey is not null &&
            (_db.Notifications.Local.Any(n => n.DedupKey == key) ||
             _db.Notifications.Any(n => n.DedupKey == key)))
            return;

        _db.Notifications.Add(new Notification
        {
            RequisitionId = requisition.Id,
            RecipientUserId = recipientUserId,
            Type = type,
            Title = title,
            Message = message,
            DedupKey = key,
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

    private int GetCurrentUserId()
    {
        var idClaim = User.FindFirstValue(ClaimTypes.NameIdentifier);
        return int.TryParse(idClaim, out var id) ? id : 0;
    }

    private string GetActorDisplayName() =>
        User.FindFirstValue("display_name") ??
        User.FindFirstValue(ClaimTypes.Name) ??
        "الموظف";

    private static RequisitionDto ToDto(PurchaseRequisition requisition, bool includeHistory = false) => new(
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
        requisition.Status,
        requisition.ReviewType,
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
                    log.ActorUser?.DisplayName,
                    log.OfferReference))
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
        includeHistory
            ? requisition.ClientResponses.OrderBy(response => response.SubmittedAt)
                .Select(response => new ClientResponseRoundDto(
                    response.Id,
                    response.Status,
                    response.SubmittedAt,
                    response.SubmittedById,
                    response.SubmittedBy?.DisplayName,
                    response.ResponseDate,
                    response.Comments,
                    response.RecordedById,
                    response.RecordedBy?.DisplayName,
                    response.Attachments.OrderBy(a => a.UploadedAt).Select(ToAttachmentDto).ToList(),
                    response.Responses.OrderBy(partResponse => partResponse.Id)
                        .Select(partResponse => new ClientPartResponseDto(
                            partResponse.Id,
                            partResponse.ClientResponseRoundId,
                            partResponse.PartType,
                            partResponse.Status,
                            partResponse.SubmissionNotes,
                            partResponse.ResponseDate,
                            partResponse.Comments,
                            partResponse.RecordedById,
                            partResponse.RecordedBy?.DisplayName,
                            partResponse.RecordedAt,
                            partResponse.OfferNumber,
                            partResponse.OfferRevision))
                        .ToList()))
                .ToList()
            : null,
        requisition.CompletedAt,
        requisition.CancelledAt,
        requisition.UpdatedAt,
        requisition.OfferType);

    private static AttachmentDto ToAttachmentDto(RequisitionAttachment attachment) => new(
        attachment.Id,
        attachment.RequisitionId,
        attachment.FileName,
        attachment.ContentType,
        attachment.SizeBytes,
        attachment.UploadedAt,
        attachment.ClientResponseRoundId,
        attachment.PartType);
}
