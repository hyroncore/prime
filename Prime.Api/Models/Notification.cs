namespace Prime.Api.Models;

public class Notification
{
    public int Id { get; set; }

    public int? RequisitionId { get; set; }

    public PurchaseRequisition? Requisition { get; set; }

    public int? RecipientUserId { get; set; }

    public AppUser? RecipientUser { get; set; }

    public string Type { get; set; } = string.Empty;

    public string Title { get; set; } = string.Empty;

    public string Message { get; set; } = string.Empty;

    public string DedupKey { get; set; } = string.Empty;

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public DateTime? ReadAt { get; set; }

    public DateTime? DismissedAt { get; set; }
}

public static class NotificationTypes
{
    public const string DueSoon = "DueSoon";
    public const string Overdue = "Overdue";
    public const string SubmittedFollowUp = "SubmittedFollowUp";
    public const string ManagerInputRequested = "ManagerInputRequested";
    public const string ManagerReviewRequested = "ManagerReviewRequested";
    public const string ManagerReviewAccepted = "ManagerReviewAccepted";
    public const string InternalApprovalRequested = "InternalApprovalRequested";
    public const string InternalApprovalGranted = "InternalApprovalGranted";
    public const string RequisitionRevisionRequested = "RequisitionRevisionRequested";
    public const string InitialReviewRequested = "InitialReviewRequested";
    public const string ReviewApproved = "ReviewApproved";
    public const string RevisedWorkReviewRequested = "RevisedWorkReviewRequested";
    public const string DocumentSubmittedToClient = "DocumentSubmittedToClient";
    public const string DocumentResubmittedToClient = "DocumentResubmittedToClient";
    public const string ClientApprovalRecorded = "ClientApprovalRecorded";
    public const string ClientRejectionRecorded = "ClientRejectionRecorded";
    public const string ClientChangesRequested = "ClientChangesRequested";
    public const string ApprovedByClient = "ApprovedByClient";
    public const string UnderSupply = "UnderSupply";
    public const string Supplied = "Supplied";
    public const string RequestCompleted = "RequestCompleted";
    public const string RequestCancelled = "RequestCancelled";
    public const string RequestArchived = "RequestArchived";
}