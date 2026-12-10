using System.Net;
using System.Text;
using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Modules.Catalogue.Domain;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using static InSeconds.IntegrationTests.Catalogue.CatalogueApi;

namespace InSeconds.IntegrationTests.Catalogue;

/// <summary>
/// La vérification hebdomadaire des identifiants de clips (tâche <c>catalogue-check-clips</c>) sur le faux YouTube : ce qui est relu, ce qui est
/// effacé, ce qu'une panne ou un quota ne change jamais (piège 16), et le contrôle de <c>CheckIntervalDays</c> au démarrage.
/// </summary>
public class CheckClipsTests(PostgresFixture postgres)
{
    private static readonly string[] On = ["Catalogue:Youtube:Enabled", "true"];

    private async Task<CatalogueApi> CreateAsync(
        string[]? settings = null, Action<IServiceCollection>? configureServices = null, params (string Key, string Value)[] more)
    {
        var merged = new Dictionary<string, string>();
        for (var i = 0; i < (settings?.Length ?? 0); i += 2)
            merged[settings![i]] = settings[i + 1];
        foreach (var (key, value) in more)
            merged[key] = value;
        var app = CatalogueApi.Create(await postgres.CreateDatabaseAsync(), merged, configureServices);
        _ = app.Api.Server;
        return app;
    }

    /// <summary>Un candidat avec son clip noté, vérifié il y a <paramref name="checkedDaysAgo"/> jours (l'horloge du test est à <see cref="CatalogueApi.Start"/>).</summary>
    private static Task<int> InsertAsync(CatalogueApi app, string videoId, int checkedDaysAgo = 10)
    {
        var checkedAt = CatalogueApi.Start.AddDays(-checkedDaysAgo).UtcDateTime.ToString("O");
        return app.Api.ScalarAsync<int>(
            "INSERT INTO catalogue.candidates (id, deezer_track_id, status, artist, title, preview_status, created_at, youtube_video_id, youtube_state, youtube_checked_at) " +
            $"VALUES (nextval('catalogue.candidates_hilo'), {Math.Abs(videoId.GetHashCode())}, 1, 'A', 'T', 1, now(), '{videoId}', 0, '{checkedAt}') RETURNING id")!;
    }

    private static async Task<Dictionary<string, int>> RunJobAsync(CatalogueApi app)
    {
        await using var scope = app.Api.Services.CreateAsyncScope();
        return Assert.IsType<Dictionary<string, int>>(await scope.ServiceProvider.GetRequiredService<CheckClipsJob>().RunAsync(Ct));
    }

    private static int VideoRequests(CatalogueApi app) => app.Api.FakeYouTube.Requests.Count(r => r.Contains("/videos", StringComparison.Ordinal));

    private static Task<string?> VideoIdAsync(CatalogueApi app, int id) =>
        app.Api.ScalarAsync<string?>($"SELECT youtube_video_id FROM catalogue.candidates WHERE id = {id}");

    private static Task<short?> StateAsync(CatalogueApi app, int id) =>
        app.Api.ScalarAsync<short?>($"SELECT youtube_state FROM catalogue.candidates WHERE id = {id}");

    private static Task<DateTime> CheckedAtAsync(CatalogueApi app, int id) =>
        app.Api.ScalarAsync<DateTime>($"SELECT youtube_checked_at FROM catalogue.candidates WHERE id = {id}");

    [Fact]
    public async Task IdentifiantToujoursEnLigne_LaDateDeVerificationAvance()
    {
        await using var app = await CreateAsync(On);
        var id = await InsertAsync(app, "found000001");

        var report = await RunJobAsync(app);

        Assert.Equal(1, report["enabled"]);
        Assert.Equal(1, report["checked"]);
        Assert.Equal(1, report["stillThere"]);
        Assert.Equal(0, report["gone"]);
        Assert.Equal("found000001", await VideoIdAsync(app, id));
        Assert.Equal(CatalogueApi.Start.UtcDateTime, await CheckedAtAsync(app, id));
    }

    [Fact]
    public async Task VideoDisparue_IdentifiantEtEtatEffaces_LeCandidatEstDeNouveauCherchable()
    {
        await using var app = await CreateAsync(On);
        var gone = await InsertAsync(app, "gone0000001");
        var kept = await InsertAsync(app, "found000001");

        var report = await RunJobAsync(app);

        Assert.Equal(1, report["gone"]);
        Assert.Equal(1, report["stillThere"]);
        Assert.Null(await VideoIdAsync(app, gone));
        Assert.Null(await StateAsync(app, gone));
        Assert.Equal("found000001", await VideoIdAsync(app, kept));
        await using var scope = app.Api.Services.CreateAsyncScope();
        var targets = await scope.ServiceProvider.GetRequiredService<ICandidateStore>().ListClipTargetsAsync(10, app.Time.GetUtcNow(), Ct);
        Assert.Contains(targets, t => t.CandidateId == gone);
        Assert.DoesNotContain(targets, t => t.CandidateId == kept);
    }

    [Fact]
    public async Task IdentifiantVerifieIlYATroisJours_NEstPasRelu()
    {
        await using var app = await CreateAsync(On);
        var id = await InsertAsync(app, "found000001", checkedDaysAgo: 3);

        var report = await RunJobAsync(app);

        Assert.Equal(1, report["enabled"]);
        Assert.Equal(0, report["checked"]);
        Assert.Empty(app.Api.FakeYouTube.Requests);
        Assert.Equal(CatalogueApi.Start.AddDays(-3).UtcDateTime, await CheckedAtAsync(app, id));
    }

