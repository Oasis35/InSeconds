using System.Net;
using System.Text.Json;
using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Modules.Catalogue.Domain;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using static InSeconds.IntegrationTests.Catalogue.CatalogueApi;

namespace InSeconds.IntegrationTests.Catalogue;

/// <summary>
/// Les routes admin des clips YouTube (liste des détails par le cache, aperçu d'une adresse, pose et retrait d'un clip, bouton « Chercher les clips ») sur le
/// faux YouTube : la configuration (clé et interrupteur général, décision 10), les erreurs, ce qui est enregistré, et ce qu'aucun journal ne contient.
/// </summary>
public class CandidateVideosTests(PostgresFixture postgres)
{
    private const string Videos = "/api/admin/catalogue/candidates/videos";
    private const string Preview = "/api/admin/catalogue/youtube/preview";
    private const string FindClipsRoute = "/api/admin/catalogue/youtube/find-clips";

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

    /// <summary>Un candidat lu, avec ou sans clip noté (<c>state</c> : 0 trouvé, 1 ambigu, 2 introuvable, 3 retiré).</summary>
    private static Task<int> InsertAsync(CatalogueApi app, long deezerId, string? videoId = null, int? state = null) =>
        app.Api.ScalarAsync<int>(
            "INSERT INTO catalogue.candidates (id, deezer_track_id, status, artist, title, preview_status, created_at, youtube_video_id, youtube_state) " +
            $"VALUES (nextval('catalogue.candidates_hilo'), {deezerId}, 1, 'Artiste {deezerId}', 'Titre {deezerId}', 1, now(), " +
            $"{(videoId is null ? "NULL" : $"'{videoId}'")}, {state?.ToString() ?? "NULL"}) RETURNING id")!;

    private static int Requests(CatalogueApi app, string path) => app.Api.FakeYouTube.Requests.Count(r => r.Contains(path, StringComparison.Ordinal));

    private static Task<string?> VideoIdAsync(CatalogueApi app, int id) =>
        app.Api.ScalarAsync<string?>($"SELECT youtube_video_id FROM catalogue.candidates WHERE id = {id}");

    private static Task<short?> StateAsync(CatalogueApi app, int id) =>
        app.Api.ScalarAsync<short?>($"SELECT youtube_state FROM catalogue.candidates WHERE id = {id}");

