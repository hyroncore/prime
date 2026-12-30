using Amazon;
using Amazon.Runtime;
using Amazon.S3;

namespace Prime.Api.Services;

public sealed class StorageOptions
{
    public const string Local = "Local";
    public const string S3 = "S3";

    public string Provider { get; set; } = Local;
    public string? Endpoint { get; set; }
    public string? Bucket { get; set; }
    public string? KeyId { get; set; }
    public string? Key { get; set; }
}

public static class FileStorageRegistration
{
    public static IServiceCollection AddFileStorage(
        this IServiceCollection services,
        IConfiguration configuration,
        IHostEnvironment environment)
    {
        var section = configuration.GetSection("Storage");
        var providerValue = section["Provider"];
        var provider = string.IsNullOrWhiteSpace(providerValue)
            ? (environment.IsProduction() ? string.Empty : StorageOptions.Local)
            : providerValue.Trim();

        if (string.IsNullOrWhiteSpace(provider))
        {
            throw new InvalidOperationException(
                "Production storage configuration is incomplete. Set Storage__Provider to S3 " +
                "along with Storage__Endpoint, Storage__Bucket, Storage__KeyId and Storage__Key.");
        }

        if (string.Equals(provider, StorageOptions.Local, StringComparison.OrdinalIgnoreCase))
        {
            if (environment.IsProduction())
            {
                throw new InvalidOperationException(
                    "Production storage must use Backblaze B2. Set Storage__Provider to S3 and configure " +
                    "Storage__Endpoint, Storage__Bucket, Storage__KeyId and Storage__Key.");
            }

            services.AddSingleton<IFileStorage>(_ => new LocalFileStorage(environment));
            return services;
        }

        if (!string.Equals(provider, StorageOptions.S3, StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidOperationException(
                $"Unsupported Storage__Provider '{provider}'. Use 'Local' or 'S3'.");
        }

        var missing = new List<string>();
        var endpoint = section["Endpoint"]?.Trim();
        var bucket = section["Bucket"]?.Trim();
        var keyId = section["KeyId"]?.Trim();
        var key = section["Key"]?.Trim();

        if (string.IsNullOrWhiteSpace(endpoint)) missing.Add("Storage__Endpoint");
        if (string.IsNullOrWhiteSpace(bucket)) missing.Add("Storage__Bucket");
        if (string.IsNullOrWhiteSpace(keyId)) missing.Add("Storage__KeyId");
        if (string.IsNullOrWhiteSpace(key)) missing.Add("Storage__Key");

        if (missing.Count > 0)
        {
            var prefix = environment.IsProduction()
                ? "Production storage configuration is incomplete."
                : "S3 storage configuration is incomplete.";
            throw new InvalidOperationException(
                $"{prefix} Missing: {string.Join(", ", missing)}.");
        }

        var signingRegion = ResolveSigningRegion(endpoint!);
        var s3Config = new AmazonS3Config
        {
            ServiceURL = endpoint,
            ForcePathStyle = true,
            AuthenticationRegion = signingRegion,
            RequestChecksumCalculation = RequestChecksumCalculation.WHEN_REQUIRED,
            ResponseChecksumValidation = ResponseChecksumValidation.WHEN_REQUIRED,
        };

        services.AddSingleton<IAmazonS3>(_ =>
            new AmazonS3Client(new BasicAWSCredentials(keyId!, key!), s3Config));
        services.AddSingleton<IFileStorage>(providerServices =>
            new S3FileStorage(providerServices.GetRequiredService<IAmazonS3>(), bucket!));
        return services;
    }

    public static string ResolveSigningRegion(string endpoint)
    {
        if (!Uri.TryCreate(endpoint, UriKind.Absolute, out var uri) ||
            (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps))
        {
            throw new InvalidOperationException(
                "Storage__Endpoint must be an absolute http(s) URL.");
        }

        var labels = uri.Host.Split('.', StringSplitOptions.RemoveEmptyEntries);
        string? region = null;
        if (labels.Length >= 2 && string.Equals(labels[0], "s3", StringComparison.OrdinalIgnoreCase))
        {
            region = labels[1];
        }
        else if (labels.Length >= 1 && labels[0].StartsWith("s3-", StringComparison.OrdinalIgnoreCase))
        {
            region = labels[0][3..];
        }
        else if (labels.Length >= 1)
        {
            region = labels[0];
        }

        if (string.IsNullOrWhiteSpace(region))
        {
            throw new InvalidOperationException(
                "Could not determine the signing region from Storage__Endpoint.");
        }

        return region;
    }
}
