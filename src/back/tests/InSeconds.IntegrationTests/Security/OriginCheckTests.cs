using System.Net;
using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace InSeconds.IntegrationTests.Security;

/// <summary>
/// Contrôle d'origine des requêtes qui écrivent (piège 22, étendu) : <c>Security:OriginCheck:Mode</c> = Off, Observe (défaut : journal 1120, la
/// requête passe) ou Enforce (403 <c>common.forbidden</c>). Une origine de confiance et l'absence d'<c>Origin</c> passent toujours.
/// </summary>
public class OriginCheckTests(PostgresFixture postgres) : IAsyncLifetime
{
    private const string Foreign = "https://autre-site.example";
    private string _connectionString = null!;

    public async ValueTask InitializeAsync() => _connectionString = await postgres.CreateDatabaseAsync();

    public ValueTask DisposeAsync() => ValueTask.CompletedTask;

    [Fact]
    public async Task Observe_ParDefaut_OrigineInconnue_PasseEtEstJournalisee()
    {
        var logs = new CapturedLogs();
        await using var api = CreateApi(null, logs);

        var response = await PostAsync(api.CreateClient(), Foreign);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var entry = Assert.Single(logs.Entries, e => e.EventId == 1120);
        Assert.Equal(LogLevel.Warning, entry.Level);
        Assert.Contains(Foreign, entry.Message);
        Assert.Contains("/api/client-errors", entry.Message);
    }

    [Fact]
    public async Task Enforce_OrigineInconnue_403()
    {
        await using var api = CreateApi("Enforce");

        var response = await PostAsync(api.CreateClient(), Foreign);

        await InSeconds.IntegrationTests.Catalogue.CatalogueApi.AssertProblemAsync(response, HttpStatusCode.Forbidden, "common.forbidden");
    }

    [Theory]
    [InlineData(ApiFactory.FrontOrigin)]
    [InlineData(null)]
    public async Task Enforce_OrigineDeConfianceOuSansOrigin_Passe(string? origin)
    {
        var logs = new CapturedLogs();
        await using var api = CreateApi("Enforce", logs);

        var response = await PostAsync(api.CreateClient(), origin);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.DoesNotContain(logs.Entries, e => e.EventId == 1120);
    }

    [Fact]
    public async Task Enforce_LectureEtRapportsCsp_NonControles()
    {
        await using var api = CreateApi("Enforce");
        var client = api.CreateClient();

        using var get = new HttpRequestMessage(HttpMethod.Get, "/health");
        get.Headers.Add("Origin", Foreign);
        using var csp = new HttpRequestMessage(HttpMethod.Post, "/api/csp-reports") { Content = JsonContent.Create(new { }) };
        csp.Headers.Add("Origin", Foreign);

        Assert.Equal(HttpStatusCode.OK, (await client.SendAsync(get, TestContext.Current.CancellationToken)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await client.SendAsync(csp, TestContext.Current.CancellationToken)).StatusCode);
    }

    [Fact]
    public async Task Off_OrigineInconnue_PasseSansJournal()
    {
        var logs = new CapturedLogs();
        await using var api = CreateApi("Off", logs);

        var response = await PostAsync(api.CreateClient(), Foreign);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.DoesNotContain(logs.Entries, e => e.EventId == 1120);
    }

    [Fact]
    public async Task CorpsTropGrosSurLesRoutesPubliques_Refuse()
    {
        await using var api = CreateApi("Off");
        var client = api.CreateClient();
        var huge = new string('a', 200 * 1024);

        var reports = await client.PostAsJsonAsync("/api/client-errors", new { source = "js", message = "x", stack = huge }, TestContext.Current.CancellationToken);
        var csp = await client.PostAsync("/api/csp-reports", new StringContent(huge), TestContext.Current.CancellationToken);

        Assert.NotEqual(HttpStatusCode.NoContent, reports.StatusCode);
        Assert.True((int)reports.StatusCode >= 400);
        Assert.True((int)csp.StatusCode == 413 || csp.StatusCode == HttpStatusCode.NoContent, $"csp : {csp.StatusCode}");
    }

    private ApiFactory CreateApi(string? mode, CapturedLogs? logs = null) =>
        new(_connectionString, services =>
        {
            if (logs is not null)
                services.AddSingleton<ILoggerProvider>(logs);
        }, mode is null ? null : new Dictionary<string, string> { ["Security:OriginCheck:Mode"] = mode });

    private static Task<HttpResponseMessage> PostAsync(HttpClient client, string? origin)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/api/client-errors") { Content = JsonContent.Create(new { source = "js", message = "boom" }) };
        if (origin is not null)
            request.Headers.Add("Origin", origin);
        return client.SendAsync(request, TestContext.Current.CancellationToken);
    }
}
