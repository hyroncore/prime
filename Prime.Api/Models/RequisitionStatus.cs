namespace Prime.Api.Models;

public enum RequestStatus
{
    Active,
    Completed,
    Cancelled
}

public enum RequestEndReason
{
    Completed,
    ManagerCancelled,
    ClientRejected
}

public enum OfferMode
{
    Combined,
    Split
}

public enum OfferPartType
{
    Technical,
    Financial
}

public enum OfferVersionStatus
{
    Draft,
    InReview,
    Approved,
    ChangesRequested,
    NeedsReview
}

public enum ClientResponseStatus
{
    Pending,
    Approved,
    ChangesRequested,
    DiscountRequested,
    Rejected,
    Superseded
}

public enum OfferListStatus
{
    ClientRejected,
    Cancelled,
    Completed,
    NeedsFinancialReview,
    InManagerReview,
    WaitingForEmployee,
    ReadyToSend,
    WaitingForClient,
    Processing
}

public static class OfferReviewReasons
{
    public const string Initial = "Initial";
    public const string ClientChanges = "ClientChanges";
    public const string DiscountRequested = "DiscountRequested";
    public const string RevisedWork = "RevisedWork";
    public const string TechnicalChange = "TechnicalChange";
    public const string FinancialRevision = "FinancialRevision";
}
