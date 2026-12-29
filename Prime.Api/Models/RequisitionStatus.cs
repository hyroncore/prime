namespace Prime.Api.Models;

public enum RequestStatus
{
    Active,
    Completed,
    Cancelled
}

public enum WorkflowStatus
{
    Draft,
    InReview,
    InProgress,
    SentToClient,
    Archived
}

public enum RequisitionReviewType
{
    InitialReview,
    ClientChangesReview,
    RevisedWorkReview
}

public enum OfferType
{
    Combined,
    Separate
}

public enum OfferPartType
{
    Technical,
    Financial
}

public enum ClientResponseStatus
{
    Pending,
    Approved,
    Rejected,
    ChangesRequested,
    DiscountRequested
}