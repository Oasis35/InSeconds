using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Testing.YouTube;
using InSeconds.YouTube;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Wolverine;
using static InSeconds.IntegrationTests.Catalogue.CatalogueApi;

namespace InSeconds.IntegrationTests.Catalogue;

/// <summary>
/// La recherche des clips YouTube (tâche <c>catalogue-youtube-clips</c> et message de lecture d'un candidat) sur le faux YouTube : les interrupteurs et la clé,
/// ce qu'une passe enregistre, le quota épuisé, la panne, et ce qu'aucun journal ne doit contenir (pièges 36 et 56).
/// </summary>
public partial class FindClipsTests(PostgresFixture postgres)
{
    private static readonly string[] On = ["Catalogue:Youtube:Enabled", "true", "Catalogue:Youtube:FindClipsEnabled", "true"];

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

    private static Task<int> InsertAsync(CatalogueApi app, long deezerId, string? artist = null, int? rank = null) =>
        app.Api.ScalarAsync<int>(
            "INSERT INTO catalogue.candidates (id, deezer_track_id, status, artist, title, rank, preview_status, created_at) " +
            $"VALUES (nextval('catalogue.candidates_hilo'), {deezerId}, 1, '{artist ?? $"Artiste {deezerId}"}', 'Titre {deezerId}', {rank?.ToString() ?? "NULL"}, 1, now()) RETURNING id")!;

    [GeneratedRegex(@"Artiste (\d+)")]
    private static partial Regex ArtistNumber();

    private static HttpResponseMessage Json(string body) => new(HttpStatusCode.OK) { Content = new StringContent(body, Encoding.UTF8, "application/json") };

    private static string VideoJson(string id, string title, string channel) => $$$"""
        {"id":"{{{id}}}","snippet":{"title":"{{{title}}}","channelTitle":"{{{channel}}}","publishedAt":"2020-01-01T00:00:00Z"},
         "statistics":{"viewCount":"1000000"},"contentDetails":{"duration":"PT3M33S"},"status":{"embeddable":true}}
        """;

    /// <summary>
    /// La recherche d'« Artiste N » rend la vidéo <c>vidN</c> (de 11 caractères) ; <c>/videos</c> la décrit comme « Artiste N - Titre N » de la chaîne
    /// « Artiste N ». Les mots-clés du faux (<c>missing</c>, <c>quota</c>, <c>down</c>, <c>ambiguous</c>) gardent leur comportement. <paramref name="before"/> s'exécute à chaque recherche.
    /// </summary>
    private static void ServeMatching(CatalogueApi app, Func<string, Task>? before = null) =>
        app.Api.FakeYouTube.Intercept = async (request, _) =>
        {
            var path = request.RequestUri!.AbsolutePath;
            var query = request.RequestUri.Query;
            if (path.EndsWith("/search", StringComparison.Ordinal))
            {
                var q = Uri.UnescapeDataString(query).Replace('+', ' ');
                if (before is not null)
                    await before(q);
                if (ArtistNumber().Match(q) is { Success: true } m && !Regex.IsMatch(q, "missing|quota|down|ambiguous"))
                    return Json("{\"items\":[{\"id\":{\"videoId\":\"" + $"vid{m.Groups[1].Value}".PadRight(11, 'x') + "\"}}]}");
                return null;
            }

            if (path.EndsWith("/videos", StringComparison.Ordinal))
            {
                var ids = Regex.Match(query, "id=([^&]*)").Groups[1].Value.Split("%2C", StringSplitOptions.RemoveEmptyEntries)
                    .SelectMany(part => part.Split(','))
                    .Where(id => id.StartsWith("vid", StringComparison.Ordinal));
                var items = ids.Select(id =>
                {
                    var n = Regex.Match(id, @"vid(\d+)").Groups[1].Value;
                    return VideoJson(id, $"Artiste {n} - Titre {n}", $"Artiste {n}");
                });
                return Json("{\"items\":[" + string.Join(",", items) + "]}");
            }

            return null;
        };

    private static async Task<Dictionary<string, int>> RunJobAsync(CatalogueApi app)
    {
        await using var scope = app.Api.Services.CreateAsyncScope();
        return Assert.IsType<Dictionary<string, int>>(await scope.ServiceProvider.GetRequiredService<FindClipsRunner>().RunAsync(Ct));
    }

