using System.Globalization;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.IdentityModel.Tokens;
using Prime.Api.Models;

namespace Prime.Api.Services;

public sealed record AttachmentPreviewTokenClaims(int AttachmentId, int UserId);

public class TokenService(IConfiguration config, TimeProvider time)
{
    private const string AttachmentPreviewPurpose = "attachment_preview";

    private readonly string _key =
        config["Jwt:Key"] ?? throw new InvalidOperationException("Jwt:Key is not configured");
    private readonly string _issuer = config["Jwt:Issuer"] ?? "Prime.Api";
    private readonly string _audience = config["Jwt:Audience"] ?? "Prime.Web";
    private readonly double _expiryHours =
        double.TryParse(config["Jwt:ExpiryHours"], out var hours) ? hours : 12;
    private readonly double _previewTokenMinutes =
        double.TryParse(config["Jwt:PreviewTokenMinutes"], out var minutes) && minutes > 0 ? minutes : 5;

    public string CreateToken(AppUser user)
    {
        var permissions = new HashSet<string>();
        
        string[] rolePermissions = user.Role switch
        {
            "Admin" => new[] { "admin:manage_system" },
            "Manager" => new[] { "req:create", "req:edit", "req:delete", "req:review_action", "req:submit_review", "req:request_submit" },
            "User" => new[] { "req:create", "req:edit", "req:delete", "req:submit_review", "req:request_submit" },
            _ => Array.Empty<string>()
        };

        foreach (var perm in rolePermissions)
        {
            permissions.Add(perm);
        }

        var claims = new List<Claim>
        {
            new Claim(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new Claim(ClaimTypes.Name, user.Username),
            new Claim("display_name", user.DisplayName),
            new Claim(ClaimTypes.Role, user.Role),
        };

        foreach (var perm in permissions)
        {
            claims.Add(new Claim("permission", perm));
        }

        var credentials = new SigningCredentials(
            new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_key)),
            SecurityAlgorithms.HmacSha256);
        var token = new JwtSecurityToken(
            issuer: _issuer,
            audience: _audience,
            claims: claims,
            expires: time.GetUtcNow().UtcDateTime.AddHours(_expiryHours),
            signingCredentials: credentials);
        return new JwtSecurityTokenHandler().WriteToken(token);
    }

    public string CreateAttachmentPreviewToken(int attachmentId, int userId)
    {
        var claims = new[]
        {
            new Claim("purpose", AttachmentPreviewPurpose),
            new Claim("attachment_id", attachmentId.ToString(CultureInfo.InvariantCulture)),
            new Claim("user_id", userId.ToString(CultureInfo.InvariantCulture)),
        };

        var credentials = new SigningCredentials(
            new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_key)),
            SecurityAlgorithms.HmacSha256);
        var token = new JwtSecurityToken(
            issuer: _issuer,
            audience: _audience,
            claims: claims,
            expires: time.GetUtcNow().UtcDateTime.AddMinutes(_previewTokenMinutes),
            signingCredentials: credentials);
        return new JwtSecurityTokenHandler().WriteToken(token);
    }

    public AttachmentPreviewTokenClaims? ValidateAttachmentPreviewToken(string? token)
    {
        if (string.IsNullOrWhiteSpace(token))
        {
            return null;
        }

        try
        {
            var handler = new JwtSecurityTokenHandler();
            var principal = handler.ValidateToken(token, new TokenValidationParameters
            {
                ValidateIssuer = true,
                ValidIssuer = _issuer,
                ValidateAudience = true,
                ValidAudience = _audience,
                ValidateIssuerSigningKey = true,
                IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_key)),
                ValidateLifetime = true,
                RequireExpirationTime = true,
                ClockSkew = TimeSpan.Zero,
                ValidAlgorithms = new[] { SecurityAlgorithms.HmacSha256 },
            }, out var validatedToken);

            if (validatedToken is not JwtSecurityToken jwt ||
                !string.Equals(jwt.Header.Alg, SecurityAlgorithms.HmacSha256, StringComparison.Ordinal))
            {
                return null;
            }

            if (!string.Equals(
                    principal.FindFirstValue("purpose"),
                    AttachmentPreviewPurpose,
                    StringComparison.Ordinal))
            {
                return null;
            }

            if (!int.TryParse(
                    principal.FindFirstValue("attachment_id"),
                    NumberStyles.None,
                    CultureInfo.InvariantCulture,
                    out var attachmentId) || attachmentId <= 0)
            {
                return null;
            }

            if (!int.TryParse(
                    principal.FindFirstValue("user_id"),
                    NumberStyles.None,
                    CultureInfo.InvariantCulture,
                    out var userId) || userId <= 0)
            {
                return null;
            }

            return new AttachmentPreviewTokenClaims(attachmentId, userId);
        }
        catch (SecurityTokenException)
        {
            return null;
        }
        catch (ArgumentException)
        {
            return null;
        }
    }
}