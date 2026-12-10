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

    private async Task<PurchaseRequisition> SeedOpenRequisitionAsync(DateTime? dueDate = null)
    {
        var client = new Client { Name = "جهة اختبار" };
        var plant = new Plant { Name = "مصنع اختبار", Code = "TT", Client = client };
        client.Plants.Add(plant);
        _db.Clients.Add(client);
        await _db.SaveChangesAsync();

        var requisition = new PurchaseRequisition
        {
            Identifier = "LB-03-0001",
            ExternalRef = "SL75-2026",
            PlantId = plant.Id,
            SectorCode = "03",
            Title = "توريد قطع غيار",
            RequestStatus = nameof(RequestStatus.Active),
            Status = nameof(WorkflowStatus.Draft),
            DueDate = dueDate ?? DateTime.SpecifyKind(Now.Date.AddDays(1), DateTimeKind.Utc),
        };
        _db.PurchaseRequisitions.Add(requisition);
        await _db.SaveChangesAsync();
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
        req.Status = nameof(WorkflowStatus.SentToClient);
        _db.RequisitionAuditLogs.Add(new RequisitionAuditLog
        {
            RequisitionId = req.Id,
            Action = "SubmittedToClient",
            StatusTo = nameof(WorkflowStatus.SentToClient),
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
        await SeedOpenRequisitionAsync(Now.Date.AddDays(-1));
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
        await SeedOpenRequisitionAsync(Now.Date.AddDays(-1));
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
        await SeedOpenRequisitionAsync(Now.Date.AddDays(-1));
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
        Assert.Equal(1, userList.UnreadCount);
        Assert.DoesNotContain(userList.Items, n => n.Type == NotificationTypes.ManagerInputRequested);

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