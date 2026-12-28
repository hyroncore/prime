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

public sealed class ClientPlantScopeTests : IDisposable
{
    private readonly SqliteConnection _connection;
    private readonly PrimeDbContext _db;
    private readonly ClientsController _clients;
    private readonly PlantsController _plants;
    private readonly int _clientId;
    private readonly int _plantId;

    public ClientPlantScopeTests()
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
        var client = new Client { Name = "Client", Code = "CL" };
        var plant = new Plant { Name = "Plant", Code = "PL", Client = client };
        client.Plants.Add(plant);
        _db.Clients.Add(client);
        _db.SaveChanges();
        _clientId = client.Id;
        _plantId = plant.Id;
        _db.PurchaseRequisitions.Add(new PurchaseRequisition
        {
            Identifier = "PL-03-00001",
            ExternalRef = "REF-1",
            PlantId = _plantId,
            SectorCode = "03",
            Title = "Requisition",
            RequestStatus = nameof(RequestStatus.Active),
            Status = nameof(WorkflowStatus.Draft),
            DueDate = DateTime.UtcNow.AddDays(5),
        });
        _db.SaveChanges();

        _clients = new ClientsController(_db);
        _plants = new PlantsController(_db);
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
        var context = new ControllerContext
        {
            HttpContext = new DefaultHttpContext { User = principal },
        };
        _clients.ControllerContext = context;
        _plants.ControllerContext = new ControllerContext
        {
            HttpContext = new DefaultHttpContext { User = principal },
        };
    }

    [Fact]
    public async Task AdminGetsZeroRequisitionCountsFromClientsAndPlants()
    {
        SetUser(1, UserRoles.Admin);

        var clientList = Assert.IsType<List<ClientDto>>(
            Assert.IsType<OkObjectResult>((await _clients.List()).Result).Value);
        var client = Assert.Single(clientList);
        Assert.Equal(0, client.OpenRequisitions);
        Assert.Equal(0, client.TotalWon);

        var plantList = Assert.IsType<List<PlantDetailDto>>(
            Assert.IsType<OkObjectResult>((await _plants.List()).Result).Value);
        var plant = Assert.Single(plantList);
        Assert.Equal(0, plant.OpenRequisitions);
        Assert.Equal(0, plant.TotalRequisitions);
        Assert.Equal(0, plant.WonCount);
        Assert.Equal(0, plant.LostCount);
        Assert.Equal(0, plant.WinRate);

        var detail = Assert.IsType<PlantDetailDto>(
            Assert.IsType<OkObjectResult>((await _plants.Detail(_plantId)).Result).Value);
        Assert.Equal(0, detail.OpenRequisitions);
        Assert.Equal(0, detail.TotalRequisitions);
        Assert.Equal(0, detail.WonCount);
        Assert.Equal(0, detail.LostCount);
        Assert.Equal(0, detail.WinRate);

        Assert.Equal(_clientId, client.Id);
    }

    [Fact]
    public async Task NonAdminStillGetsRequisitionCountsFromClientsAndPlants()
    {
        SetUser(2, UserRoles.Manager);

        var clientList = Assert.IsType<List<ClientDto>>(
            Assert.IsType<OkObjectResult>((await _clients.List()).Result).Value);
        var client = Assert.Single(clientList);
        Assert.Equal(1, client.OpenRequisitions);

        var plantList = Assert.IsType<List<PlantDetailDto>>(
            Assert.IsType<OkObjectResult>((await _plants.List()).Result).Value);
        var plant = Assert.Single(plantList);
        Assert.Equal(1, plant.OpenRequisitions);
        Assert.Equal(1, plant.TotalRequisitions);

        var detail = Assert.IsType<PlantDetailDto>(
            Assert.IsType<OkObjectResult>((await _plants.Detail(_plantId)).Result).Value);
        Assert.Equal(1, detail.OpenRequisitions);
        Assert.Equal(1, detail.TotalRequisitions);
    }
}
