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
    [InlineData("/share/playlist/ABCD2345", "/share/playlist/{code}")]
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

    [Theory]
    [InlineData("Cannot match any routes. URL Segment: '/ranking/join/ABCD2345'", "Cannot match any routes. URL Segment: '/ranking/join/{code}'")]
    [InlineData("at load (https://inseconds.cc/p/ABCD2345:12:3)|at run (https://inseconds.cc/p/ABCD2345:9:1)", "at load (https://inseconds.cc/p/{code}:12:3)|at run (https://inseconds.cc/p/{code}:9:1)")]
    [InlineData("POST /api/social/invitations/ABCD2345/join failed", "POST /api/social/invitations/{code}/join failed")]
    [InlineData("GET /API/PLAYLISTS/ABCD2345 failed", "GET /API/PLAYLISTS/{code} failed")]
    public void MaskText_RemplaceLeCodeDansUnTexteLibre(string text, string expected) => Assert.Equal(expected, LinkSecrets.Paths.MaskText(text));

    [Theory]
    [InlineData("TypeError: x is undefined")]
    [InlineData("Failed on /api/playlists/sessions/12/answers")]
    [InlineData("Visit /privacy or /daily")]
    [InlineData("Lu depuis /app/p/fichier.txt et /var/ranking/join/x")]
    [InlineData("")]
    [InlineData(null)]
    public void MaskText_LaisseLesAutresTextes(string? text) => Assert.Equal(text, LinkSecrets.Paths.MaskText(text));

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
