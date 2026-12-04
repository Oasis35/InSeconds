using System.Net;
using System.Net.Http.Json;
using System.Text;
using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Testing.Deezer;
using Microsoft.Extensions.DependencyInjection;
using static InSeconds.IntegrationTests.Catalogue.CatalogueApi;

namespace InSeconds.IntegrationTests.Catalogue;

/// <summary>
/// Les indicateurs de la carte du sas : les fans de l'artiste (lus chez Deezer avec le morceau, un appel par artiste distinct), le bouton « Relire les
/// fans » pour les candidats d'avant, le taux « Trouvé » de l'artiste au pool (calculé à la lecture, rien de stocké) et le tri côté serveur. Le faux
/// Deezer donne à tout morceau l'artiste 1, « E2E Artist », et <see cref="FakeDeezerHandler.FansOf"/> fans.
/// </summary>
public class CandidateIndicatorsTests(PostgresFixture postgres) : IAsyncLifetime
{
    private const string Candidates = "/api/admin/catalogue/candidates";

    private CatalogueApi _app = null!;

    public async ValueTask InitializeAsync()
    {
        _app = CatalogueApi.Create(await postgres.CreateDatabaseAsync());
        _ = _app.Api.Server;
    }

    public ValueTask DisposeAsync() => _app.DisposeAsync();

    /// <summary>Pose un candidat pas encore lu en base (il n'y a plus de route d'import).</summary>
    private Task InsertPendingAsync(long deezerTrackId) => _app.Api.ExecuteAsync(
        "INSERT INTO catalogue.candidates (id, deezer_track_id, status, preview_status, created_at) " +
        $"VALUES (nextval('catalogue.candidates_hilo'), {deezerTrackId}, 0, 0, now())");

    /// <summary>Pose un candidat déjà lu, comme avant l'arrivée de la colonne des fans : ni artiste Deezer ni fans.</summary>
    private Task InsertReadAsync(long deezerTrackId, string artist, int? rank = null, int? artistFans = null, string createdAt = "now()") => _app.Api.ExecuteAsync(
        "INSERT INTO catalogue.candidates (id, deezer_track_id, status, artist, title, rank, preview_status, artist_fans, created_at) " +
        $"VALUES (nextval('catalogue.candidates_hilo'), {deezerTrackId}, 1, '{artist}', 'Titre {deezerTrackId}', {rank?.ToString() ?? "NULL"}, 1, " +
        $"{artistFans?.ToString() ?? "NULL"}, {createdAt})");

    private async Task<IReadOnlyList<CandidateItem>> ListAsync(string? sort = null) =>
        (await _app.Admin().GetFromJsonAsync<List<CandidateItem>>(sort is null ? Candidates : $"{Candidates}?sort={sort}", Ct))!;

    private Task<IReadOnlyList<CandidateItem>> ListUntilAsync(Func<IReadOnlyList<CandidateItem>, bool> done) =>
        Waiting.UntilAsync(() => ListAsync(), done, "L'état attendu du sas n'est pas arrivé à temps.", Ct);

    private async Task<int> RereadFansAsync()
    {
        var response = await _app.Admin().PostAsync($"{Candidates}/reread-fans", null, Ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<RereadFansResult>(Ct))!.Count;
    }

    private async Task<int> RereadAsync()
    {
        var response = await _app.Admin().PostAsync($"{Candidates}/reread", null, Ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<RereadCandidatesResult>(Ct))!.Count;
    }

    private int ArtistRequests => _app.Deezer.Requests.Count(r => r.StartsWith("/artist/", StringComparison.Ordinal));

    private static HttpResponseMessage QuotaExceeded() => new(HttpStatusCode.OK)
    {
        Content = new StringContent("""{"error":{"type":"Exception","message":"Quota limit exceeded","code":4}}""", Encoding.UTF8, "application/json"),
    };

    // ---------- Fans de l'artiste ----------

    [Fact]
    public async Task Lecture_NoteLesFansDeLArtiste_UnAppelParArtisteDistinct()
    {
        await InsertPendingAsync(1001);
        await InsertPendingAsync(1002);
        await InsertPendingAsync(1003);
        Assert.Equal(3, await RereadAsync());

        var list = await ListUntilAsync(l => l.Count == 3 && l.All(c => c.ArtistFans is not null));

        Assert.All(list, c => Assert.Equal(FakeDeezerHandler.FansOf(1), c.ArtistFans));
        // Les trois morceaux ont le même artiste : Deezer n'est interrogé qu'une fois pour lui.
        Assert.Equal(1, ArtistRequests);
    }

