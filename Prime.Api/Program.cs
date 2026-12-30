using System.IO;
using System.Security.Claims;
using System.Text;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Npgsql;
using Prime.Api.Authorization;
using Prime.Api.Data;
using Prime.Api.Services;

var builder = WebApplication.CreateBuilder(args);

// Disable config file watching to avoid inotify limits on Render free tier
builder.Configuration.Sources.Clear();
builder.Configuration
    .AddJsonFile("appsettings.json", optional: false, reloadOnChange: false)
    .AddJsonFile($"appsettings.{builder.Environment.EnvironmentName}.json", optional: true, reloadOnChange: false)
    .AddEnvironmentVariables();

if (builder.Environment.IsDevelopment())
{
    builder.Configuration.AddUserSecrets<Program>(optional: true, reloadOnChange: false);
}

string connectionString = BuildConnectionString(builder.Configuration);

builder.Services.AddDbContext<PrimeDbContext>(options =>
    options.UseNpgsql(connectionString, npgsqlOptions =>
    {
        npgsqlOptions.EnableRetryOnFailure(
            maxRetryCount: 5,
            maxRetryDelay: TimeSpan.FromSeconds(30),
            errorCodesToAdd: null);
        npgsqlOptions.CommandTimeout(60);
    }));

builder.Services.AddControllers()
    .AddJsonOptions(options =>
    {
        options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter());
    });

builder.Services.AddFileStorage(builder.Configuration, builder.Environment);
builder.Services.AddHealthChecks();

var jwtSection = builder.Configuration.GetSection("Jwt");
var jwtKey = jwtSection["Key"];
if (string.IsNullOrWhiteSpace(jwtKey))
{
    throw new InvalidOperationException(
        "Jwt:Key is not configured. Set it with 'dotnet user-secrets set \"Jwt:Key\" \"<value>\"' for local " +
        "development, or provide the Jwt__Key environment variable in production. There is no default key.");
}

builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = jwtSection["Issuer"],
            ValidateAudience = true,
            ValidAudience = jwtSection["Audience"],
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtKey)),
            ValidateLifetime = true,
            ClockSkew = TimeSpan.FromMinutes(1),
        };
        options.Events = new JwtBearerEvents
        {
            OnTokenValidated = async context =>
            {
                var validator = context.HttpContext.RequestServices.GetRequiredService<ActiveUserValidator>();
                if (!await validator.IsActiveAsync(context.Principal, context.HttpContext.RequestAborted))
                {
                    context.Fail("User account is inactive or no longer exists.");
                }
            },
        };
    });

builder.Services.AddAuthorization(options =>
{
    // Requisition policies
    options.AddPolicy("req:create", policy => policy.Requirements.Add(new PermissionRequirement("req:create")));
    options.AddPolicy("req:edit", policy => policy.Requirements.Add(new PermissionRequirement("req:edit")));
    options.AddPolicy("req:delete", policy => policy.Requirements.Add(new PermissionRequirement("req:delete")));
    options.AddPolicy("req:submit_review", policy => policy.Requirements.Add(new PermissionRequirement("req:submit_review")));
    options.AddPolicy("req:review_action", policy => policy.Requirements.Add(new PermissionRequirement("req:review_action")));
    options.AddPolicy("req:request_submit", policy => policy.Requirements.Add(new PermissionRequirement("req:request_submit")));
    options.AddPolicy("admin:manage_system", policy => policy.Requirements.Add(new PermissionRequirement("admin:manage_system")));

    // Role-based policies (fallback)
    options.AddPolicy("RequireManager", policy => policy.RequireRole("Manager", "Admin"));
    options.AddPolicy("RequireAdmin", policy => policy.RequireRole("Admin"));
});

builder.Services.AddCors(options =>
{
    options.AddDefaultPolicy(policy =>
    {
        policy.AllowAnyOrigin()
              .AllowAnyHeader()
              .AllowAnyMethod();
    });
});

builder.Services.AddHttpContextAccessor();

builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton<TokenService>();
builder.Services.AddSingleton<LoginThrottle>();
builder.Services.AddScoped<PermissionService>();
builder.Services.AddScoped<ActiveUserValidator>();
builder.Services.AddScoped<DatabaseBackupService>();
builder.Services.AddScoped<IAuthorizationHandler, PermissionHandler>();
builder.Services.AddHostedService<ArchivalService>();
if (builder.Configuration.GetValue("Notifications:Enabled", false))
{
    builder.Services.AddHostedService<NotificationScheduler>();
}

var app = builder.Build();

app.UseExceptionHandler(errorApp =>
{
    errorApp.Run(async context =>
    {
        var exception = context.Features.Get<IExceptionHandlerFeature>()?.Error;
        var logger = context.RequestServices.GetRequiredService<ILoggerFactory>().CreateLogger("GlobalExceptionHandler");
        logger.LogError(exception, "Unhandled exception while processing {Method} {Path}", context.Request.Method, context.Request.Path);

        context.Response.StatusCode = StatusCodes.Status500InternalServerError;
        context.Response.ContentType = "application/json; charset=utf-8";
        await context.Response.WriteAsJsonAsync(new { message = "حدث خطأ في الخادم" });
    });
});

using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<PrimeDbContext>();
    db.Database.Migrate();
    DbSeeder.Seed(db);
}

app.UseCors();

app.UseAuthentication();
app.UseAuthorization();

// Cache-Control: no-store for auth-sensitive pages (prevents caching on shared devices)
app.Use(async (context, next) =>
{
    var path = context.Request.Path.Value?.ToLowerInvariant() ?? "";
    var isAuthRoute = path.StartsWith("/login") || path.StartsWith("/account") || path.StartsWith("/api/auth");
    if (isAuthRoute)
    {
        context.Response.Headers["Cache-Control"] = "no-store, no-cache, must-revalidate, private";
        context.Response.Headers["Pragma"] = "no-cache";
        context.Response.Headers["Expires"] = "0";
    }
    await next();
});

app.MapControllers().RequireAuthorization();

app.UseDefaultFiles();
app.UseStaticFiles();

app.MapFallbackToFile("index.html");

app.MapHealthChecks("/api/health");

app.Run();

static string BuildConnectionString(IConfiguration config)
{
    var databaseUrl = config["DATABASE_URL"]
        ?? config["POSTGRES_URL"]
        ?? config["POSTGRESQL_URL"]
        ?? config["PGDATABASE_URL"]
        ?? config.GetConnectionString("PrimeDb");

    if (string.IsNullOrEmpty(databaseUrl))
    {
        throw new InvalidOperationException("No database connection string found. Set DATABASE_URL environment variable or ConnectionStrings:PrimeDb in appsettings.json");
    }

    // If it's already a proper Npgsql connection string (contains Host=), use as-is
    if (databaseUrl.Contains("Host=") || databaseUrl.Contains("Server="))
    {
        return databaseUrl;
    }

    // Parse postgres:// or postgresql:// URL format (Render, Railway, Heroku, etc.)
    try
    {
        var url = databaseUrl.StartsWith("postgres://") ? databaseUrl.Replace("postgres://", "postgresql://") : databaseUrl;
        if (!url.StartsWith("postgresql://"))
        {
            url = "postgresql://" + url;
        }

        var uri = new Uri(url);
        var builder = new NpgsqlConnectionStringBuilder
        {
            Host = uri.Host,
            Port = uri.Port > 0 ? uri.Port : 5432,
            Database = uri.AbsolutePath.TrimStart('/'),
            Username = uri.UserInfo.Split(':')[0],
            Password = uri.UserInfo.Split(':').Length > 1 ? uri.UserInfo.Split(':')[1] : "",
            SslMode = SslMode.Require,
            TrustServerCertificate = true
        };
        return builder.ConnectionString;
    }
    catch
    {
        // If parsing fails, return as-is and let Npgsql handle it
        return databaseUrl;
    }
}