    private static async Task<JsonElement> ReadAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await response.Content.ReadFromJsonAsync<JsonElement>(Ct);
    }

    private static HttpResponseMessage Unavailable() => new(HttpStatusCode.ServiceUnavailable);

    private static string Route(int id) => $"/api/admin/catalogue/candidates/{id}/video";

    [Fact]
    public async Task ListeSansCle_NonConfiguree_AucunAppelYouTube()
    {
        await using var app = await CreateAsync(On, null, ("YouTube:ApiKey", ""));
        await InsertAsync(app, 1, "found000001", 0);

        var body = await ReadAsync(await app.Admin().GetAsync(Videos, Ct));

        Assert.False(body.GetProperty("configured").GetBoolean());
        Assert.False(body.GetProperty("unavailable").GetBoolean());
        Assert.Equal(0, body.GetProperty("items").GetArrayLength());
        Assert.Empty(app.Api.FakeYouTube.Requests);
    }

    [Fact]
    public async Task ListeInterrupteurGeneralFerme_NonConfiguree_AucunAppelYouTube()
    {
        await using var app = await CreateAsync();
        await InsertAsync(app, 1, "found000001", 0);

        var body = await ReadAsync(await app.Admin().GetAsync(Videos, Ct));

        Assert.False(body.GetProperty("configured").GetBoolean());
        Assert.Equal(0, body.GetProperty("items").GetArrayLength());
        Assert.Empty(app.Api.FakeYouTube.Requests);
    }

    [Fact]
    public async Task Liste_UnSeulAppelPourTouteLaListe_SeulsLesCandidatsAvecIdentifiant()
    {
        await using var app = await CreateAsync(On);
        var a = await InsertAsync(app, 1, "found000001", 0);
        var b = await InsertAsync(app, 2, "found000002", 1);
        await InsertAsync(app, 3, null, 3);
        await InsertAsync(app, 4);

        var body = await ReadAsync(await app.Admin().GetAsync(Videos, Ct));

        Assert.True(body.GetProperty("configured").GetBoolean());
        Assert.False(body.GetProperty("unavailable").GetBoolean());
        var items = body.GetProperty("items").EnumerateArray().ToList();
        Assert.Equal([a, b], items.Select(i => i.GetProperty("candidateId").GetInt32()).Order());
        var first = items.Single(i => i.GetProperty("candidateId").GetInt32() == a);
        Assert.Equal("found000001", first.GetProperty("videoId").GetString());
        Assert.Equal("E2E Clip found000001", first.GetProperty("title").GetString());
        Assert.Equal("E2E Channel", first.GetProperty("channel").GetString());
        Assert.Equal(1000000, first.GetProperty("views").GetInt64());
        Assert.Equal(213, first.GetProperty("durationSeconds").GetInt32());
        Assert.True(first.GetProperty("embeddable").GetBoolean());
        Assert.False(first.GetProperty("stale").GetBoolean());
        Assert.Equal(1, Requests(app, "/videos"));
        Assert.Equal(0, Requests(app, "/search"));
    }

    [Fact]
    public async Task Liste_VideoDisparue_EstAbsente_SansEtreUnePanne()
    {
        await using var app = await CreateAsync(On);
        await InsertAsync(app, 1, "gone0000001", 0);
        var kept = await InsertAsync(app, 2, "found000002", 0);

        var body = await ReadAsync(await app.Admin().GetAsync(Videos, Ct));

        Assert.Equal([kept], body.GetProperty("items").EnumerateArray().Select(i => i.GetProperty("candidateId").GetInt32()));
        Assert.False(body.GetProperty("unavailable").GetBoolean());
    }

    [Fact]
    public async Task Liste_PanneAvecValeurEnCache_ServieMarqueePerimee()
    {
        await using var app = await CreateAsync(On);
        await InsertAsync(app, 1, "found000001", 0);
        await ReadAsync(await app.Admin().GetAsync(Videos, Ct));
        app.Time.Advance(TimeSpan.FromHours(25));
        app.Api.FakeYouTube.Intercept = (_, _) => Task.FromResult<HttpResponseMessage?>(Unavailable());

        var body = await ReadAsync(await app.Admin().GetAsync(Videos, Ct));

        var item = Assert.Single(body.GetProperty("items").EnumerateArray());
        Assert.True(item.GetProperty("stale").GetBoolean());
        Assert.False(body.GetProperty("unavailable").GetBoolean());
    }

    [Fact]
    public async Task Liste_PanneSansCache_IndisponibleEtListeVide()
    {
        await using var app = await CreateAsync(On);
        await InsertAsync(app, 1, "found000001", 0);
        app.Api.FakeYouTube.Intercept = (_, _) => Task.FromResult<HttpResponseMessage?>(Unavailable());

        var body = await ReadAsync(await app.Admin().GetAsync(Videos, Ct));

        Assert.True(body.GetProperty("configured").GetBoolean());
        Assert.True(body.GetProperty("unavailable").GetBoolean());
        Assert.Equal(0, body.GetProperty("items").GetArrayLength());
    }

    [Theory]
    [InlineData("https://www.youtube.com/watch?v=found000001")]
    [InlineData("https://youtu.be/found000001")]
    [InlineData("found000001")]
    public async Task Apercu_AdresseOuIdentifiantSeul_RendLesDetailsSansRienEnregistrer(string value)
    {
        await using var app = await CreateAsync(On);
        var id = await InsertAsync(app, 1);

        var body = await ReadAsync(await app.Admin().PostAsJsonAsync(Preview, new { value }, Ct));

        Assert.Equal("found000001", body.GetProperty("videoId").GetString());
        Assert.Equal("E2E Clip found000001", body.GetProperty("title").GetString());
        Assert.Equal("E2E Channel", body.GetProperty("channel").GetString());
        Assert.Equal(213, body.GetProperty("durationSeconds").GetInt32());
        Assert.True(body.GetProperty("embeddable").GetBoolean());
        Assert.False(body.TryGetProperty("candidateId", out _));
        Assert.Null(await VideoIdAsync(app, id));
        Assert.Equal(1, Requests(app, "/videos"));
    }

    [Fact]
    public async Task Apercu_LienInvalide_400_AucuneRequete()
    {
        await using var app = await CreateAsync(On);

        await AssertProblemAsync(
            await app.Admin().PostAsJsonAsync(Preview, new { value = "https://youtube.com.evil.com/watch?v=found000001" }, Ct),
            HttpStatusCode.BadRequest, "catalogue.youtube_invalid_link");

        Assert.Empty(app.Api.FakeYouTube.Requests);
    }

    [Fact]
    public async Task Apercu_VideoInconnue_422()
    {
        await using var app = await CreateAsync(On);

        await AssertProblemAsync(
            await app.Admin().PostAsJsonAsync(Preview, new { value = "gone0000001" }, Ct),
            HttpStatusCode.UnprocessableEntity, "catalogue.youtube_video_not_found");
    }

    [Fact]
    public async Task Apercu_Panne_503Indisponible()
    {
        await using var app = await CreateAsync(On);
        app.Api.FakeYouTube.Intercept = (_, _) => Task.FromResult<HttpResponseMessage?>(Unavailable());

        await AssertProblemAsync(
            await app.Admin().PostAsJsonAsync(Preview, new { value = "found000001" }, Ct),
            HttpStatusCode.ServiceUnavailable, "catalogue.youtube_unavailable");
    }

    [Fact]
    public async Task Apercu_QuotaEpuise_503Quota()
    {
        await using var app = await CreateAsync(On);
        app.Api.FakeYouTube.Intercept = (_, _) => Task.FromResult<HttpResponseMessage?>(new HttpResponseMessage(HttpStatusCode.Forbidden)
        {
            Content = new StringContent("""{"error":{"code":403,"errors":[{"reason":"quotaExceeded"}]}}""", System.Text.Encoding.UTF8, "application/json"),
        });

        await AssertProblemAsync(
            await app.Admin().PostAsJsonAsync(Preview, new { value = "found000001" }, Ct),
            HttpStatusCode.ServiceUnavailable, "catalogue.youtube_quota_exceeded");
    }

    [Fact]
    public async Task Apercu_NonConfigure_503_AucuneRequete()
    {
        await using var app = await CreateAsync();

        await AssertProblemAsync(
            await app.Admin().PostAsJsonAsync(Preview, new { value = "found000001" }, Ct),
            HttpStatusCode.ServiceUnavailable, "catalogue.youtube_not_configured");

        Assert.Empty(app.Api.FakeYouTube.Requests);
    }

    [Fact]
    public async Task Pose_RemplaceUnIdentifiantAmbigu_EtatTrouve_NeCherchePas_RendLesDetails()
    {
        await using var app = await CreateAsync(On);
        var id = await InsertAsync(app, 1, "ambigA1xxxx", 1);

        var body = await ReadAsync(await app.Admin().PutAsJsonAsync(Route(id), new { value = "https://youtu.be/found000001" }, Ct));

        Assert.Equal(id, body.GetProperty("candidateId").GetInt32());
        Assert.Equal("found000001", body.GetProperty("videoId").GetString());
        Assert.False(body.GetProperty("stale").GetBoolean());
        Assert.Equal("found000001", await VideoIdAsync(app, id));
        Assert.Equal((short?)0, await StateAsync(app, id));
        Assert.Equal(0, Requests(app, "/search"));
    }

    [Fact]
    public async Task Pose_PeutRemplacerUnClipRetire()
    {
        await using var app = await CreateAsync(On);
        var id = await InsertAsync(app, 1, null, 3);

        await ReadAsync(await app.Admin().PutAsJsonAsync(Route(id), new { value = "found000001" }, Ct));

        Assert.Equal("found000001", await VideoIdAsync(app, id));
        Assert.Equal((short?)0, await StateAsync(app, id));
    }

    [Fact]
    public async Task Pose_SansCle_503_LaLigneNeChangePas()
    {
        await using var app = await CreateAsync(On, null, ("YouTube:ApiKey", ""));
        var id = await InsertAsync(app, 1, "ambigA1xxxx", 1);

        await AssertProblemAsync(
            await app.Admin().PutAsJsonAsync(Route(id), new { value = "found000001" }, Ct),
            HttpStatusCode.ServiceUnavailable, "catalogue.youtube_not_configured");

        Assert.Equal("ambigA1xxxx", await VideoIdAsync(app, id));
        Assert.Equal((short?)1, await StateAsync(app, id));
        Assert.Empty(app.Api.FakeYouTube.Requests);
    }

    [Fact]
    public async Task Pose_CandidatInconnu_404()
    {
        await using var app = await CreateAsync(On);

        await AssertProblemAsync(
            await app.Admin().PutAsJsonAsync(Route(9999), new { value = "found000001" }, Ct),
            HttpStatusCode.NotFound, "catalogue.candidate_not_found");
    }

    [Fact]
    public async Task Pose_LienInvalide_400_VideoInconnue_422_LaLigneNeChangePas()
    {
        await using var app = await CreateAsync(On);
        var id = await InsertAsync(app, 1, "ambigA1xxxx", 1);

        await AssertProblemAsync(
            await app.Admin().PutAsJsonAsync(Route(id), new { value = "https://example.com/watch?v=found000001" }, Ct),
            HttpStatusCode.BadRequest, "catalogue.youtube_invalid_link");
        await AssertProblemAsync(
            await app.Admin().PutAsJsonAsync(Route(id), new { value = "gone0000001" }, Ct),
            HttpStatusCode.UnprocessableEntity, "catalogue.youtube_video_not_found");

        Assert.Equal("ambigA1xxxx", await VideoIdAsync(app, id));
        Assert.Equal((short?)1, await StateAsync(app, id));
    }

    [Fact]
    public async Task Pose_Panne_503_LaLigneNeChangePas()
    {
        await using var app = await CreateAsync(On);
        var id = await InsertAsync(app, 1, "ambigA1xxxx", 1);
        app.Api.FakeYouTube.Intercept = (_, _) => Task.FromResult<HttpResponseMessage?>(Unavailable());

        await AssertProblemAsync(
            await app.Admin().PutAsJsonAsync(Route(id), new { value = "found000001" }, Ct),
            HttpStatusCode.ServiceUnavailable, "catalogue.youtube_unavailable");

        Assert.Equal("ambigA1xxxx", await VideoIdAsync(app, id));
    }

    [Fact]
    public async Task Retrait_EffaceLIdentifiant_EtatRetire_LaTacheNeLeCherchePlus_MemeSansCle()
    {
        await using var app = await CreateAsync(On, null, ("YouTube:ApiKey", ""));
        var id = await InsertAsync(app, 1, "found000001", 0);

        var response = await app.Admin().DeleteAsync(Route(id), Ct);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Null(await VideoIdAsync(app, id));
        Assert.Equal((short?)3, await StateAsync(app, id));
        await using var scope = app.Api.Services.CreateAsyncScope();
        var targets = await scope.ServiceProvider.GetRequiredService<ICandidateStore>().ListClipTargetsAsync(10, app.Time.GetUtcNow(), Ct);
        Assert.DoesNotContain(targets, t => t.CandidateId == id);
        Assert.Empty(app.Api.FakeYouTube.Requests);
    }

    [Fact]
    public async Task Retrait_CandidatInconnu_404()
    {
        await using var app = await CreateAsync(On);

        await AssertProblemAsync(await app.Admin().DeleteAsync(Route(9999), Ct), HttpStatusCode.NotFound, "catalogue.candidate_not_found");
    }

    /// <summary>Retient la recherche (le faux YouTube ne répond qu'une fois <see cref="Gate"/> libérée) pour prouver que la route n'attend pas le passage.</summary>
    private sealed class Gate
    {
        private readonly TaskCompletionSource _release = new(TaskCreationOptions.RunContinuationsAsynchronously);

        public void Release() => _release.TrySetResult();

        public void Hold(CatalogueApi app) =>
            app.Api.FakeYouTube.Intercept = async (request, ct) =>
            {
                if (request.RequestUri!.AbsolutePath.EndsWith("/search", StringComparison.Ordinal))
                    await _release.Task.WaitAsync(ct);
                return null;
            };
    }

    [Fact]
    public async Task ChercherLesClips_RendLeNombreMisEnFileSansAttendreLePassage_PuisLePassageTourne_IgnoreLInterrupteurAutomatique()
    {
        var logs = new CapturingLoggerProvider();
        await using var app = await CreateAsync(On, s => s.AddSingleton<ILoggerProvider>(logs));
        var gate = new Gate();
        gate.Hold(app);
        var id = await InsertAsync(app, 1);
        await InsertAsync(app, 2);

        // La recherche est retenue : la réponse arrive pourtant tout de suite, avec le nombre de candidats en file.
        var body = await ReadAsync(await app.Admin().PostAsync(FindClipsRoute, null, Ct));

        Assert.Equal(2, body.GetProperty("count").GetInt32());
        Assert.Null(await StateAsync(app, id));
        gate.Release();
        await Waiting.UntilAsync(() => StateAsync(app, id), s => s is not null, "Le passage en arrière-plan n'a pas tourné.", Ct);
        Assert.Equal(2, Requests(app, "/search"));
        // Le message est publié sans cascade du compte rendu : aucun message « sans route ».
        Assert.DoesNotContain(logs.Messages, m => m.Contains("FindClipsReport", StringComparison.Ordinal));
    }

    [Fact]
    public async Task ChercherLesClips_DeuxClicsDeSuite_UneSeuleRechercheParCandidat()
    {
        await using var app = await CreateAsync(On);
        var gate = new Gate();
        gate.Hold(app);
        var id = await InsertAsync(app, 1);

        await ReadAsync(await app.Admin().PostAsync(FindClipsRoute, null, Ct));
        await ReadAsync(await app.Admin().PostAsync(FindClipsRoute, null, Ct));
        await Waiting.UntilAsync(() => Task.FromResult(Requests(app, "/search")), n => n >= 1, "La recherche n'est jamais partie.", Ct);
        // La première recherche est retenue : un passage parallèle aurait déjà envoyé la sienne.
        Assert.Equal(1, Requests(app, "/search"));

        gate.Release();
        await Waiting.UntilAsync(() => StateAsync(app, id), s => s is not null, "Le passage n'a pas tourné.", Ct);
        // Les deux messages sont traités : le second n'a rien cherché.
        await Waiting.MessagesHandledAsync(app.Api, Ct);
        Assert.Equal(1, Requests(app, "/search"));
    }

    [Fact]
    public async Task ChercherLesClips_AucunCandidatACherche_CountZero_RienNEstMisEnFile()
    {
        await using var app = await CreateAsync(On);
        await InsertAsync(app, 1, "found000001", 0);

        var body = await ReadAsync(await app.Admin().PostAsync(FindClipsRoute, null, Ct));

        Assert.Equal(0, body.GetProperty("count").GetInt32());
        await Waiting.MessagesHandledAsync(app.Api, Ct);
        Assert.Empty(app.Api.FakeYouTube.Requests);
    }

    [Fact]
    public async Task ChercherLesClips_LeCountEstPlafonneParMaxSearchesPerRun()
    {
        await using var app = await CreateAsync(On, null, ("Catalogue:Youtube:MaxSearchesPerRun", "2"));
        for (var n = 1; n <= 3; n++)
            await InsertAsync(app, n);

        var body = await ReadAsync(await app.Admin().PostAsync(FindClipsRoute, null, Ct));

        Assert.Equal(2, body.GetProperty("count").GetInt32());
    }

    [Fact]
    public async Task ChercherLesClips_NonConfigure_503_AucuneRequete()
    {
        await using var app = await CreateAsync();
        await InsertAsync(app, 1);

        await AssertProblemAsync(await app.Admin().PostAsync(FindClipsRoute, null, Ct), HttpStatusCode.ServiceUnavailable, "catalogue.youtube_not_configured");

        Assert.Empty(app.Api.FakeYouTube.Requests);
    }

    [Fact]
    public async Task ChercherLesClips_PorteDuQuotaFermee_503Quota_RienNEstMisEnFile()
    {
        await using var app = await CreateAsync(On);
        await InsertAsync(app, 1);
        app.Api.Services.GetRequiredService<SearchQuotaGate>().MarkExhausted();

        await AssertProblemAsync(await app.Admin().PostAsync(FindClipsRoute, null, Ct), HttpStatusCode.ServiceUnavailable, "catalogue.youtube_quota_exceeded");

        await Waiting.MessagesHandledAsync(app.Api, Ct);
        Assert.Empty(app.Api.FakeYouTube.Requests);
    }

    [Fact]
    public async Task ListeDesCandidats_PorteLIdentifiantEtLEtatDuClip()
    {
        await using var app = await CreateAsync(On);
        var found = await InsertAsync(app, 1, "found000001", 0);
        var ambiguous = await InsertAsync(app, 2, "ambigA1xxxx", 1);
        var missing = await InsertAsync(app, 3, null, 2);
        var cleared = await InsertAsync(app, 4, null, 3);
        var none = await InsertAsync(app, 5);

        var items = (await app.Admin().GetFromJsonAsync<List<JsonElement>>("/api/admin/catalogue/candidates", Ct))!;

        JsonElement Of(int id) => items.Single(i => i.GetProperty("id").GetInt32() == id);
        Assert.Equal("found000001", Of(found).GetProperty("youtubeVideoId").GetString());
        Assert.Equal("found", Of(found).GetProperty("youtubeState").GetString());
        Assert.Equal("ambiguous", Of(ambiguous).GetProperty("youtubeState").GetString());
        Assert.Equal("missing", Of(missing).GetProperty("youtubeState").GetString());
        Assert.Equal("cleared", Of(cleared).GetProperty("youtubeState").GetString());
        Assert.Null(Of(missing).GetProperty("youtubeVideoId").GetString());
        Assert.Null(Of(none).GetProperty("youtubeState").GetString());
    }

    [Fact]
    public async Task AucunJournalNeContientIdentifiantDeVideoNiCle()
    {
        var logs = new CapturingLoggerProvider();
        await using var app = await CreateAsync(On, s => s.AddSingleton<ILoggerProvider>(logs));
        var id = await InsertAsync(app, 1, "ambigA1xxxx", 1);
        var gone = await InsertAsync(app, 2, "gone0000001", 0);

        await app.Admin().GetAsync(Videos, Ct);
        await app.Admin().PostAsJsonAsync(Preview, new { value = "found000001" }, Ct);
        await app.Admin().PutAsJsonAsync(Route(id), new { value = "found000001" }, Ct);
        await app.Admin().PutAsJsonAsync(Route(gone), new { value = "gone0000001" }, Ct);
        await app.Admin().DeleteAsync(Route(id), Ct);

        foreach (var message in logs.Messages)
        {
            Assert.DoesNotContain("found000001", message, StringComparison.Ordinal);
            Assert.DoesNotContain("ambigA1xxxx", message, StringComparison.Ordinal);
            Assert.DoesNotContain("gone0000001", message, StringComparison.Ordinal);
            Assert.DoesNotContain("test-key", message, StringComparison.Ordinal);
            Assert.DoesNotContain("E2E Clip", message, StringComparison.Ordinal);
        }
    }
}
