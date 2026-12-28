using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Prime.Api.Data;
using Prime.Api.DTOs;
using Prime.Api.Models;
using Prime.Api.Services;
using System.Security.Claims;

namespace Prime.Api.Controllers;

[ApiController]
[Route("api/clients")]
public class ClientsController : ControllerBase
{
    private readonly PrimeDbContext _db;

    public ClientsController(PrimeDbContext db)
    {
        _db = db;
    }

    [HttpGet]
    public async Task<ActionResult<List<ClientDto>>> List()
    {
        var query = _db.Clients
            .Include(c => c.Plants)
            .AsQueryable();

        var clients = await query
            .OrderBy(c => c.Name)
            .ToListAsync();

        var requisitionCounts = await _db.PurchaseRequisitions
            .GroupBy(r => r.Plant!.ClientId)
            .Select(group => new
            {
                ClientId = group.Key,
                Open = group.Count(r => r.RequestStatus == nameof(RequestStatus.Active)),
                Won = group.Count(r =>
                    r.RequestStatus == nameof(RequestStatus.Completed) &&
                    r.ClientResponses
                        .OrderByDescending(response => response.SubmittedAt)
                        .Select(response => response.Status)
                        .FirstOrDefault() == nameof(ClientResponseStatus.Approved))
            })
            .ToDictionaryAsync(count => count.ClientId);

        var isAdmin = User.IsInRole(UserRoles.Admin);
        var result = clients.Select(c =>
        {
            requisitionCounts.TryGetValue(c.Id, out var counts);

            return new ClientDto(
                c.Id,
                c.Name,
                c.Code,
                c.Type,
                c.PrimaryContactName,
                c.PrimaryContactPhone,
                c.CreatedAt,
                c.Plants
                    .OrderBy(p => p.Name)
                    .ThenBy(p => p.Code)
                    .Select(p => new PlantDto(p.Id, p.ClientId, c.Name, p.Name, p.Code))
                    .ToList(),
                isAdmin ? 0 : counts?.Open ?? 0,
                isAdmin ? 0 : counts?.Won ?? 0);
        }).ToList();

        return Ok(result);
    }

    [HttpPost]
    [Authorize(Roles = "Admin")]
    public async Task<ActionResult<ClientDto>> Create([FromBody] CreateClientRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Name))
        {
            return BadRequest(new { message = "اسم الجهة مطلوب." });
        }

        if (string.IsNullOrWhiteSpace(request.Code))
        {
            return BadRequest(new { message = "كود الجهة مطلوب." });
        }

        var existing = await _db.Clients.AnyAsync(c => c.Name == request.Name.Trim());
        if (existing)
        {
            return BadRequest(new { message = "يوجد جهة بهذا الاسم مسبقاً." });
        }

        var codeExists = await _db.Clients.AnyAsync(c => c.Code == request.Code.Trim().ToUpperInvariant());
        if (codeExists)
        {
            return BadRequest(new { message = "يوجد جهة بهذا الكود مسبقاً." });
        }

        var userIdClaim = User.FindFirstValue(ClaimTypes.NameIdentifier);
        int.TryParse(userIdClaim, out var userId);

        var client = new Client
        {
            Name = request.Name.Trim(),
            Code = request.Code.Trim().ToUpperInvariant(),
            Type = request.Type?.Trim(),
            PrimaryContactName = request.PrimaryContactName?.Trim(),
            PrimaryContactPhone = request.PrimaryContactPhone?.Trim(),
            CreatedByUserId = userId > 0 ? userId : null
        };

        _db.Clients.Add(client);
        await _db.SaveChangesAsync();

        var dto = new ClientDto(
            client.Id,
            client.Name,
            client.Code,
            client.Type,
            client.PrimaryContactName,
            client.PrimaryContactPhone,
            client.CreatedAt,
            new List<PlantDto>(),
            0,
            0);

        return Ok(dto);
    }

    [HttpPut("{id:int}")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> Update(int id, [FromBody] UpdateClientRequest request)
    {
        var client = await _db.Clients.FindAsync(id);
        if (client == null) return NotFound();

        if (string.IsNullOrWhiteSpace(request.Name))
        {
            return BadRequest(new { message = "Client name is required." });
        }

        if (string.IsNullOrWhiteSpace(request.Code))
        {
            return BadRequest(new { message = "Client code is required." });
        }

        var existing = await _db.Clients.AnyAsync(c => c.Name == request.Name.Trim() && c.Id != id);
        if (existing)
        {
            return BadRequest(new { message = "يوجد جهة بهذا الاسم مسبقاً." });
        }

        var codeExists = await _db.Clients.AnyAsync(c => c.Code == request.Code.Trim().ToUpperInvariant() && c.Id != id);
        if (codeExists)
        {
            return BadRequest(new { message = "يوجد جهة بهذا الكود مسبقاً." });
        }

        client.Name = request.Name.Trim();
        client.Code = request.Code.Trim().ToUpperInvariant();
        client.Type = request.Type?.Trim();
        client.PrimaryContactName = request.PrimaryContactName?.Trim();
        client.PrimaryContactPhone = request.PrimaryContactPhone?.Trim();
        await _db.SaveChangesAsync();

        return NoContent();
    }

    [Authorize(Roles = "Admin")]
    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id)
    {
        var client = await _db.Clients.FindAsync(id);
        if (client == null) return NotFound();

        var hasPlants = await _db.Plants.AnyAsync(p => p.ClientId == id);
        if (hasPlants)
        {
            return BadRequest(new { message = "لا يمكن حذف الجهة لوجود عملاء مرتبطين بها. انقل العملاء إلى جهة أخرى أو احذفهم أولاً." });
        }

        _db.Clients.Remove(client);
        await _db.SaveChangesAsync();

        return NoContent();
    }
}
