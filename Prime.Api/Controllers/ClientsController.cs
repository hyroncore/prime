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
        var clients = await _db.Clients
            .OrderBy(c => c.Name)
            .ThenBy(c => c.CompanyName)
            .ToListAsync();

        var requisitionCounts = await _db.PurchaseRequisitions
            .GroupBy(r => r.ClientId)
            .Select(group => new
            {
                ClientId = group.Key,
                Open = group.Count(r => r.RequestStatus == nameof(RequestStatus.Active)),
                Total = group.Count(),
                Won = group.Count(r =>
                    (r.RequestStatus == nameof(RequestStatus.Completed) ||
                     r.RequestStatus == nameof(RequestStatus.Archived)) &&
                    r.ClientResponses
                        .OrderByDescending(response => response.SubmittedAt)
                        .Select(response => response.Status)
                        .FirstOrDefault() == nameof(ClientResponseStatus.Approved)),
                Lost = group.Count(r =>
                    (r.RequestStatus == nameof(RequestStatus.Completed) ||
                     r.RequestStatus == nameof(RequestStatus.Archived)) &&
                    r.ClientResponses
                        .OrderByDescending(response => response.SubmittedAt)
                        .Select(response => response.Status)
                        .FirstOrDefault() == nameof(ClientResponseStatus.Rejected))
            })
            .ToDictionaryAsync(count => count.ClientId);

        var isAdmin = User.IsInRole(UserRoles.Admin);
        var result = clients.Select(c =>
        {
            requisitionCounts.TryGetValue(c.Id, out var counts);

            return new ClientDto(
                c.Id,
                c.Name,
                c.CompanyName,
                c.IsActive,
                c.PrimaryContactName,
                c.PrimaryContactPhone,
                c.Email,
                c.CreatedAt,
                isAdmin ? 0 : counts?.Open ?? 0,
                isAdmin ? 0 : counts?.Total ?? 0,
                isAdmin ? 0 : counts?.Won ?? 0,
                isAdmin ? 0 : counts?.Lost ?? 0,
                0);
        }).ToList();

        return Ok(result);
    }

    [HttpPost]
    [Authorize(Roles = "Admin")]
    public async Task<ActionResult<ClientDto>> Create([FromBody] CreateClientRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Name))
        {
            return BadRequest(new { message = "اسم العميل مطلوب." });
        }

        if (string.IsNullOrWhiteSpace(request.CompanyName))
        {
            return BadRequest(new { message = "الجهة مطلوبة." });
        }

        var name = request.Name.Trim();
        var companyName = request.CompanyName.Trim();
        var duplicate = await _db.Clients.AnyAsync(c =>
            c.Name == name && c.CompanyName == companyName);
        if (duplicate)
        {
            return BadRequest(new { message = "يوجد عميل بهذا الاسم لنفس الجهة مسبقاً." });
        }

        var userIdClaim = User.FindFirstValue(ClaimTypes.NameIdentifier);
        int.TryParse(userIdClaim, out var userId);

        var client = new Client
        {
            Name = name,
            CompanyName = companyName,
            IsActive = request.IsActive ?? true,
            PrimaryContactName = NullIfWhiteSpace(request.PrimaryContactName),
            PrimaryContactPhone = NullIfWhiteSpace(request.PrimaryContactPhone),
            Email = NullIfWhiteSpace(request.Email),
            CreatedByUserId = userId > 0 ? userId : null
        };

        _db.Clients.Add(client);
        await _db.SaveChangesAsync();

        var dto = new ClientDto(
            client.Id,
            client.Name,
            client.CompanyName,
            client.IsActive,
            client.PrimaryContactName,
            client.PrimaryContactPhone,
            client.Email,
            client.CreatedAt,
            0,
            0,
            0,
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
            return BadRequest(new { message = "اسم العميل مطلوب." });
        }

        if (string.IsNullOrWhiteSpace(request.CompanyName))
        {
            return BadRequest(new { message = "الجهة مطلوبة." });
        }

        var name = request.Name.Trim();
        var companyName = request.CompanyName.Trim();
        var duplicate = await _db.Clients.AnyAsync(c =>
            c.Id != id && c.Name == name && c.CompanyName == companyName);
        if (duplicate)
        {
            return BadRequest(new { message = "يوجد عميل بهذا الاسم لنفس الجهة مسبقاً." });
        }

        client.Name = name;
        client.CompanyName = companyName;
        if (request.IsActive.HasValue) client.IsActive = request.IsActive.Value;
        client.PrimaryContactName = NullIfWhiteSpace(request.PrimaryContactName);
        client.PrimaryContactPhone = NullIfWhiteSpace(request.PrimaryContactPhone);
        client.Email = NullIfWhiteSpace(request.Email);
        await _db.SaveChangesAsync();

        return NoContent();
    }

    [Authorize(Roles = "Admin")]
    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id)
    {
        var client = await _db.Clients.FindAsync(id);
        if (client == null) return NotFound();

        var hasRequisitions = await _db.PurchaseRequisitions.AnyAsync(r => r.ClientId == id);
        if (hasRequisitions)
        {
            return BadRequest(new { message = "لا يمكن حذف العميل لوجود طلبات مرتبطة به." });
        }

        _db.Clients.Remove(client);
        await _db.SaveChangesAsync();

        return NoContent();
    }

    private static string? NullIfWhiteSpace(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