    private static async Task<FindClipsReport> InvokeAsync(CatalogueApi app, FindClips command)
    {
        await using var scope = app.Api.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<IMessageBus>().InvokeAsync<FindClipsReport>(command, Ct);
    }

    private static async Task LookupAsync(CatalogueApi app, params int[] ids)
    {
        await using var scope = app.Api.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<IMessageBus>().InvokeAsync(new LookupCandidateVideos(ids), Ct);
    }

    private static Task<string?> VideoIdAsync(CatalogueApi app, int id) =>
        app.Api.ScalarAsync<string?>($"SELECT youtube_video_id FROM catalogue.candidates WHERE id = {id}");

    private static Task<short?> StateAsync(CatalogueApi app, int id) =>
        app.Api.ScalarAsync<short?>($"SELECT youtube_state FROM catalogue.candidates WHERE id = {id}");

    private static Task<short> AttemptsAsync(CatalogueApi app, int id) =>
        app.Api.ScalarAsync<short>($"SELECT youtube_search_attempts FROM catalogue.candidates WHERE id = {id}");

    private static int Searches(CatalogueApi app) => app.Api.FakeYouTube.Requests.Count(r => r.Contains("/search", StringComparison.Ordinal));

    [Fact]
    public async Task InterrupteurGeneralFerme_AucuneRequete_RapportDesactive()
    {
        await using var app = await CreateAsync(["Catalogue:Youtube:FindClipsEnabled", "true"]);
        var id = await InsertAsync(app, 1);

        var report = await RunJobAsync(app);

        Assert.Equal(0, report["enabled"]);
        Assert.Empty(app.Api.FakeYouTube.Requests);
        Assert.Null(await StateAsync(app, id));
    }

    [Fact]
    public async Task RechercheAutomatiqueFermee_LaTacheEtLeMessageNeCherchentRien_LeBoutonCherche()
    {
        await using var app = await CreateAsync(["Catalogue:Youtube:Enabled", "true"]);
        ServeMatching(app);
        var id = await InsertAsync(app, 1);

        Assert.Equal(0, (await RunJobAsync(app))["enabled"]);
        await LookupAsync(app, id);
        Assert.Empty(app.Api.FakeYouTube.Requests);

        var manual = await InvokeAsync(app, new FindClips(Manual: true));

        Assert.True(manual.Enabled);
        Assert.Equal(1, manual.Searched);
        Assert.Equal((short?)0, await StateAsync(app, id));
    }

    [Fact]
    public async Task CleAbsente_AucuneRequete_MemePourLeBouton()
    {
        await using var app = await CreateAsync(On, null, ("YouTube:ApiKey", ""));
        await InsertAsync(app, 1);

        var manual = await InvokeAsync(app, new FindClips(Manual: true));
        var report = await RunJobAsync(app);

        Assert.False(manual.Enabled);
        Assert.Equal(0, report["enabled"]);
        Assert.Empty(app.Api.FakeYouTube.Requests);
    }

    [Fact]
    public async Task CandidatLu_RecoitLIdentifiantEtTrouve_EtSesDetailsAmorcentLeCache()
    {
        await using var app = await CreateAsync(On);
        ServeMatching(app);
        var id = await InsertAsync(app, 7);

        var report = await RunJobAsync(app);

        Assert.Equal(1, report["enabled"]);
        Assert.Equal(1, report["searched"]);
        Assert.Equal(1, report["found"]);
        Assert.Equal("vid7xxxxxxx", await VideoIdAsync(app, id));
        Assert.Equal((short?)0, await StateAsync(app, id));
        Assert.Equal(1, await AttemptsAsync(app, id));

        // Les détails lus par la passe sont dans le cache : les relire ne repart pas vers YouTube.
        var videosBefore = app.Api.FakeYouTube.Requests.Count(r => r.Contains("/videos", StringComparison.Ordinal));
        await using var scope = app.Api.Services.CreateAsyncScope();
        var read = await scope.ServiceProvider.GetRequiredService<VideoDetailsCache>().GetAsync(["vid7xxxxxxx"], Ct);
        Assert.True(read.Videos.ContainsKey("vid7xxxxxxx"));
        Assert.Equal(1, videosBefore);
        Assert.Equal(videosBefore, app.Api.FakeYouTube.Requests.Count(r => r.Contains("/videos", StringComparison.Ordinal)));
    }