    [Fact]
    public async Task CentVingtIdentifiants_TroisAppelsVideos()
    {
        await using var app = await CreateAsync(On);
        for (var n = 0; n < 120; n++)
            await InsertAsync(app, $"found{n:D6}");

        var report = await RunJobAsync(app);

        Assert.Equal(120, report["checked"]);
        Assert.Equal(120, report["stillThere"]);
        Assert.Equal(3, VideoRequests(app));
    }

    [Fact]
    public async Task Panne_RienNeChange_LeRapportLeDit()
    {
        await using var app = await CreateAsync(On);
        app.Api.FakeYouTube.Intercept = (_, _) => Task.FromResult<HttpResponseMessage?>(new HttpResponseMessage(HttpStatusCode.ServiceUnavailable));
        var gone = await InsertAsync(app, "gone0000001");
        var kept = await InsertAsync(app, "found000001");

        var report = await RunJobAsync(app);

        Assert.Equal(1, report["unavailable"]);
        Assert.Equal(0, report["gone"]);
        Assert.Equal("gone0000001", await VideoIdAsync(app, gone));
        Assert.Equal(CatalogueApi.Start.AddDays(-10).UtcDateTime, await CheckedAtAsync(app, kept));
    }

    [Fact]
    public async Task QuotaEpuise_RienNeChange_LaPorteDeRechercheResteOuverte()
    {
        await using var app = await CreateAsync(On);
        app.Api.FakeYouTube.Intercept = (_, _) => Task.FromResult<HttpResponseMessage?>(new HttpResponseMessage(HttpStatusCode.Forbidden)
        {
            Content = new StringContent("""{"error":{"code":403,"errors":[{"reason":"quotaExceeded"}]}}""", Encoding.UTF8, "application/json"),
        });
        var gone = await InsertAsync(app, "gone0000001");
        var kept = await InsertAsync(app, "found000001");

        var report = await RunJobAsync(app);

        Assert.Equal(1, report["quotaExhausted"]);
        Assert.Equal(0, report["gone"]);
        Assert.Equal("gone0000001", await VideoIdAsync(app, gone));
        Assert.Equal(CatalogueApi.Start.AddDays(-10).UtcDateTime, await CheckedAtAsync(app, kept));
        Assert.False(app.Api.Services.GetRequiredService<SearchQuotaGate>().IsExhausted);
    }

    [Fact]
    public async Task InterrupteurFerme_AucuneRequete_RapportDesactive()
    {
        await using var app = await CreateAsync();
        await InsertAsync(app, "gone0000001");

        var report = await RunJobAsync(app);

        Assert.Equal(0, report["enabled"]);
        Assert.Empty(app.Api.FakeYouTube.Requests);
    }

    [Fact]
    public async Task CleAbsente_AucuneRequete_RapportDesactive()
    {
        await using var app = await CreateAsync(On, null, ("YouTube:ApiKey", ""));
        await InsertAsync(app, "gone0000001");

        var report = await RunJobAsync(app);

        Assert.Equal(0, report["enabled"]);
        Assert.Empty(app.Api.FakeYouTube.Requests);
    }

    [Fact]
    public async Task AucunJournalNeContientUnIdentifiantDeVideo()
    {
        var logs = new CapturingLoggerProvider();
        await using var app = await CreateAsync(On, s => s.AddSingleton<ILoggerProvider>(logs));
        await InsertAsync(app, "gone0000001");
        await InsertAsync(app, "found000001");

        await RunJobAsync(app);

        Assert.Contains(logs.Messages, m => m.Contains("Vérification des clips", StringComparison.Ordinal));
        foreach (var message in logs.Messages)
        {
            Assert.DoesNotContain("gone0000001", message, StringComparison.Ordinal);
            Assert.DoesNotContain("found000001", message, StringComparison.Ordinal);
            Assert.DoesNotContain("test-key", message, StringComparison.Ordinal);
        }
    }

    [Theory]
    [InlineData("30")]
    [InlineData("0")]
    [InlineData("100")]
    public async Task Demarrage_IntervalleDeVerificationHorsLimites_RefuseDeDemarrer(string days)
    {
        await using var api = new ApiFactory(await postgres.CreateDatabaseAsync(), settings: new Dictionary<string, string>
        {
            ["Catalogue:Youtube:CheckIntervalDays"] = days,
        });

        var exception = Assert.ThrowsAny<Exception>(() => api.Server);

        var validation = Assert.Single(Unwrap(exception).OfType<OptionsValidationException>());
        Assert.Contains("Catalogue:Youtube:CheckIntervalDays", validation.Message, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Demarrage_VingtNeufJours_Demarre()
    {
        await using var api = new ApiFactory(await postgres.CreateDatabaseAsync(), settings: new Dictionary<string, string>
        {
            ["Catalogue:Youtube:CheckIntervalDays"] = "29",
        });

        Assert.NotNull(api.Server);
        Assert.Equal(29, api.Services.GetRequiredService<IOptionsMonitor<YoutubeOptions>>().CurrentValue.EffectiveCheckIntervalDays);
    }

    [Fact]
    public void IntervalleInvalideAChaud_RetombeSurLeDefaut()
    {
        Assert.Equal(7, new YoutubeOptions { CheckIntervalDays = 400 }.EffectiveCheckIntervalDays);
        Assert.Equal(7, new YoutubeOptions { CheckIntervalDays = 0 }.EffectiveCheckIntervalDays);
    }

    private static IEnumerable<Exception> Unwrap(Exception exception)
    {
        for (Exception? e = exception; e is not null; e = e.InnerException)
        {
            yield return e;
            if (e is AggregateException aggregate)
                foreach (var inner in aggregate.InnerExceptions.SelectMany(Unwrap))
                    yield return inner;
        }
    }

    private static CancellationToken Ct => TestContext.Current.CancellationToken;
}
