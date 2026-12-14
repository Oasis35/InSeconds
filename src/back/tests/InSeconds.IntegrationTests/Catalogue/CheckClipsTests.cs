using System.Net;
using System.Net.Http.Json;
using System.Text;
using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Modules.Catalogue.Domain;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using static InSeconds.IntegrationTests.Catalogue.CatalogueApi;

namespace InSeconds.IntegrationTests.Catalogue;

/// <summary>
/// La vérification des identifiants de clips (tâche <c>catalogue-youtube-clips</c>) sur le faux YouTube : ce qui est relu, ce qui est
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
    private static Task<int> InsertAsync(CatalogueApi app, string videoId, int checkedDaysAgo = 10) =>
        InsertAgedAsync(app, videoId, TimeSpan.FromDays(checkedDaysAgo));

    private static Task<int> InsertAgedAsync(CatalogueApi app, string videoId, TimeSpan age)
    {
        var checkedAt = CatalogueApi.Start.Add(-age).UtcDateTime.ToString("O");
        return app.Api.ScalarAsync<int>(
            "INSERT INTO catalogue.candidates (id, deezer_track_id, status, artist, title, preview_status, created_at, youtube_video_id, youtube_state, youtube_checked_at) " +
            $"VALUES (nextval('catalogue.candidates_hilo'), {Math.Abs(videoId.GetHashCode())}, 1, 'A', 'T', 1, now(), '{videoId}', 0, '{checkedAt}') RETURNING id")!;
    }

    private static async Task<Dictionary<string, int>> RunJobAsync(CatalogueApi app)
    {
        await using var scope = app.Api.Services.CreateAsyncScope();
        return Assert.IsType<Dictionary<string, int>>(await scope.ServiceProvider.GetRequiredService<CheckClipsRunner>().RunAsync(Ct));
    }

    private static int VideoRequests(CatalogueApi app) => app.Api.FakeYouTube.Requests.Count(r => r.Contains("/videos", StringComparison.Ordinal));

    private static Task<string?> VideoIdAsync(CatalogueApi app, int id) =>
        app.Api.ScalarAsync<string?>($"SELECT youtube_video_id FROM catalogue.candidates WHERE id = {id}");

    private static Task<short?> StateAsync(CatalogueApi app, int id) =>
        app.Api.ScalarAsync<short?>($"SELECT youtube_state FROM catalogue.candidates WHERE id = {id}");

    private static Task<DateTime> CheckedAtAsync(CatalogueApi app, int id) =>
        app.Api.ScalarAsync<DateTime>($"SELECT youtube_checked_at FROM catalogue.candidates WHERE id = {id}");

    [Fact]
    public async Task TacheNocturne_CherchePuisVerifie_ChaqueNuit()
    {
        await using var app = await CreateAsync(On);
        var id = await InsertAsync(app, "found000001");

        await using var scope = app.Api.Services.CreateAsyncScope();
        var report = Assert.IsType<Dictionary<string, object?>>(await scope.ServiceProvider.GetRequiredService<YoutubeClipsJob>().RunAsync(Ct));

        Assert.IsType<Dictionary<string, int>>(report["find"]);
        var check = Assert.IsType<Dictionary<string, int>>(report["check"]);
        Assert.Equal(1, check["checked"]);
        Assert.Equal("found000001", await VideoIdAsync(app, id));
    }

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

    [Fact]
    public async Task UnClipVerifieIlYAUnIntervalleMoinsUneDemiHeure_EstRelu_UneMargeDUneHeure()
    {
        await using var app = await CreateAsync(On);
        var due = await InsertAgedAsync(app, "found000001", TimeSpan.FromDays(7) - TimeSpan.FromMinutes(30));
        var notDue = await InsertAgedAsync(app, "found000002", TimeSpan.FromDays(7) - TimeSpan.FromHours(2));

        var report = await RunJobAsync(app);

        Assert.Equal(1, report["checked"]);
        Assert.Equal(CatalogueApi.Start.UtcDateTime, await CheckedAtAsync(app, due));
        Assert.Equal(CatalogueApi.Start.UtcDateTime.AddDays(-7).AddHours(2), await CheckedAtAsync(app, notDue));
    }

    [Fact]
    public async Task LAdminPoseUneAutreVideoPendantLAppel_LaVideoDisparueNEffacePasLaNouvelle()
    {
        await using var app = await CreateAsync(On);
        var id = await InsertAsync(app, "gone0000001");
        // Pendant que videos.list est en vol, l'admin pose une autre vidéo sur le même candidat.
        app.Api.FakeYouTube.Intercept = async (request, _) =>
        {
            if (request.RequestUri!.AbsolutePath.EndsWith("/videos", StringComparison.Ordinal))
                await app.Api.ExecuteAsync($"UPDATE catalogue.candidates SET youtube_video_id = 'found000002', youtube_state = 0 WHERE id = {id}");
            return null;
        };

        var report = await RunJobAsync(app);

        Assert.Equal(1, report["gone"]);
        Assert.Equal("found000002", await VideoIdAsync(app, id));
        Assert.Equal((short?)0, await StateAsync(app, id));
    }

    [Fact]
    public async Task LAdminPoseUneAutreVideoPendantLAppel_LaVideoToujoursLaNeDateRienSurLaNouvelle()
    {
        await using var app = await CreateAsync(On);
        var id = await InsertAsync(app, "found000001");
        app.Api.FakeYouTube.Intercept = async (request, _) =>
        {
            if (request.RequestUri!.AbsolutePath.EndsWith("/videos", StringComparison.Ordinal))
                await app.Api.ExecuteAsync($"UPDATE catalogue.candidates SET youtube_video_id = 'found000002' WHERE id = {id}");
            return null;
        };

        await RunJobAsync(app);

        Assert.Equal("found000002", await VideoIdAsync(app, id));
        Assert.Equal(CatalogueApi.Start.AddDays(-10).UtcDateTime, await CheckedAtAsync(app, id));
    }

    [Fact]
    public async Task VideoTrouveeDisparue_LeCacheLOublie_LApercuEtLaPoseLARefusent()
    {
        await using var app = await CreateAsync(On);
        var id = await InsertAsync(app, "gone0000001");
        var gone = false;
        app.Api.FakeYouTube.Intercept = (request, _) => Task.FromResult<HttpResponseMessage?>(
            !gone && request.RequestUri!.AbsolutePath.EndsWith("/videos", StringComparison.Ordinal)
                ? new HttpResponseMessage(HttpStatusCode.OK)
                {
                    Content = new StringContent(
                        """{"items":[{"id":"gone0000001","snippet":{"title":"t","channelTitle":"c","publishedAt":"2020-01-01T00:00:00Z"},"statistics":{"viewCount":"1"},"contentDetails":{"duration":"PT3M33S"},"status":{"embeddable":true}}]}""",
                        Encoding.UTF8, "application/json"),
                }
                : null);
        var admin = app.Admin();
        var link = new VideoLink("gone0000001");
        Assert.Equal(HttpStatusCode.OK, (await admin.PostAsJsonAsync("/api/admin/catalogue/youtube/preview", link, Ct)).StatusCode);

        gone = true;
        var report = await RunJobAsync(app);

        Assert.Equal(1, report["gone"]);
        Assert.Null(await VideoIdAsync(app, id));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await admin.PostAsJsonAsync("/api/admin/catalogue/youtube/preview", link, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await admin.PutAsJsonAsync($"/api/admin/catalogue/candidates/{id}/video", link, Ct)).StatusCode);
    }

    [Theory]
    [InlineData("29")]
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
    public async Task Demarrage_VingtHuitJours_Demarre()
    {
        await using var api = new ApiFactory(await postgres.CreateDatabaseAsync(), settings: new Dictionary<string, string>
        {
            ["Catalogue:Youtube:CheckIntervalDays"] = "28",
        });

        Assert.NotNull(api.Server);
        Assert.Equal(28, api.Services.GetRequiredService<IOptionsMonitor<ClipSearchOptions>>().CurrentValue.EffectiveCheckIntervalDays);
    }

    [Fact]
    public void IntervalleInvalideAChaud_RetombeSurLeDefaut()
    {
        Assert.Equal(7, new ClipSearchOptions { CheckIntervalDays = 400 }.EffectiveCheckIntervalDays);
        Assert.Equal(7, new ClipSearchOptions { CheckIntervalDays = 0 }.EffectiveCheckIntervalDays);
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