    [Fact]
    public async Task DeuxResultatsProches_Ambigu_LePremierEstGarde()
    {
        await using var app = await CreateAsync(On);
        app.Api.FakeYouTube.Intercept = (request, _) => Task.FromResult<HttpResponseMessage?>(
            request.RequestUri!.AbsolutePath.EndsWith("/videos", StringComparison.Ordinal)
                ? Json("{\"items\":[" + VideoJson("ambigA1xxxx", "Artiste ambiguous - Titre 5", "Artiste ambiguous") + ","
                       + VideoJson("ambigB2xxxx", "Artiste ambiguous - Titre 5", "Artiste ambiguous") + "]}")
                : null);
        var id = await InsertAsync(app, 5, artist: "Artiste ambiguous");

        var report = await RunJobAsync(app);

        Assert.Equal(1, report["ambiguous"]);
        Assert.Equal((short?)1, await StateAsync(app, id));
        Assert.Equal("ambigA1xxxx", await VideoIdAsync(app, id));
    }

    [Fact]
    public async Task AucunResultat_Missing_UnEssaiCompte()
    {
        await using var app = await CreateAsync(On);
        var id = await InsertAsync(app, 3, artist: "Artiste missing");

        var report = await RunJobAsync(app);

        Assert.Equal(1, report["missing"]);
        Assert.Equal((short?)2, await StateAsync(app, id));
        Assert.Null(await VideoIdAsync(app, id));
        Assert.Equal(1, await AttemptsAsync(app, id));
        // Aucun identifiant à lire : pas de videos.list.
        Assert.DoesNotContain(app.Api.FakeYouTube.Requests, r => r.Contains("/videos", StringComparison.Ordinal));
    }

    [Fact]
    public async Task MaxSearchesPerRun_LimiteLePassage_LesMieuxClassesDAbord()
    {
        await using var app = await CreateAsync(On, null, ("Catalogue:Youtube:MaxSearchesPerRun", "2"));
        ServeMatching(app);
        var low = await InsertAsync(app, 1, rank: 100);
        var high = await InsertAsync(app, 2, rank: 900);
        var mid = await InsertAsync(app, 3, rank: 500);

        var report = await RunJobAsync(app);

        Assert.Equal(2, report["searched"]);
        Assert.NotNull(await StateAsync(app, high));
        Assert.NotNull(await StateAsync(app, mid));
        Assert.Null(await StateAsync(app, low));
    }

    [Fact]
    public async Task QuotaEpuiseAuMilieu_LePremierEstGarde_LaPorteSeFermeEtPlusRienNEstCherche()
    {
        await using var app = await CreateAsync(On);
        ServeMatching(app);
        var first = await InsertAsync(app, 1, rank: 900);
        var second = await InsertAsync(app, 2, artist: "Artiste quota", rank: 500);
        var third = await InsertAsync(app, 3, rank: 100);

        var report = await RunJobAsync(app);

        Assert.Equal(1, report["found"]);
        Assert.Equal(1, report["quotaExhausted"]);
        Assert.Equal((short?)0, await StateAsync(app, first));
        Assert.Null(await StateAsync(app, second));
        Assert.Equal(0, await AttemptsAsync(app, second));
        Assert.Null(await StateAsync(app, third));
        Assert.True(app.Api.Services.GetRequiredService<SearchQuotaGate>().IsExhausted);

        var searchesBefore = Searches(app);
        var again = await RunJobAsync(app);

        Assert.Equal(1, again["quotaExhausted"]);
        Assert.Equal(0, again["searched"]);
        Assert.Equal(searchesBefore, Searches(app));
        Assert.Null(await StateAsync(app, third));
    }

    [Fact]
    public async Task EtatDuCatalogue_DitLaFileDesClipsEtLeQuotaEpuise_ReservePasQuandLaFonctionEstFermee()
    {
        await using var app = await CreateAsync(On);
        ServeMatching(app);
        await InsertAsync(app, 1, rank: 900);
        await InsertAsync(app, 2, artist: "Artiste quota", rank: 500);
        await InsertAsync(app, 3, rank: 100);

        var before = await app.Admin().GetFromJsonAsync<CatalogueHealthResponse>("/api/admin/catalogue/health", Ct);
        Assert.Equal(3, before!.YoutubePendingCount);
        Assert.Null(before.YoutubeQuotaResumesAt);

        await RunJobAsync(app);

        var after = await app.Admin().GetFromJsonAsync<CatalogueHealthResponse>("/api/admin/catalogue/health", Ct);
        Assert.Equal(2, after!.YoutubePendingCount);
        Assert.NotNull(after.YoutubeQuotaResumesAt);
        Assert.Equal(app.Api.Services.GetRequiredService<SearchQuotaGate>().ResumesAt, after.YoutubeQuotaResumesAt);
        await using var closed = await CreateAsync();
        var off = await closed.Admin().GetFromJsonAsync<CatalogueHealthResponse>("/api/admin/catalogue/health", Ct);
        Assert.Null(off!.YoutubePendingCount);
        Assert.Null(off.YoutubeQuotaResumesAt);
    }

