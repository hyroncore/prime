using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Http;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Prime.Api.Controllers;
using Prime.Api.Data;
using Prime.Api.DTOs;
using Prime.Api.Models;
using Prime.Api.Services;
using System.Security.Claims;

namespace Prime.Api.Tests;

public class NotificationsTests : IDisposable
{
    private readonly SqliteConnection _connection;
    private readonly PrimeDbContext _db;
    private readonly NotificationsController _controller;

    private static readonly DateTime Now = new(2026, 8, 16, 10, 0, 0, DateTimeKind.Utc);

    public NotificationsTests()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        _connection.Open();
        var options = new DbContextOptionsBuilder<PrimeDbContext>()
            .UseSqlite(_connection)
            .Options;
        _db = new PrimeDbContext(options);
        _db.Database.EnsureCreated();
        _controller = new NotificationsController(_db);
        SetRole(UserRoles.Admin, 1);
    }

    public void Dispose()
    {
        _db.Dispose();
        _connection.Dispose();
    }

    private async Task<PurchaseRequisition> SeedOpenRequisitionAsync(
        DateTime? dueDate = null,
        int sequence = 1)
    {
        var client = new Client
        {
            Name = $"عميل اختبار {sequence}",
            CompanyName = "جهة اختبار",
        };
        _db.Clients.Add(client);
        await _db.SaveChangesAsync();

        var requisition = new PurchaseRequisition
        {
            Identifier = $"LB-03-000{sequence}",
            ExternalRef = $"SL75-2026-{sequence}",
            ClientId = client.Id,
            SectorCode = "03",
            Title = "توريد قطع غيار",
            RequestStatus = nameof(RequestStatus.Active),
            DueDate = dueDate ?? DateTime.SpecifyKind(Now.Date.AddDays(1), DateTimeKind.Utc),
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
        _db.PurchaseRequisitions.Add(requisition);
        await _db.SaveChangesAsync();
        return requisition;
    }

    private async Task<PurchaseRequisition> SeedOwnerRequisitionAsync()
    {
        if (!await _db.Users.AnyAsync(user => user.Id == 1))
        {
            _db.Users.Add(new AppUser
            {
                Id = 1,
                Username = "owner",
                DisplayName = "Owner",
                Role = UserRoles.User,
                PasswordHash = "dummy",
                IsActive = true,
                CreatedAt = Now,
            });
        }
        var requisition = await SeedOpenRequisitionAsync(Now.Date.AddDays(-1));
        requisition.CreatedById = 1;
        await _db.SaveChangesAsync();
        SetRole(UserRoles.User, 1);
        return requisition;
    }

    private static NotificationsListDto List(ActionResult<NotificationsListDto> result)
    {
        var objectResult = Assert.IsAssignableFrom<ObjectResult>(result.Result);
        return Assert.IsType<NotificationsListDto>(objectResult.Value);
    }

    [Fact]
    public async Task Engine_CreatesOverdue_AndIsIdempotent()
    {
        var req = await SeedOpenRequisitionAsync(Now.Date.AddDays(-1));
        var engine = new NotificationEngine(7, 30, 7);

        await engine.RunAsync(_db, Now);
        var first = await _db.Notifications.ToListAsync();

        var notification = Assert.Single(first);
        Assert.Equal(NotificationTypes.Overdue, notification.Type);
        Assert.Equal(req.Id, notification.RequisitionId);
        Assert.Null(notification.ReadAt);

        await engine.RunAsync(_db, Now);
        Assert.Single(await _db.Notifications.ToListAsync());
    }

    [Fact]
    public async Task Engine_Autoreads_WhenRequisitionClosed()
    {
        await SeedOpenRequisitionAsync(Now.Date.AddDays(-1));
        var engine = new NotificationEngine(7, 30, 7);
        await engine.RunAsync(_db, Now);

        var req = await _db.PurchaseRequisitions.SingleAsync();
        req.RequestStatus = nameof(RequestStatus.Completed);
        await _db.SaveChangesAsync();

        await engine.RunAsync(_db, Now.AddDays(1));

        var notification = await _db.Notifications.AsNoTracking().SingleAsync();
        Assert.NotNull(notification.ReadAt);
    }

    [Fact]
    public async Task Engine_SubmittedFollowUp_After30Days()
    {
        var req = await SeedOpenRequisitionAsync();
        req.OfferMode = nameof(OfferMode.Split);
        var version = req.Parts[0].Versions[0];
        version.WorkflowStatus = nameof(OfferVersionStatus.Approved);
        var round = new ClientResponseRound
        {
            RequisitionId = req.Id,
            SubmittedAt = Now.Date.AddDays(-30),
        };
        _db.ClientResponseRounds.Add(round);
        await _db.SaveChangesAsync();
        _db.ClientPartResponses.Add(new ClientPartResponse
        {
            ClientResponseRoundId = round.Id,
            OfferPartVersionId = version.Id,
            Status = nameof(ClientResponseStatus.Pending),
        });
        _db.RequisitionAuditLogs.Add(new RequisitionAuditLog
        {
            RequisitionId = req.Id,
            Action = "SubmittedToClient",
            StatusTo = nameof(OfferMode.Split),
            CreatedAt = Now.Date.AddDays(-30)
        });
        await _db.SaveChangesAsync();

        var engine = new NotificationEngine(7, 30, 7);
        await engine.RunAsync(_db, Now);

        var notification = Assert.Single(await _db.Notifications.ToListAsync());
        Assert.Equal(NotificationTypes.SubmittedFollowUp, notification.Type);
    }

    [Fact]
    public async Task List_ReturnsUnreadCount()
    {
        await SeedOwnerRequisitionAsync();
        var engine = new NotificationEngine(7, 30, 7);
        await engine.RunAsync(_db, Now);

        var result = await _controller.List(limit: 50, unreadOnly: false);

        var list = List(result);
        var notification = Assert.Single(list.Items);
        Assert.Equal(1, list.UnreadCount);
        Assert.Equal("LB-03-0001", notification.Identifier);
        Assert.Null(notification.ReadAt);
    }

    [Fact]
    public async Task MarkRead_DecrementsUnread()
    {
        await SeedOwnerRequisitionAsync();
        var engine = new NotificationEngine(7, 30, 7);
        await engine.RunAsync(_db, Now);

        var id = (await _db.Notifications.SingleAsync()).Id;

        var result = await _controller.MarkRead(id);
        Assert.IsType<NoContentResult>(result);

        var list = List(await _controller.List(limit: 50, unreadOnly: false));
        Assert.Equal(0, list.UnreadCount);
        Assert.NotNull(list.Items.Single().ReadAt);
    }

    [Fact]
    public async Task ReadAll_MarksEverythingRead()
    {
        await SeedOwnerRequisitionAsync();
        var engine = new NotificationEngine(7, 30, 7);
        await engine.RunAsync(_db, Now);

        var result = await _controller.MarkAllRead();
        Assert.IsType<NoContentResult>(result);

        var list = List(await _controller.List(limit: 50, unreadOnly: false));
        Assert.Equal(0, list.UnreadCount);
        Assert.Empty(list.Items.Where(n => n.ReadAt == null));
    }

    [Fact]
    public async Task ManagerInputRequests_AreOnlyVisibleAndReadableByManagers()
    {
        var manager = new AppUser
        {
            Id = 3,
            Username = "manager",
            DisplayName = "Manager",
            Role = UserRoles.Manager,
            PasswordHash = "dummy",
            IsActive = true,
            CreatedAt = Now,
        };
        var requester = new AppUser
        {
            Id = 4,
            Username = "requester",
            DisplayName = "Requester",
            Role = UserRoles.User,
            PasswordHash = "dummy",
            IsActive = true,
            ManagerId = manager.Id,
            CreatedAt = Now,
        };
        _db.Users.AddRange(manager, requester);
        var requisition = await SeedOpenRequisitionAsync();
        requisition.CreatedById = requester.Id;
        _db.Notifications.AddRange(
            new Notification
            {
                RequisitionId = requisition.Id,
                Type = NotificationTypes.ManagerInputRequested,
                Title = "طلب مراجعة المدير",
                Message = "يرجى مراجعة السعر",
                DedupKey = "manager-input:1:event",
                CreatedAt = Now,
            },
            new Notification
            {
                Type = NotificationTypes.Overdue,
                Title = "طلب متأخر",
                Message = "تجاوز موعد الاستحقاق",
                DedupKey = "overdue:2:event",
                CreatedAt = Now.AddMinutes(-1),
            });
        await _db.SaveChangesAsync();

        SetRole(UserRoles.User, requester.Id);
        var userList = List(await _controller.List());
        Assert.Equal(0, userList.UnreadCount);
        Assert.DoesNotContain(userList.Items, n => n.Type == NotificationTypes.ManagerInputRequested);
        Assert.DoesNotContain(userList.Items, n => n.Type == NotificationTypes.Overdue);

        var managerRequest = await _db.Notifications.SingleAsync(
            n => n.Type == NotificationTypes.ManagerInputRequested);
        Assert.IsType<ForbidResult>(await _controller.MarkRead(managerRequest.Id));
        await _controller.MarkAllRead();
        Assert.Null(managerRequest.ReadAt);

        SetRole(UserRoles.Manager, manager.Id);
        var managerList = List(await _controller.List());
        Assert.Equal(1, managerList.UnreadCount);
        Assert.Contains(managerList.Items, n => n.Type == NotificationTypes.ManagerInputRequested);
        Assert.IsType<NoContentResult>(await _controller.MarkRead(managerRequest.Id));
    }

    [Fact]
    public async Task ReminderNotifications_AreScopedToOwnerManagerAndAdmin()
    {
        var managerA = new AppUser
        {
            Id = 3,
            Username = "manager-a",
            DisplayName = "Manager A",
            Role = UserRoles.Manager,
            PasswordHash = "dummy",
            IsActive = true,
            CreatedAt = Now,
        };
        var managerB = new AppUser
        {
            Id = 4,
            Username = "manager-b",
            DisplayName = "Manager B",
            Role = UserRoles.Manager,
            PasswordHash = "dummy",
            IsActive = true,
            CreatedAt = Now,
        };
        var employeeA = new AppUser
        {
            Id = 5,
            Username = "employee-a",
            DisplayName = "Employee A",
            Role = UserRoles.User,
            PasswordHash = "dummy",
            IsActive = true,
            ManagerId = managerA.Id,
            CreatedAt = Now,
        };
        var employeeB = new AppUser
        {
            Id = 6,
            Username = "employee-b",
            DisplayName = "Employee B",
            Role = UserRoles.User,
            PasswordHash = "dummy",
            IsActive = true,
            ManagerId = managerB.Id,
            CreatedAt = Now,
        };
        _db.Users.AddRange(managerA, managerB, employeeA, employeeB);
        await _db.SaveChangesAsync();

        var requisitionA = await SeedOpenRequisitionAsync();
        requisitionA.CreatedById = employeeA.Id;
        var requisitionB = await SeedOpenRequisitionAsync(sequence: 2);
        requisitionB.CreatedById = employeeB.Id;

        var notificationA = new Notification
        {
            RequisitionId = requisitionA.Id,
            Type = NotificationTypes.Overdue,
            Title = "طلب متأخر",
            Message = "طلب الموظف A",
            DedupKey = "overdue:employee-a",
            CreatedAt = Now,
        };
        var notificationB = new Notification
        {
            RequisitionId = requisitionB.Id,
            Type = NotificationTypes.Overdue,
            Title = "طلب متأخر",
            Message = "طلب الموظف B",
            DedupKey = "overdue:employee-b",
            CreatedAt = Now.AddMinutes(-1),
        };
        var unownedNotification = new Notification
        {
            Type = NotificationTypes.Overdue,
            Title = "طلب متأخر",
            Message = "لا يوجد طلب مرتبط",
            DedupKey = "overdue:unowned",
            CreatedAt = Now.AddMinutes(-2),
        };
        _db.Notifications.AddRange(notificationA, notificationB, unownedNotification);
        await _db.SaveChangesAsync();

        SetRole(UserRoles.User, employeeA.Id);
        var employeeList = List(await _controller.List());
        Assert.Equal(1, employeeList.UnreadCount);
        Assert.Equal(requisitionA.Id, Assert.Single(employeeList.Items).RequisitionId);
        Assert.IsType<ForbidResult>(await _controller.MarkRead(notificationB.Id));
        Assert.IsType<ForbidResult>(await _controller.MarkRead(unownedNotification.Id));

        await _controller.MarkAllRead();
        var readTimes = await _db.Notifications
            .AsNoTracking()
            .ToDictionaryAsync(notification => notification.Id, notification => notification.ReadAt);
        Assert.NotNull(readTimes[notificationA.Id]);
        Assert.Null(readTimes[notificationB.Id]);
        Assert.Null(readTimes[unownedNotification.Id]);

        SetRole(UserRoles.Manager, managerA.Id);
        var managerList = List(await _controller.List());
        Assert.Equal(requisitionA.Id, Assert.Single(managerList.Items).RequisitionId);
        Assert.IsType<ForbidResult>(await _controller.MarkRead(notificationB.Id));

        SetRole(UserRoles.Manager, managerB.Id);
        var otherManagerList = List(await _controller.List());
        Assert.Equal(requisitionB.Id, Assert.Single(otherManagerList.Items).RequisitionId);

        SetRole(UserRoles.Admin, 1);
        var adminList = List(await _controller.List());
        Assert.Empty(adminList.Items);
        Assert.Equal(0, adminList.UnreadCount);
        Assert.IsType<ForbidResult>(await _controller.MarkRead(notificationB.Id));
        await _controller.MarkAllRead();
        var unreadAfterAdmin = await _db.Notifications
            .AsNoTracking()
            .Where(notification => notification.ReadAt == null)
            .Select(notification => notification.Id)
            .ToListAsync();
        Assert.Contains(notificationB.Id, unreadAfterAdmin);
        Assert.Contains(unownedNotification.Id, unreadAfterAdmin);
    }

    [Fact]
    public async Task WorkflowNotifications_AreScopedToTheRequestOwnerAndAssignedManager()
    {
        var manager = new AppUser
        {
            Id = 3,
            Username = "manager",
            DisplayName = "Manager",
            Role = UserRoles.Manager,
            PasswordHash = "dummy",
            IsActive = true,
            CreatedAt = Now,
        };
        var requester = new AppUser
        {
            Id = 4,
            Username = "requester",
            DisplayName = "Requester",
            Role = UserRoles.User,
            PasswordHash = "dummy",
            IsActive = true,
            ManagerId = manager.Id,
            CreatedAt = Now,
        };
        _db.Users.AddRange(manager, requester);
        var requisition = await SeedOpenRequisitionAsync();
        requisition.CreatedById = requester.Id;
        var types = new[]
        {
            NotificationTypes.ManagerReviewRequested,
            NotificationTypes.InternalApprovalRequested,
            NotificationTypes.ManagerReviewAccepted,
            NotificationTypes.RequisitionRevisionRequested,
        };
        for (var i = 0; i < types.Length; i++)
        {
            _db.Notifications.Add(new Notification
            {
                RequisitionId = requisition.Id,
                Type = types[i],
                Title = types[i],
                Message = "تفاصيل الإجراء",
                DedupKey = $"workflow:{i}",
                CreatedAt = Now.AddMinutes(-i),
            });
        }
        await _db.SaveChangesAsync();

        SetRole(UserRoles.User, requester.Id);
        var userList = List(await _controller.List());
        Assert.Equal(
            new[] { NotificationTypes.ManagerReviewAccepted, NotificationTypes.RequisitionRevisionRequested },
            userList.Items.Select(n => n.Type).OrderBy(type => type));
        Assert.Equal(2, userList.UnreadCount);

        var managerReviewNotice = await _db.Notifications.SingleAsync(
            n => n.Type == NotificationTypes.ManagerReviewRequested);
        Assert.IsType<ForbidResult>(await _controller.MarkRead(managerReviewNotice.Id));
        await _controller.MarkAllRead();
        Assert.Null(managerReviewNotice.ReadAt);

        SetRole(UserRoles.Manager, manager.Id);
        var managerList = List(await _controller.List());
        Assert.Equal(
            new[] { NotificationTypes.InternalApprovalRequested, NotificationTypes.ManagerReviewRequested },
            managerList.Items.Select(n => n.Type).OrderBy(type => type));
        Assert.Equal(2, managerList.UnreadCount);
    }

    private void SetRole(string role, int? userId = null)
    {
        var claims = new List<Claim> { new(ClaimTypes.Role, role) };
        if (userId.HasValue)
        {
            claims.Add(new Claim(ClaimTypes.NameIdentifier, userId.Value.ToString()));
        }

        _controller.ControllerContext = new ControllerContext
        {
            HttpContext = new DefaultHttpContext
            {
                User = new ClaimsPrincipal(new ClaimsIdentity(claims, "test")),
            },
        };
    }
}