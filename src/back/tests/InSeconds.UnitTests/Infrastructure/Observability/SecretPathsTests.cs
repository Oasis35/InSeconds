using InSeconds.Api.Infrastructure.Hosting;
using InSeconds.Infrastructure.Observability;
using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace InSeconds.UnitTests.Infrastructure.Observability;

/// <summary>Un code de lien (invitation d'un groupe) n'entre ni dans une trace ni dans un journal.</summary>
public class SecretPathsTests
{
    [Theory]
    [InlineData("/api/social/invitations/ABCD2345", "/api/social/invitations/{code}")]
    [InlineData("/api/social/invitations/ABCD2345/join", "/api/social/invitations/{code}/join")]
    [InlineData("/ranking/join/ABCD2345", "/ranking/join/{code}")]
    [InlineData("/api/playlists/ABCD2345", "/api/playlists/{code}")]
    [InlineData("/api/playlists/ABCD2345/sessions", "/api/playlists/{code}/sessions")]
    [InlineData("/api/playlists/ABCD2345/previews", "/api/playlists/{code}/previews")]
    [InlineData("/p/ABCD2345", "/p/{code}")]
    [InlineData("https://api.inseconds.cc/api/social/invitations/ABCD2345/join", "https://api.inseconds.cc/api/social/invitations/{code}/join")]
    public void Mask_RemplaceLeCode(string path, string expected) => Assert.Equal(expected, LinkSecrets.Paths.Mask(path));

    [Theory]
    [InlineData("/daily")]
    [InlineData("/api/social/groups/3")]
    [InlineData("/api/playlists")]
    [InlineData("/playlists/new")]
    [InlineData("/privacy")]
    [InlineData("/api/playlists/sessions/12/answers")]
    [InlineData(null)]
    public void Mask_LaisseLesAutresChemins(string? path) => Assert.Equal(path, LinkSecrets.Paths.Mask(path));

    [Fact]
    public void LesScopesDesLogs_MasquentLeCheminDeLaRequete()
    {
        var scopes = new LoggerExternalScopeProvider();
        var masking = new SecretPathScopeProvider(scopes, LinkSecrets.Paths);
        using var request = scopes.Push(new KeyValuePair<string, object?>[] { new("RequestId", "r1"), new("RequestPath", "/api/social/invitations/ABCD2345/join") });
        using var player = scopes.Push(new KeyValuePair<string, object?>[] { new("PlayerId", "p1") });

        var seen = new List<KeyValuePair<string, object?>>();
        masking.ForEachScope((scope, list) => list.AddRange((IEnumerable<KeyValuePair<string, object?>>)scope!), seen);

        Assert.Contains(new KeyValuePair<string, object?>("RequestPath", "/api/social/invitations/{code}/join"), seen);
        Assert.Contains(new KeyValuePair<string, object?>("RequestId", "r1"), seen);
        Assert.Contains(new KeyValuePair<string, object?>("PlayerId", "p1"), seen);
        Assert.DoesNotContain(seen, kv => kv.Value is string text && text.Contains("ABCD2345"));
    }

    [Fact]
    public void LeFournisseurDeLogsOpenTelemetry_EstEnveloppe()
    {
        var builder = WebApplication.CreateBuilder();
        builder.AddInSecondsObservability("test", LinkSecrets.Paths);
        using var services = builder.Services.BuildServiceProvider();

        var providers = services.GetServices<ILoggerProvider>().ToList();
        Assert.Contains(providers, p => p is SecretPathLoggerProvider wrapped && wrapped.Inner.GetType().Name == "OpenTelemetryLoggerProvider");
        Assert.DoesNotContain(providers, p => p.GetType().Name == "OpenTelemetryLoggerProvider");
    }
}
