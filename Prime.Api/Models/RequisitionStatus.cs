namespace Prime.Api.Models;

public enum RequestStatus
{
    Active,
    Completed,
    Cancelled,
    Archived
}

public enum WorkflowStatus
{
    Draft,
    InReview,
    InProgress,
    SentToClient,
    ApprovedByClient,
    UnderSupply,
    Supplied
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