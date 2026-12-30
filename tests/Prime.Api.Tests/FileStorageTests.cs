using Amazon.Runtime;
using Amazon.S3;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using Prime.Api.Services;

namespace Prime.Api.Tests;

public sealed class FileStorageTests
{
    [Fact]
    public void DevelopmentWithoutProviderDefaultsToLocalStorage()
    {
        var configuration = BuildConfiguration();
        var services = new ServiceCollection();

        services.AddFileStorage(configuration, CreateEnvironment(Environments.Development));

        using var provider = services.BuildServiceProvider();
        Assert.IsType<LocalFileStorage>(provider.GetRequiredService<IFileStorage>());
    }

    [Fact]
    public void S3ProviderSelectsB2CompatibleStorageConfiguration()
    {
        var configuration = BuildConfiguration(new Dictionary<string, string?>
        {
            ["Storage:Provider"] = "S3",
            ["Storage:Endpoint"] = "https://s3.us-west-004.backblazeb2.com",
            ["Storage:Bucket"] = "private-bucket",
            ["Storage:KeyId"] = "key-id",
            ["Storage:Key"] = "application-key",
        });
        var environment = CreateEnvironment(Environments.Production);
        var services = new ServiceCollection();

        services.AddFileStorage(configuration, environment);

        using var provider = services.BuildServiceProvider();
        Assert.IsType<S3FileStorage>(provider.GetRequiredService<IFileStorage>());

        var client = Assert.IsType<AmazonS3Client>(provider.GetRequiredService<IAmazonS3>());
        var s3Config = Assert.IsType<AmazonS3Config>(client.Config);
        Assert.True(s3Config.ForcePathStyle);
        Assert.Equal("us-west-004", s3Config.AuthenticationRegion);
        Assert.Equal(RequestChecksumCalculation.WHEN_REQUIRED, s3Config.RequestChecksumCalculation);
        Assert.Equal(ResponseChecksumValidation.WHEN_REQUIRED, s3Config.ResponseChecksumValidation);
    }

    [Fact]
    public void ProductionRequiresProvider()
    {
        var configuration = BuildConfiguration();
        var services = new ServiceCollection();

        var exception = Assert.Throws<InvalidOperationException>(
            () => services.AddFileStorage(configuration, CreateEnvironment(Environments.Production)));

        Assert.Contains("Storage__Provider", exception.Message);
    }

    [Fact]
    public void ProductionS3RequiresAllConnectionSettings()
    {
        var configuration = BuildConfiguration(new Dictionary<string, string?>
        {
            ["Storage:Provider"] = "S3",
            ["Storage:Endpoint"] = "https://s3.us-west-004.backblazeb2.com",
        });
        var services = new ServiceCollection();

        var exception = Assert.Throws<InvalidOperationException>(
            () => services.AddFileStorage(configuration, CreateEnvironment(Environments.Production)));

        Assert.Contains("Storage__Bucket", exception.Message);
        Assert.Contains("Storage__KeyId", exception.Message);
        Assert.Contains("Storage__Key", exception.Message);
    }

    private static IConfiguration BuildConfiguration(
        IEnumerable<KeyValuePair<string, string?>>? values = null) =>
        new ConfigurationBuilder()
            .AddInMemoryCollection(values ?? [])
            .Build();

    private static TestHostEnvironment CreateEnvironment(string environmentName) =>
        new()
        {
            EnvironmentName = environmentName,
            ContentRootPath = Path.GetTempPath(),
        };

    private sealed class TestHostEnvironment : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = Environments.Development;
        public string ApplicationName { get; set; } = "Prime.Api.Tests";
        public string ContentRootPath { get; set; } = Path.GetTempPath();
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }
}