    [Fact]
    public async Task QuotaEpuiseALaLectureDesVideos_RienNEstEnregistre_LaPorteSeFerme()
    {
        await using var app = await CreateAsync(On);
        app.Api.FakeYouTube.Intercept = (request, _) => Task.FromResult<HttpResponseMessage?>(
            request.RequestUri!.AbsolutePath.EndsWith("/videos", StringComparison.Ordinal)
                ? new HttpResponseMessage(HttpStatusCode.Forbidden)
                {
                    Content = new StringContent("""{"error":{"code":403,"errors":[{"reason":"quotaExceeded"}]}}""", Encoding.UTF8, "application/json"),
                }
                : null);
        var id = await InsertAsync(app, 1);

        var report = await RunJobAsync(app);

        Assert.Equal(1, report["quotaExhausted"]);
        Assert.Null(await StateAsync(app, id));
        Assert.Equal(0, await AttemptsAsync(app, id));
        Assert.True(app.Api.Services.GetRequiredService<SearchQuotaGate>().IsExhausted);
    }

    [Fact]
    public async Task Panne_AucunEtatNeChange_AucunEssaiNEstCompte()
    {
        await using var app = await CreateAsync(On);
        ServeMatching(app);
        var down = await InsertAsync(app, 1, artist: "Artiste down", rank: 900);
        var fine = await InsertAsync(app, 2, rank: 500);

        var report = await RunJobAsync(app);

        Assert.Null(await StateAsync(app, down));
        Assert.Equal(0, await AttemptsAsync(app, down));
        Assert.Equal((short?)0, await StateAsync(app, fine));
        Assert.Equal(1, report["found"]);
        Assert.False(app.Api.Services.GetRequiredService<SearchQuotaGate>().IsExhausted);
    }

    [Fact]
    public async Task CandidatSupprimePendantLaRecherche_LesAutresSontEnregistres()
    {
        await using var app = await CreateAsync(On);
        var doomed = await InsertAsync(app, 1, rank: 900);
        var kept = await InsertAsync(app, 2, rank: 500);
        ServeMatching(app, async q =>
        {
            if (q.Contains("Artiste 2", StringComparison.Ordinal))
                await app.Api.ExecuteAsync($"DELETE FROM catalogue.candidates WHERE id = {doomed}");
        });

        var report = await RunJobAsync(app);

        Assert.Equal(2, report["searched"]);
        Assert.Equal(0, await app.Api.ScalarAsync<long>($"SELECT count(*) FROM catalogue.candidates WHERE id = {doomed}"));
        Assert.Equal((short?)0, await StateAsync(app, kept));
        Assert.Equal("vid2xxxxxxx", await VideoIdAsync(app, kept));
    }

    [Fact]
    public async Task IdentifiantPoseALaMainPendantLaRecherche_NEstPasEcrase()
    {
        await using var app = await CreateAsync(On);
        var id = await InsertAsync(app, 1);
        ServeMatching(app, _ => app.Api.ExecuteAsync(
            $"UPDATE catalogue.candidates SET youtube_video_id = 'handmade123', youtube_state = 0 WHERE id = {id}"));

        await RunJobAsync(app);

        Assert.Equal("handmade123", await VideoIdAsync(app, id));
        Assert.Equal((short?)0, await StateAsync(app, id));
        Assert.Equal(0, await AttemptsAsync(app, id));
    }

    [Fact]
    public async Task MessageDeLecture_NeCherchePasUnCandidatDejaNote_EtRespecteLesInterrupteurs()
    {
        await using var app = await CreateAsync(On);
        ServeMatching(app);
        var fresh = await InsertAsync(app, 1);
        var noted = await InsertAsync(app, 2);
        await app.Api.ExecuteAsync($"UPDATE catalogue.candidates SET youtube_state = 3 WHERE id = {noted}");

        await LookupAsync(app, fresh, noted);

        Assert.Equal(1, Searches(app));
        Assert.Equal((short?)0, await StateAsync(app, fresh));
        Assert.Equal((short?)3, await StateAsync(app, noted));
    }

