using Prime.Api.Models;
using Prime.Api.Services;

namespace Prime.Api.Tests;

public class NotificationRulesTests
{
    private static PurchaseRequisition Req(DateTime dueDate, int id = 1) => new()
    {
        Id = id,
        Identifier = $"S-03-{id:D5}",
        ExternalRef = "SL75-2026",
        ClientId = 1,
        SectorCode = "03",
        Title = "توريد قطع غيار",
        RequestStatus = nameof(RequestStatus.Active),
        DueDate = DateTime.SpecifyKind(dueDate.Date, DateTimeKind.Utc),
        Parts =
        {
            new OfferPart
            {
                PartType = nameof(OfferPartType.Technical),
                Versions = { new OfferPartVersion { VersionNumber = 1 } },
            },
            new OfferPart
            {
                PartType = nameof(OfferPartType.Financial),
                Versions = { new OfferPartVersion { VersionNumber = 1 } },
            },
        },
    };

    private static PurchaseRequisition InReviewReq(DateTime dueDate, int id = 1)
    {
        var req = Req(dueDate, id);
        req.Parts[0].Versions[0].WorkflowStatus = nameof(OfferVersionStatus.InReview);
        return req;
    }

    private static PurchaseRequisition WaitingForClientReq(DateTime dueDate, int id = 1)
    {
        var req = Req(dueDate, id);
        req.OfferMode = nameof(OfferMode.Split);
        var version = req.Parts[0].Versions[0];
        version.WorkflowStatus = nameof(OfferVersionStatus.Approved);
        var round = new ClientResponseRound
        {
            Id = 1,
            RequisitionId = id,
            SubmittedAt = DateTime.UtcNow.AddDays(-1),
        };
        var response = new ClientPartResponse
        {
            Id = 1,
            ClientResponseRound = round,
            ClientResponseRoundId = round.Id,
            OfferPartVersion = version,
            Status = nameof(ClientResponseStatus.Pending),
        };
        version.ClientResponses.Add(response);
        req.ClientResponseRounds.Add(round);
        return req;
    }

    private static readonly DateTime Now = new(2026, 8, 16, 10, 0, 0, DateTimeKind.Utc);

    [Fact]
    public void Overdue_WhenDueDayPassed()
    {
        var req = Req(new DateTime(2026, 8, 14, 0, 0, 0, DateTimeKind.Utc));

        var result = NotificationRules.Evaluate(req, null, Now, 7, 30, 7);

        var candidate = Assert.Single(result);
        Assert.Equal(NotificationTypes.Overdue, candidate.Type);
        Assert.Contains("متأخر", candidate.Title);
        Assert.StartsWith($"REQ:{req.Id}:OVERDUE:", candidate.DedupKey);
    }

    [Fact]
    public void DueToday_IsNotOverdue_AndIsDueSoon()
    {
        var req = Req(Now.Date);

        var result = NotificationRules.Evaluate(req, null, Now, 7, 30, 7);

        var candidate = Assert.Single(result);
        Assert.Equal(NotificationTypes.DueSoon, candidate.Type);
        Assert.Contains("اليوم", candidate.Title);
    }

    [Fact]
    public void DueSoon_WithinWindow()
    {
        var req = InReviewReq(Now.Date.AddDays(7));

        var result = NotificationRules.Evaluate(req, null, Now, 7, 30, 7);

        var candidate = Assert.Single(result);
        Assert.Equal(NotificationTypes.DueSoon, candidate.Type);
        Assert.Contains("7", candidate.Title);
    }

    [Fact]
    public void NoNotification_OutsideWindow()
    {
        var req = Req(Now.Date.AddDays(10));

        var result = NotificationRules.Evaluate(req, null, Now, 7, 30, 7);

        Assert.Empty(result);
    }

    [Fact]
    public void ClosedStatus_ProducesNothing()
    {
        var req = WaitingForClientReq(Now.Date.AddDays(-30));
        req.RequestStatus = nameof(RequestStatus.Completed);
        req.EndReason = nameof(RequestEndReason.Completed);

        var result = NotificationRules.Evaluate(req, null, Now, 7, 30, 7);

        Assert.Empty(result);
    }

    [Fact]
    public void SubmittedFollowUp_At30Days()
    {
        var req = WaitingForClientReq(Now.Date.AddDays(10));
        var submittedAt = Now.Date.AddDays(-30);

        var result = NotificationRules.Evaluate(req, submittedAt, Now, 7, 30, 7);

        var candidate = Assert.Single(result);
        Assert.Equal(NotificationTypes.SubmittedFollowUp, candidate.Type);
        Assert.Equal($"REQ:{req.Id}:FOLLOWUP:0", candidate.DedupKey);
    }

    [Fact]
    public void SubmittedFollowUp_RepeatsWeekly()
    {
        var req = WaitingForClientReq(Now.Date.AddDays(10));
        var submittedAt = Now.Date.AddDays(-37);

        var result = NotificationRules.Evaluate(req, submittedAt, Now, 7, 30, 7);

        var candidate = Assert.Single(result);
        Assert.Equal($"REQ:{req.Id}:FOLLOWUP:1", candidate.DedupKey);
    }

    [Fact]
    public void SubmittedFollowUp_NotYetDue()
    {
        var req = WaitingForClientReq(Now.Date.AddDays(10));
        var submittedAt = Now.Date.AddDays(-20);

        var result = NotificationRules.Evaluate(req, submittedAt, Now, 7, 30, 7);

        Assert.Empty(result);
    }
}
