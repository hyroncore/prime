using System.Reflection;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Routing;
using Prime.Api.Controllers;
using Prime.Api.Services;

namespace Prime.Api.Tests;

public class AuthEnforcementTests
{
    [Fact]
    public void RequisitionWriteActions_RequireMatchingPermissionPolicies()
    {
        var expectations = new Dictionary<string, string>
        {
            [nameof(RequisitionsController.Create)] = "req:create",
            [nameof(RequisitionsController.Update)] = "req:edit",
            [nameof(RequisitionsController.Delete)] = "req:delete",
            [nameof(RequisitionsController.SetOfferType)] = "req:request_submit",
            [nameof(RequisitionsController.SaveOfferDraft)] = "req:request_submit",
            [nameof(RequisitionsController.DeleteOfferDraft)] = "req:request_submit",
            [nameof(RequisitionsController.SubmitToClient)] = "req:request_submit",
            [nameof(RequisitionsController.RecordClientResponse)] = "req:request_submit",
            [nameof(RequisitionsController.SubmitRevisedWork)] = "req:request_submit",
            [nameof(RequisitionsController.Complete)] = "req:request_submit",
            [nameof(RequisitionsController.StartSupply)] = "req:request_submit",
            [nameof(RequisitionsController.ConfirmSupply)] = "req:request_submit",
            [nameof(RequisitionsController.ReviewAction)] = "req:review_action",
        };

        foreach (var (methodName, policy) in expectations)
        {
            var method = typeof(RequisitionsController).GetMethod(methodName)!;
            var auth = method.GetCustomAttribute<AuthorizeAttribute>();
            Assert.NotNull(auth);
            Assert.Equal(policy, auth.Policy);
        }
    }

    [Theory]
    [InlineData(typeof(ClientsController))]
    [InlineData(typeof(UsersController))]
    public void DeleteAction_RequiresAdminRole(Type controllerType)
    {
        var deleteAction = controllerType
            .GetMethods(BindingFlags.Instance | BindingFlags.Public)
            .Single(method => method.GetCustomAttribute<HttpDeleteAttribute>() is not null);

        var auth = deleteAction.GetCustomAttribute<AuthorizeAttribute>();
        Assert.NotNull(auth);
        Assert.Equal(UserRoles.Admin, auth.Roles);
    }

    [Fact]
    public void AttachmentDelete_RequiresEditPermissionInsteadOfAdminRole()
    {
        var deleteAction = typeof(AttachmentsController)
            .GetMethods(BindingFlags.Instance | BindingFlags.Public)
            .Single(method => method.GetCustomAttribute<HttpDeleteAttribute>() is not null);

        var auth = deleteAction.GetCustomAttribute<AuthorizeAttribute>();
        Assert.NotNull(auth);
        Assert.Equal("req:edit", auth.Policy);
        Assert.Null(auth.Roles);
    }

    [Fact]
    public void RequisitionsController_ExcludesAdminRole()
    {
        var auth = typeof(RequisitionsController)
            .GetCustomAttributes<AuthorizeAttribute>()
            .Single();

        Assert.NotNull(auth.Roles);
        var roles = auth.Roles.Split(',', StringSplitOptions.TrimEntries);
        Assert.Contains(UserRoles.Manager, roles);
        Assert.Contains(UserRoles.User, roles);
        Assert.DoesNotContain(UserRoles.Admin, roles);
    }

    [Fact]
    public void ManagerDashboardStats_RequiresManagerRoleOnly()
    {
        var action = typeof(DashboardController).GetMethod(nameof(DashboardController.GetManagerStats))!;
        var auth = action.GetCustomAttribute<AuthorizeAttribute>();
        Assert.NotNull(auth);
        Assert.Equal(UserRoles.Manager, auth.Roles);
    }
    [Fact]
    public void ClientWriteActions_RequireAdminRole()
    {
        var expectations = new[]
        {
            nameof(ClientsController.Create),
            nameof(ClientsController.Update),
            nameof(ClientsController.Delete),
        };

        foreach (var methodName in expectations)
        {
            var method = typeof(ClientsController).GetMethod(methodName)!;
            var auth = method.GetCustomAttribute<AuthorizeAttribute>();
            Assert.NotNull(auth);
            Assert.Equal(UserRoles.Admin, auth.Roles);
        }
    }

    [Fact]
    public void UsersController_RequiresAdminRole()
    {
        var auth = typeof(UsersController).GetCustomAttribute<AuthorizeAttribute>();
        Assert.NotNull(auth);
        Assert.Equal(UserRoles.Admin, auth.Roles);
    }

    [Fact]
    public void PermissionsController_AllowsAuthenticatedUsersToReadTheirOwnPermissions()
    {
        var controllerAuth = typeof(PermissionsController).GetCustomAttribute<AuthorizeAttribute>();
        var myPermissions = typeof(PermissionsController)
            .GetMethod(nameof(PermissionsController.GetMyPermissions))!;

        Assert.NotNull(controllerAuth);
        Assert.Null(controllerAuth.Roles);
        Assert.Null(myPermissions.GetCustomAttribute<AuthorizeAttribute>());
    }

    [Fact]
    public void PermissionsManagementActions_RequireAdminRole()
    {
        var adminActions = new[]
        {
            nameof(PermissionsController.GetMatrix),
            nameof(PermissionsController.UpdateRolePermissions),
            nameof(PermissionsController.UpdateUserPermissions),
        };

        foreach (var actionName in adminActions)
        {
            var action = typeof(PermissionsController).GetMethod(actionName)!;
            var auth = action.GetCustomAttribute<AuthorizeAttribute>();
            Assert.NotNull(auth);
            Assert.Equal(UserRoles.Admin, auth.Roles);
        }
    }

    [Fact]
    public void LoginAction_IsAnonymous()
    {
        var login = typeof(AuthController)
            .GetMethods(BindingFlags.Instance | BindingFlags.Public)
            .Single(method =>
                method.GetCustomAttribute<HttpPostAttribute>()?.Template == "login");

        Assert.NotNull(login.GetCustomAttribute<AllowAnonymousAttribute>());
    }

    [Fact]
    public void AuthController_OnlyLoginIsAnonymous()
    {
        var methods = typeof(AuthController)
            .GetMethods(BindingFlags.Instance | BindingFlags.Public)
            .Where(method => method.GetCustomAttributes<HttpMethodAttribute>().Any());

        foreach (var method in methods)
        {
            var isLogin = method.GetCustomAttribute<HttpPostAttribute>()?.Template == "login";
            Assert.Equal(isLogin, method.GetCustomAttribute<AllowAnonymousAttribute>() is not null);
        }
    }
}