    [Fact]
    public async Task LectureDUnCandidat_DeclencheSaRecherche()
    {
        await using var app = await CreateAsync(On);
        await app.Api.ExecuteAsync(
            "INSERT INTO catalogue.candidates (id, deezer_track_id, status, preview_status, created_at) " +
            "VALUES (nextval('catalogue.candidates_hilo'), 101, 0, 0, now())");

        var response = await app.Admin().PostAsync("/api/admin/catalogue/candidates/reread", null, Ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        var state = await Waiting.UntilAsync(
            () => app.Api.ScalarAsync<short?>("SELECT youtube_state FROM catalogue.candidates WHERE deezer_track_id = 101"),
            s => s is not null, "La recherche du clip n'a pas suivi la lecture du candidat.", Ct);
        Assert.NotNull(state);
        Assert.Equal(1, await app.Api.ScalarAsync<short>("SELECT youtube_search_attempts FROM catalogue.candidates WHERE deezer_track_id = 101"));
    }

    private static async Task<HttpClient> ContributorAsync(CatalogueApi app)
    {
        var id = Guid.NewGuid();
        await app.Api.ExecuteAsync($"INSERT INTO players.players (id, created_at) VALUES ('{id}', now())");
        await app.Api.ExecuteAsync($"INSERT INTO players.accounts (player_id, email, pseudo) VALUES ('{id}', '{id:N}@example.com', 'p{id.ToString()[..8]}')");
        await app.Api.ExecuteAsync($"INSERT INTO players.account_permissions (player_id, key, granted_at) VALUES ('{id}', 'catalogue.contribute', now())");
        return app.Api.CreateClient(new TestUser(id, IsAdmin: false));
    }

    private static Task<short?> StateByTrackAsync(CatalogueApi app, long deezerId) =>
        app.Api.ScalarAsync<short?>($"SELECT youtube_state FROM catalogue.candidates WHERE deezer_track_id = {deezerId}");

    [Fact]
    public async Task PropositionDUnContributeur_DeclencheLaRechercheDuClip()
    {
        await using var app = await CreateAsync(On, null, ("Catalogue:Contributions:Enabled", "true"));
        var contributor = await ContributorAsync(app);

        var response = await contributor.PostAsJsonAsync("/api/catalogue/contrib/proposals", new ProposeTrack(101), Ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        var state = await Waiting.UntilAsync(
            () => StateByTrackAsync(app, 101), s => s is not null, "La recherche du clip n'a pas suivi la proposition.", Ct);
        Assert.NotNull(state);
        Assert.Equal(1, Searches(app));
    }

    [Fact]
    public async Task EnvoyerAuVote_DeclencheLaRechercheDuClip()
    {
        await using var app = await CreateAsync(On, null, ("Catalogue:Contributions:Enabled", "true"), ("Catalogue:Votes:MaxOpen", "3"));

        var response = await app.Admin().PostAsJsonAsync("/api/admin/catalogue/candidates/send-to-vote", new SendTrackToVote(501), Ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        var state = await Waiting.UntilAsync(
            () => StateByTrackAsync(app, 501), s => s is not null, "La recherche du clip n'a pas suivi l'envoi au vote.", Ct);
        Assert.NotNull(state);
        Assert.Equal(1, Searches(app));
    }

    [Fact]
    public async Task RemettreUnCandidatEcarte_NEnvoieAucuneRecherche()
    {
        await using var app = await CreateAsync(On, null, ("Catalogue:Contributions:Enabled", "true"));
        var contributor = await ContributorAsync(app);
        Assert.Equal(HttpStatusCode.OK, (await contributor.PostAsJsonAsync("/api/catalogue/contrib/proposals", new ProposeTrack(101), Ct)).StatusCode);
        await Waiting.UntilAsync(() => StateByTrackAsync(app, 101), st => st is not null, "La recherche du clip n'est jamais partie.", Ct);
        var id = await app.Api.ScalarAsync<int>("SELECT id FROM catalogue.candidates WHERE deezer_track_id = 101");
        // Le clip est retiré à la main : un message de recherche, s'il partait, le retrouverait cherchable (une requête de plus chez YouTube).
        await app.Api.ExecuteAsync($"UPDATE catalogue.candidates SET youtube_video_id = NULL, youtube_state = NULL, youtube_search_attempts = 0 WHERE id = {id}");
        Assert.True((await app.Admin().PutAsJsonAsync("/api/admin/catalogue/candidates/dismissed", new DismissCandidates([id], true), Ct)).IsSuccessStatusCode);

        // Le contributeur le repropose : le candidat remonte au sas, sans recherche (il est déjà lu).
        Assert.Equal(HttpStatusCode.OK, (await contributor.PostAsJsonAsync("/api/catalogue/contrib/proposals", new ProposeTrack(101), Ct)).StatusCode);
        await Waiting.MessagesHandledAsync(app.Api, Ct);

        Assert.Equal(0L, await app.Api.ScalarAsync<long>($"SELECT count(*) FROM catalogue.candidates WHERE id = {id} AND dismissed_at IS NOT NULL"));
        Assert.Equal(1, Searches(app));
        Assert.Null(await StateAsync(app, id));
    }

    [Fact]
    public async Task AucunJournalNeContientArtisteTitreCleNiAdresse()
    {
        var logs = new CapturingLoggerProvider();
        await using var app = await CreateAsync(On, s => s.AddSingleton<ILoggerProvider>(logs));
        var id = await InsertAsync(app, 1, artist: "Secretartiste");
        await app.Api.ExecuteAsync($"UPDATE catalogue.candidates SET title = 'Secrettitre' WHERE id = {id}");
        app.Api.FakeYouTube.Intercept = (request, _) => Task.FromResult<HttpResponseMessage?>(
            request.RequestUri!.AbsolutePath.EndsWith("/videos", StringComparison.Ordinal)
                ? Json("{\"items\":[" + VideoJson(FakeYouTubeHandler.VideoIdOf("found", 1), "Secretartiste - Secrettitre", "Secretartiste") + "]}")
                : null);

        await RunJobAsync(app);

        Assert.Equal((short?)0, await StateAsync(app, id));
        Assert.Contains(logs.Messages, m => m.Contains("Recherche des clips", StringComparison.Ordinal));
        foreach (var message in logs.Messages)
        {
            Assert.DoesNotContain("Secretartiste", message, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("Secrettitre", message, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("test-key", message, StringComparison.Ordinal);
            Assert.DoesNotContain("googleapis", message, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("youtube.com", message, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain(FakeYouTubeHandler.VideoIdOf("found", 1), message, StringComparison.Ordinal);
        }
    }

    private sealed class ThrowingDetailsSource : IVideoDetailsSource
    {
        public bool IsConfigured => true;

        public Task<VideoDetailsLookup> GetVideosAsync(IReadOnlyCollection<string> videoIds, CancellationToken ct = default) =>
            throw new InvalidOperationException("panne simulee apres la recherche");
    }

    [Fact]
    public async Task EchecApresLesRecherches_LeMessageNEstJamaisRejoue_ToutDeSuiteNiPlusTard()
    {
        await using var app = await CreateAsync(On, s => s.AddSingleton<IVideoDetailsSource, ThrowingDetailsSource>());
        var id = await InsertAsync(app, 1);

        await using (var scope = app.Api.Services.CreateAsyncScope())
            await scope.ServiceProvider.GetRequiredService<IMessageBus>().PublishAsync(new LookupCandidateVideos([id]));

        await Waiting.UntilAsync(() => Task.FromResult(Searches(app)), n => n >= 1, "La recherche n'est jamais partie.", Ct);
        // Un rejeu automatique (nouvelle tentative, reprise) dépenserait de nouveau 100 unités : on attend qu'il ne reste plus aucun message
        // à traiter ni à rejouer plus tard (en attente, planifié).
        await Waiting.UntilAsync(
            async () => await app.Api.ScalarAsync<long>("SELECT count(*) FROM messaging.wolverine_incoming_envelopes WHERE status <> 'Handled'") == 0,
            "Le message attend encore d'être traité ou rejoué.", Ct);

        Assert.Equal(1, Searches(app));
        Assert.Null(await StateAsync(app, id));
        Assert.Equal(0, await AttemptsAsync(app, id));
    }

    private static HttpResponseMessage QuotaResponse() => new(HttpStatusCode.Forbidden)
    {
        Content = new StringContent("""{"error":{"code":403,"errors":[{"reason":"quotaExceeded"}]}}""", Encoding.UTF8, "application/json"),
    };

    [Fact]
    public async Task QuotaEpuiseSurLaRechercheEtSurLeVideosListSuivant_LesGroupesDejaEnregistresRestent_EtLeLendemainAvance()
    {
        await using var app = await CreateAsync(On);
        ServeMatching(app);
        var inner = app.Api.FakeYouTube.Intercept!;
        int searches = 0, videos = 0;
        // Le seau de quota est partagé : la 12e recherche l'épuise, et le videos.list qui suit (le 2e) échoue aussi.
        app.Api.FakeYouTube.Intercept = (request, ct) =>
        {
            var path = request.RequestUri!.AbsolutePath;
            if (path.EndsWith("/search", StringComparison.Ordinal) && Interlocked.Increment(ref searches) == 12)
                return Task.FromResult<HttpResponseMessage?>(QuotaResponse());
            if (path.EndsWith("/videos", StringComparison.Ordinal) && Interlocked.Increment(ref videos) == 2)
                return Task.FromResult<HttpResponseMessage?>(QuotaResponse());
            return inner(request, ct);
        };
        var ids = new List<int>();
        for (var n = 1; n <= 12; n++)
            ids.Add(await InsertAsync(app, n, rank: 1000 - n));

        var report = await RunJobAsync(app);

        // Groupe 1 (10 cibles) enregistré ; groupe 2 : une recherche réussie puis le quota, videos.list refusé : rien d'enregistré, aucun essai.
        Assert.Equal(10, report["found"]);
        Assert.Equal(1, report["quotaExhausted"]);
        Assert.Equal(12, report["searched"]);
        foreach (var id in ids.Take(10))
            Assert.Equal((short?)0, await StateAsync(app, id));
        foreach (var id in ids.Skip(10))
        {
            Assert.Null(await StateAsync(app, id));
            Assert.Equal(0, await AttemptsAsync(app, id));
        }

        Assert.True(app.Api.Services.GetRequiredService<SearchQuotaGate>().IsExhausted);

        // Le lendemain (après minuit du Pacifique), le quota est revenu : seuls les deux restants sont cherchés, le passage avance.
        app.Time.Advance(TimeSpan.FromDays(1));
        app.Api.FakeYouTube.Intercept = inner;
        var before = Searches(app);
        var next = await RunJobAsync(app);

        Assert.Equal(2, next["searched"]);
        Assert.Equal(2, Searches(app) - before);
        foreach (var id in ids.Skip(10))
            Assert.Equal((short?)0, await StateAsync(app, id));
    }

    [Fact]
    public async Task VideosListEnPanne_LeGroupeEstAbandonne_LePassageContinueAvecLeSuivant()
    {
        await using var app = await CreateAsync(On);
        ServeMatching(app);
        var inner = app.Api.FakeYouTube.Intercept!;
        var videos = 0;
        app.Api.FakeYouTube.Intercept = (request, ct) =>
            request.RequestUri!.AbsolutePath.EndsWith("/videos", StringComparison.Ordinal) && Interlocked.Increment(ref videos) == 1
                ? Task.FromResult<HttpResponseMessage?>(new HttpResponseMessage(HttpStatusCode.ServiceUnavailable))
                : inner(request, ct);
        var ids = new List<int>();
        for (var n = 1; n <= 12; n++)
            ids.Add(await InsertAsync(app, n, rank: 1000 - n));

        var report = await RunJobAsync(app);

        Assert.Equal(2, report["found"]);
        Assert.Equal(0, report["quotaExhausted"]);
        foreach (var id in ids.Take(10))
            Assert.Equal(0, await AttemptsAsync(app, id));
        foreach (var id in ids.Skip(10))
            Assert.Equal((short?)0, await StateAsync(app, id));
    }

    [Fact]
    public async Task MessageDeLecture_NeCherchePasUnCandidatEcarteParti_AuPoolOuPlusLu()
    {
        await using var app = await CreateAsync(On);
        ServeMatching(app);
        var dismissed = await InsertAsync(app, 1);
        var toPool = await InsertAsync(app, 2);
        var unread = await InsertAsync(app, 3);
        await app.Api.ExecuteAsync($"UPDATE catalogue.candidates SET dismissed_at = now() WHERE id = {dismissed}");
        await app.Api.ExecuteAsync($"UPDATE catalogue.candidates SET add_requested_at = now() WHERE id = {toPool}");
        await app.Api.ExecuteAsync($"UPDATE catalogue.candidates SET status = 0 WHERE id = {unread}");

        await LookupAsync(app, dismissed, toPool, unread);

        Assert.Equal(0, Searches(app));
        foreach (var id in new[] { dismissed, toPool, unread })
            Assert.Null(await StateAsync(app, id));
    }

    private static void RefuseSearches(CatalogueApi app, HttpStatusCode status, string body = "") =>
        app.Api.FakeYouTube.Intercept = (request, _) => Task.FromResult<HttpResponseMessage?>(
            request.RequestUri!.AbsolutePath.EndsWith("/search", StringComparison.Ordinal)
                ? new HttpResponseMessage(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") }
                : null);

    [Fact]
    public async Task CleRefusee400_LePassageSArreteApresTroisRecherchesDeSuite_RienNeChange()
    {
        await using var app = await CreateAsync(On);
        RefuseSearches(app, HttpStatusCode.BadRequest, """{"error":{"errors":[{"reason":"keyInvalid"}]}}""");
        var ids = new List<int>();
        for (var n = 1; n <= 6; n++)
            ids.Add(await InsertAsync(app, n, rank: 1000 - n));

        var report = await RunJobAsync(app);

        Assert.Equal(3, Searches(app));
        Assert.Equal(3, report["searched"]);
        Assert.Equal(3, report["skipped"]);
        Assert.Equal(0, report["quotaExhausted"]);
        foreach (var id in ids)
        {
            Assert.Null(await StateAsync(app, id));
            Assert.Equal(0, await AttemptsAsync(app, id));
        }

        Assert.False(app.Api.Services.GetRequiredService<SearchQuotaGate>().IsExhausted);
    }

    [Fact]
    public async Task DemandeDeRalentir429_LePassageSArreteTout_SansFermerLaPorte()
    {
        await using var app = await CreateAsync(On);
        RefuseSearches(app, HttpStatusCode.TooManyRequests);
        var id = await InsertAsync(app, 1, rank: 900);
        await InsertAsync(app, 2, rank: 500);

        var report = await RunJobAsync(app);

        Assert.Equal(1, Searches(app));
        Assert.Equal(1, report["skipped"]);
        Assert.Equal(0, report["quotaExhausted"]);
        Assert.Null(await StateAsync(app, id));
        Assert.False(app.Api.Services.GetRequiredService<SearchQuotaGate>().IsExhausted);
    }

    [Fact]
    public async Task LimiteJournaliere403_FermeLaPorte()
    {
        await using var app = await CreateAsync(On);
        RefuseSearches(app, HttpStatusCode.Forbidden, """{"error":{"errors":[{"reason":"dailyLimitExceeded"}]}}""");
        await InsertAsync(app, 1);

        var report = await RunJobAsync(app);

        Assert.Equal(1, report["quotaExhausted"]);
        Assert.True(app.Api.Services.GetRequiredService<SearchQuotaGate>().IsExhausted);
    }

    [Fact]
    public async Task PannesIsolees_EntreDesSucces_NeStoppentPasLePassage()
    {
        await using var app = await CreateAsync(On);
        ServeMatching(app);
        for (var n = 1; n <= 6; n++)
            await InsertAsync(app, n, artist: n % 2 == 1 ? "Artiste down" : null, rank: 1000 - n);

        var report = await RunJobAsync(app);

        Assert.Equal(6, report["searched"]);
        Assert.Equal(3, report["skipped"]);
        Assert.Equal(3, report["found"]);
    }

    [Fact]
    public async Task MessageDeLecture_InterrupteursFermes_NAttendPasUnPassageEnCours()
    {
        await using var app = await CreateAsync(["Catalogue:Youtube:Enabled", "true"]);
        var id = await InsertAsync(app, 1);
        using var turn = await app.Api.Services.GetRequiredService<SearchQuotaGate>().EnterPassAsync(Ct);

        var lookup = LookupAsync(app, id);

        Assert.Same(lookup, await Task.WhenAny(lookup, Task.Delay(TimeSpan.FromSeconds(10), Ct)));
        await lookup;
        Assert.Empty(app.Api.FakeYouTube.Requests);
    }

    [Theory]
    [InlineData("Countdown Artist", false)]
    [InlineData("Breakdown", false)]
    [InlineData("Artiste Down", true)]
    public void FauxYouTube_LesMotsClesSontDesMotsEntiers(string query, bool expected) =>
        Assert.Equal(expected, FakeYouTubeHandler.HasWord(query, "down"));
}
