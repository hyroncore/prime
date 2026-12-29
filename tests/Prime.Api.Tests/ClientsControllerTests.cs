using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Prime.Api.Controllers;
using Prime.Api.Data;
using Prime.Api.DTOs;
using Prime.Api.Models;
using Prime.Api.Services;

namespace Prime.Api.Tests;

public sealed class ClientsControllerTests : IDisposable
{
    private readonly SqliteConnection _connection;
    private readonly PrimeDbContext _db;
    private readonly ClientsController _clients;
    private readonly int _clientId;

    public ClientsControllerTests()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        _connection.Open();
        _db = new PrimeDbContext(new DbContextOptionsBuilder<PrimeDbContext>()
            .UseSqlite(_connection)
            .Options);
        _db.Database.EnsureCreated();

        _db.Users.AddRange(
            new AppUser
            {
                Id = 1,
                Username = "admin",
                DisplayName = "Admin",
                Role = UserRoles.Admin,
                PasswordHash = "dummy",
                IsActive = true,
            },
            new AppUser
            {
                Id = 2,
                Username = "manager",
                DisplayName = "Manager",
                Role = UserRoles.Manager,
                PasswordHash = "dummy",
                IsActive = true,
            });
        var client = new Client { Name = "Client", CompanyName = "Company" };
        _db.Clients.Add(client);
        _db.SaveChanges();
        _clientId = client.Id;
        _db.PurchaseRequisitions.Add(new PurchaseRequisition
        {
            Identifier = "S-03-00001",
            ExternalRef = "REF-1",
            ClientId = _clientId,
            SectorCode = "03",
            Title = "Requisition",
            RequestStatus = nameof(RequestStatus.Active),
            Status = nameof(WorkflowStatus.Draft),
            DueDate = DateTime.UtcNow.AddDays(5),
        });
        _db.SaveChanges();

        _clients = new ClientsController(_db);
    }

    public void Dispose()
    {
        _db.Dispose();
        _connection.Dispose();
    }

    private void SetUser(int id, string role)
    {
        var principal = new ClaimsPrincipal(new ClaimsIdentity(new[]
        {
            new Claim(ClaimTypes.NameIdentifier, id.ToString()),
            new Claim(ClaimTypes.Role, role),
        }, "tests"));
        _clients.ControllerContext = new ControllerContext
        {
            HttpContext = new DefaultHttpContext { User = principal },
        };
    }

    [Fact]
    public async Task AdminGetsZeroRequisitionCountsFromClients()
    {
        SetUser(1, UserRoles.Admin);

        var clientList = Assert.IsType<List<ClientDto>>(
            Assert.IsType<OkObjectResult>((await _clients.List()).Result).Value);
        var client = Assert.Single(clientList);
        Assert.Equal(0, client.OpenRequisitions);
        Assert.Equal(0, client.TotalRequisitions);
        Assert.Equal(0, client.WonCount);
        Assert.Equal(0, client.LostCount);
        Assert.Equal(0, client.WinRate);
        Assert.Equal(_clientId, client.Id);
        Assert.Equal("Company", client.CompanyName);
        Assert.True(client.IsActive);
    }

    [Fact]
    public async Task NonAdminStillGetsRequisitionCountsFromClients()
    {
        SetUser(2, UserRoles.Manager);

        var clientList = Assert.IsType<List<ClientDto>>(
            Assert.IsType<OkObjectResult>((await _clients.List()).Result).Value);
        var client = Assert.Single(clientList);
        Assert.Equal(1, client.OpenRequisitions);
        Assert.Equal(1, client.TotalRequisitions);
    }

    [Fact]
    public async Task CreateRequiresNameAndCompanyAndDefaultsToActive()
    {
        SetUser(1, UserRoles.Admin);

        var missingName = await _clients.Create(new CreateClientRequest("", "Company"));
        Assert.IsType<BadRequestObjectResult>(missingName.Result);

        var missingCompany = await _clients.Create(new CreateClientRequest("Name", " "));
        Assert.IsType<BadRequestObjectResult>(missingCompany.Result);

        var created = Assert.IsType<ClientDto>(
            Assert.IsType<OkObjectResult>((await _clients.Create(
                new CreateClientRequest("Factory", "Company"))).Result).Value);
        Assert.True(created.IsActive);
        Assert.Equal("Factory", created.Name);
        Assert.Equal("Company", created.CompanyName);
    }

    [Fact]
    public async Task CreateRejectsDuplicateNameWithinSameCompanyOnly()
    {
        SetUser(1, UserRoles.Admin);

        var duplicate = await _clients.Create(new CreateClientRequest("Client", "Company"));
        Assert.IsType<BadRequestObjectResult>(duplicate.Result);

        var otherCompany = Assert.IsType<ClientDto>(
            Assert.IsType<OkObjectResult>((await _clients.Create(
                new CreateClientRequest("Client", "Other Company"))).Result).Value);
        Assert.Equal("Other Company", otherCompany.CompanyName);
    }

    [Fact]
    public async Task UpdateRejectsDuplicateNameWithinSameCompanyAndAllowsStatusChanges()
    {
        SetUser(1, UserRoles.Admin);
        var other = new Client { Name = "Other", CompanyName = "Company" };
        _db.Clients.Add(other);
        await _db.SaveChangesAsync();

        var duplicate = await _clients.Update(other.Id, new UpdateClientRequest("Client", "Company"));
        Assert.IsType<BadRequestObjectResult>(duplicate);

        var updated = await _clients.Update(_clientId, new UpdateClientRequest(
            "Client", "Company", false, "Contact", "091", "a@b.com"));
        Assert.IsType<NoContentResult>(updated);

        _db.ChangeTracker.Clear();
        var stored = await _db.Clients.FindAsync(_clientId);
        Assert.NotNull(stored);
        Assert.False(stored!.IsActive);
        Assert.Equal("Contact", stored.PrimaryContactName);
        Assert.Equal("091", stored.PrimaryContactPhone);
        Assert.Equal("a@b.com", stored.Email);

        var preserved = await _clients.Update(_clientId, new UpdateClientRequest(
            "Client", "Company", null, null, null, null));
        Assert.IsType<NoContentResult>(preserved);
        _db.ChangeTracker.Clear();
        stored = await _db.Clients.FindAsync(_clientId);
        Assert.False(stored!.IsActive);
    }

    [Fact]
    public async Task DeleteIsBlockedWhileRequisitionsReferenceTheClient()
    {
        SetUser(1, UserRoles.Admin);

        var blocked = await _clients.Delete(_clientId);
        Assert.IsType<BadRequestObjectResult>(blocked);

        var unused = new Client { Name = "Unused", CompanyName = "Company" };
        _db.Clients.Add(unused);
        await _db.SaveChangesAsync();

        var deleted = await _clients.Delete(unused.Id);
        Assert.IsType<NoContentResult>(deleted);
    }
}