    [Fact]
    public async Task Lecture_ArtisteSansReponse_LesFansRestentVides_JamaisZero()
    {
        _app.Deezer.Intercept = (request, _) => Task.FromResult<HttpResponseMessage?>(
            request.RequestUri!.AbsolutePath.StartsWith("/artist/", StringComparison.Ordinal) ? QuotaExceeded() : null);
        await InsertPendingAsync(1001);
        Assert.Equal(1, await RereadAsync());

        var list = await ListUntilAsync(l => l.Count == 1 && l[0].Status == "ready" && ArtistRequests > 0);

        Assert.Null(list[0].ArtistFans);
        Assert.Equal(1L, await _app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.candidates WHERE artist_fans IS NULL"));
    }

    [Fact]
    public async Task Piege16_ArtisteInconnuDeDeezer_LesFansRestentVides()
    {
        // Un artiste d'identifiant 8 milliards : le faux Deezer répond 800 (« no data »), réponse déterminée, mais les fans ne valent rien pour autant.
        _app.Deezer.Intercept = (request, _) => Task.FromResult<HttpResponseMessage?>(
            request.RequestUri!.AbsolutePath == "/track/1001"
                ? new HttpResponseMessage(HttpStatusCode.OK)
                {
                    Content = new StringContent(
                        $$$"""{"id":1001,"title":"T","preview":"http://localhost/p.mp3","rank":1,"artist":{"id":{{{FakeDeezerHandler.NotFoundFrom + 5}}},"name":"Disparu"},"album":{"id":1}}""",
                        Encoding.UTF8, "application/json"),
                }
                : null);
        await InsertPendingAsync(1001);
        Assert.Equal(1, await RereadAsync());

        var list = await ListUntilAsync(l => l.Count == 1 && l[0].Status == "ready" && ArtistRequests > 0);

        Assert.Null(list[0].ArtistFans);
        Assert.Equal(FakeDeezerHandler.NotFoundFrom + 5, await _app.Api.ScalarAsync<long>("SELECT artist_id FROM catalogue.candidates"));
    }

    [Fact]
    public async Task Lecture_UnArtisteDejaLuParUnAutreCandidat_NEstPasRedemande()
    {
        await _app.Api.ExecuteAsync(
            "INSERT INTO catalogue.candidates (id, deezer_track_id, status, artist, title, preview_status, artist_id, artist_fans, created_at) " +
            "VALUES (nextval('catalogue.candidates_hilo'), 900, 1, 'E2E Artist', 'Déjà', 1, 1, 42, now())");
        await InsertPendingAsync(1001);
        Assert.Equal(1, await RereadAsync());

        var list = await ListUntilAsync(l => l.Single(c => c.DeezerTrackId == 1001).ArtistFans is not null);

        Assert.Equal(42, list.Single(c => c.DeezerTrackId == 1001).ArtistFans);
        Assert.Equal(0, ArtistRequests);
    }

    // ---------- Relire les fans ----------

    [Fact]
    public async Task RelireLesFans_RepasseSurLesCandidatsSansFans_ArtisteDeezerCompris()
    {
        // Des candidats lus avant la colonne : ni identifiant d'artiste ni fans. Le morceau est relu, puis l'artiste, une seule fois pour les deux.
        await InsertReadAsync(1001, "E2E Artist");
        await InsertReadAsync(1002, "E2E Artist");

        Assert.Equal(2, await RereadFansAsync());

        var list = await ListUntilAsync(l => l.All(c => c.ArtistFans is not null));
        Assert.All(list, c => Assert.Equal(FakeDeezerHandler.FansOf(1), c.ArtistFans));
        Assert.Equal(1, ArtistRequests);
        Assert.Contains("/track/1001", _app.Deezer.Requests);
    }

    [Fact]
    public async Task RelireLesFans_Idempotent_UnCandidatQuiALesFansNEstPasRelu()
    {
        await InsertReadAsync(1001, "E2E Artist");
        Assert.Equal(1, await RereadFansAsync());
        await ListUntilAsync(l => l.All(c => c.ArtistFans is not null));
        var requests = _app.Deezer.Requests.Count;

        Assert.Equal(0, await RereadFansAsync());

        await Task.Delay(300, Ct);
        Assert.Equal(requests, _app.Deezer.Requests.Count);
    }

    [Fact]
    public async Task RelireLesFans_UnArtisteSansReponse_RestePourLePassageSuivant()
    {
        var quota = true;
        _app.Deezer.Intercept = (request, _) => Task.FromResult<HttpResponseMessage?>(
            quota && request.RequestUri!.AbsolutePath.StartsWith("/artist/", StringComparison.Ordinal) ? QuotaExceeded() : null);
        await InsertReadAsync(1001, "E2E Artist");
        Assert.Equal(1, await RereadFansAsync());
        await Waiting.UntilAsync(() => Task.FromResult(ArtistRequests), count => count > 0, "L'artiste n'a pas été demandé à temps.", Ct);
        await Task.Delay(200, Ct);
        Assert.Null((await ListAsync()).Single().ArtistFans);

        quota = false;
        Assert.Equal(1, await RereadFansAsync());

        var list = await ListUntilAsync(l => l.Single().ArtistFans is not null);
        Assert.Equal(FakeDeezerHandler.FansOf(1), list.Single().ArtistFans);
    }

    [Fact]
    public async Task RelireLesFans_LesEcartesEtLesIntrouvablesNeSontPasRelus()
    {
        await InsertReadAsync(1001, "E2E Artist");
        await _app.Api.ExecuteAsync("UPDATE catalogue.candidates SET dismissed_at = now() WHERE deezer_track_id = 1001");
        await _app.Api.ExecuteAsync(
            "INSERT INTO catalogue.candidates (id, deezer_track_id, status, preview_status, created_at) " +
            "VALUES (nextval('catalogue.candidates_hilo'), 1002, 2, 0, now())");

        Assert.Equal(0, await RereadFansAsync());
    }

    [Fact]
    public async Task RelireLesFans_TacheManuelle_MetLesMemesCandidatsEnFile_EtRendLeCompte()
    {
        await InsertReadAsync(1001, "E2E Artist");
        await InsertReadAsync(1002, "Autre");

        Dictionary<string, int> report;
        await using (var scope = _app.Api.Services.CreateAsyncScope())
            report = Assert.IsType<Dictionary<string, int>>(await scope.ServiceProvider.GetRequiredService<RereadArtistFansJob>().RunAsync(Ct));

        Assert.Equal(2, report["queued"]);
        await ListUntilAsync(l => l.All(c => c.ArtistFans is not null));
    }

    [Fact]
    public async Task RelireLesFans_ReserveAuxAdmins()
    {
        var response = await _app.Api.CreateClient(TestUser.Player).PostAsync($"{Candidates}/reread-fans", null, Ct);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    // ---------- Taux « Trouvé » de l'artiste ----------

    [Fact]
    public async Task Taux_MoyenneDesMorceauxDeLArtisteAuPool_TousModesReunis()
    {
        var first = await _app.AddAsync(11);
        var second = await _app.AddAsync(12);
        _app.Usage.Set(first.Id, new TrackUsage(null, 1, null, false, AnswerCount: 8, FoundCount: 6));
        _app.OtherMode.Set(second.Id, new TrackUsage(null, 1, null, false, AnswerCount: 4, FoundCount: 1));
        await InsertReadAsync(1001, "E2E Artist");

        var item = (await ListAsync()).Single();

        // 12 réponses dont 7 trouvées : 58 % (arrondi de 58,3), sur deux morceaux du pool.
        Assert.Equal(58, item.ArtistFoundPercent);
        Assert.Equal(12, item.ArtistAnswerCount);
        Assert.Equal(2, item.ArtistPoolTrackCount);
    }

    [Fact]
    public async Task Taux_SousDixReponses_RienNEstAffiche()
    {
        var track = await _app.AddAsync(11);
        _app.Usage.Set(track.Id, new TrackUsage(null, 1, null, false, AnswerCount: 9, FoundCount: 9));
        await InsertReadAsync(1001, "E2E Artist");

        var item = (await ListAsync()).Single();

        Assert.Null(item.ArtistFoundPercent);
        Assert.Equal(9, item.ArtistAnswerCount);
    }

    [Fact]
    public async Task Taux_AuSeuilDeDixReponses_SeMontre()
    {
        var track = await _app.AddAsync(11);
        _app.Usage.Set(track.Id, new TrackUsage(null, 1, null, false, AnswerCount: 10, FoundCount: 10));
        await InsertReadAsync(1001, "E2E Artist");

        Assert.Equal(100, (await ListAsync()).Single().ArtistFoundPercent);
    }

    [Fact]
    public async Task Taux_ArtisteAbsentDuPool_PasDeTaux()
    {
        var track = await _app.AddAsync(11);
        _app.Usage.Set(track.Id, new TrackUsage(null, 1, null, false, AnswerCount: 50, FoundCount: 50));
        await InsertReadAsync(1001, "Un artiste inconnu du pool");

        var item = (await ListAsync()).Single();

        Assert.Null(item.ArtistFoundPercent);
        Assert.Equal(0, item.ArtistAnswerCount);
        Assert.Equal(0, item.ArtistPoolTrackCount);
    }

    [Fact]
    public async Task Taux_UnNomSansLettreNiChiffre_NeSeConfondPasAvecLesAutres()
    {
        var track = await _app.AddAsync(11);
        await _app.Api.ExecuteAsync($"UPDATE catalogue.tracks SET artist = '???' WHERE id = {track.Id}");
        _app.Usage.Set(track.Id, new TrackUsage(null, 1, null, false, AnswerCount: 50, FoundCount: 50));
        await InsertReadAsync(1001, "!!!");

        var item = (await ListAsync()).Single();

        Assert.Null(item.ArtistFoundPercent);
        Assert.Equal(0, item.ArtistAnswerCount);
        Assert.Equal(0, item.ArtistPoolTrackCount);
    }

    [Fact]
    public async Task Taux_ReconnaitLArtisteSansAccentsNiCasse()
    {
        var track = await _app.AddAsync(11);
        _app.Usage.Set(track.Id, new TrackUsage(null, 1, null, false, AnswerCount: 20, FoundCount: 5));
        await InsertReadAsync(1001, "e2e ARTÎST");
        await InsertReadAsync(1002, "e2e-artist");
        await InsertReadAsync(1003, "E2E Artists");

        var list = await ListAsync();

        Assert.Equal(25, list.Single(c => c.DeezerTrackId == 1001).ArtistFoundPercent);
        Assert.Equal(25, list.Single(c => c.DeezerTrackId == 1002).ArtistFoundPercent);
        Assert.Null(list.Single(c => c.DeezerTrackId == 1003).ArtistFoundPercent);
    }

    // ---------- Tri côté serveur ----------

    [Fact]
    public async Task Tri_ParDefaut_GardeLOrdreDImport()
    {
        await InsertReadAsync(1001, "A", rank: 10);
        await InsertReadAsync(1002, "B", rank: 90);

        Assert.Equal([1001L, 1002L], (await ListAsync()).Select(c => c.DeezerTrackId));
        Assert.Equal([1001L, 1002L], (await ListAsync("default")).Select(c => c.DeezerTrackId));
    }

    [Fact]
    public async Task Tri_ParRang_LePlusConnuDAbord_LesSansRangALaFin()
    {
        await InsertReadAsync(1001, "A", rank: 10);
        await InsertReadAsync(1002, "B");
        await InsertReadAsync(1003, "C", rank: 90);

        Assert.Equal([1003L, 1001L, 1002L], (await ListAsync("rank")).Select(c => c.DeezerTrackId));
    }

    [Fact]
    public async Task Tri_ParFans_LePlusDeFansDAbord_LesInconnusALaFin()
    {
        await InsertReadAsync(1001, "A", artistFans: 500);
        await InsertReadAsync(1002, "B");
        await InsertReadAsync(1003, "C", artistFans: 9_000_000);

        Assert.Equal([1003L, 1001L, 1002L], (await ListAsync("fans")).Select(c => c.DeezerTrackId));
    }

    [Fact]
    public async Task Tri_ParTaux_LePlusTrouveDAbord_SansTauxALaFin()
    {
        var track = await _app.AddAsync(11);
        _app.Usage.Set(track.Id, new TrackUsage(null, 1, null, false, AnswerCount: 20, FoundCount: 5));
        var other = await _app.AddAsync(12);
        // Même artiste que le premier (le faux Deezer n'en a qu'un) : on renomme le second pour le distinguer.
        await _app.Api.ExecuteAsync($"UPDATE catalogue.tracks SET artist = 'Autre' WHERE id = {other.Id}");
        _app.Usage.Set(other.Id, new TrackUsage(null, 1, null, false, AnswerCount: 20, FoundCount: 15));
        await InsertReadAsync(1001, "E2E Artist");
        await InsertReadAsync(1002, "Sans taux");
        await InsertReadAsync(1003, "Autre");

        Assert.Equal([1003L, 1001L, 1002L], (await ListAsync("rate")).Select(c => c.DeezerTrackId));
    }

    [Fact]
    public async Task Tri_ParDateDAjout_LePlusRecentDAbord()
    {
        await InsertReadAsync(1001, "A", createdAt: "'2026-11-01T10:00:00Z'");
        await InsertReadAsync(1002, "B", createdAt: "'2026-11-03T10:00:00Z'");
        await InsertReadAsync(1003, "C", createdAt: "'2026-11-02T10:00:00Z'");

        Assert.Equal([1002L, 1003L, 1001L], (await ListAsync("added")).Select(c => c.DeezerTrackId));
    }

    [Fact]
    public async Task Tri_Inconnu_EstRefuse()
    {
        var response = await _app.Admin().GetAsync($"{Candidates}?sort=popularite", Ct);

        await AssertProblemAsync(response, HttpStatusCode.BadRequest, "catalogue.invalid_candidate_sort");
    }
}
