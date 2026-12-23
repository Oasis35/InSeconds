using System.Net.Http.Json;
using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Testing.Deezer;
using Microsoft.Extensions.DependencyInjection;
using static InSeconds.IntegrationTests.Catalogue.CatalogueApi;

namespace InSeconds.IntegrationTests.Catalogue;

/// <summary>
/// La tâche <c>catalogue-refresh</c>, appelée directement : elle recontrôle l'extrait et le
/// rang de **tout le pool jouable** (les morceaux en cooldown et ceux qu'un mode a déjà joués compris).
/// Elle couvre aussi l'état « inconnu » du piège 16 : un Deezer qui ne répond pas ne change jamais l'état d'un morceau.
/// </summary>
public class RefreshPreviewsTests(PostgresFixture postgres) : IAsyncLifetime
{
    private CatalogueApi _app = null!;

    public async ValueTask InitializeAsync()
    {
        _app = CatalogueApi.Create(await postgres.CreateDatabaseAsync());
        _ = _app.Api.Server;
    }

    public ValueTask DisposeAsync() => _app.DisposeAsync();

    [Fact]
    public async Task PoolCoherent_CompteursSansModification()
    {
        await _app.AddAsync(1001);
        await _app.AddAsync(1002);
        await _app.AddAsync(FakeDeezerHandler.NoPreviewFrom + 1);

        var result = await RunAsync();

        Assert.Equal(new PreviewRefreshResult(3, 0, 0), result);
    }

    [Fact]
    public async Task AnneeEtPaysDeMusicBrainz_EcritsEnBaseAvecLeCode()
    {
        var track = await _app.AddAsync(1001);
        _app.Deezer.Intercept = (_, _) => Task.FromResult<HttpResponseMessage?>(
            JsonOk("""{"id":1001,"title":"T","preview":"https://p.mp3","artist":{"name":"A"},"isrc":"SEAYD7601020","release_date":"2008-06-02"}"""));
        _app.Api.FakeMusicBrainz.Years["SEAYD7601020"] = 1976;
        _app.Api.FakeMusicBrainz.Countries["SEAYD7601020"] = "SE";

        await RunAsync();

        Assert.Equal(1, await _app.Api.ScalarAsync<long>(
            $"SELECT count(*) FROM catalogue.tracks WHERE id = {track.Id} AND isrc = 'SEAYD7601020' AND release_year = 1976 AND artist_country = 'SE' AND music_brainz_checked_at IS NOT NULL"));
    }

    [Fact]
    public async Task FlagCorrompu_EstRepare()
    {
        // Le bug prod du 06/07 : un morceau valide (extrait disponible chez Deezer) marqué à tort « sans preview ».
        var track = await _app.AddAsync(1001);
        await _app.Api.ExecuteAsync($"UPDATE catalogue.tracks SET preview_status = 2 WHERE id = {track.Id}");

        var result = await RunAsync();

        Assert.Equal(1, result.Updated);
        Assert.Equal(1, await _app.PreviewStatusOfAsync(track.Id));
    }

    [Fact]
    public async Task ExtraitDisparuChezDeezer_MarqueAbsent()
    {
        var track = await _app.AddAsync(1001);
        _app.Deezer.Intercept = (_, _) => Task.FromResult<HttpResponseMessage?>(
            JsonOk("""{"id":1001,"title":"T","preview":"","artist":{"name":"A"}}"""));

        var result = await RunAsync();

        Assert.Equal(1, result.Updated);
        Assert.Equal(2, await _app.PreviewStatusOfAsync(track.Id));
    }

    [Fact]
    public async Task MorceauSupprimeChezDeezer_800_MarqueAbsent()
    {
        var track = await _app.AddAsync(1001);
        _app.Deezer.Intercept = (_, _) => Task.FromResult<HttpResponseMessage?>(
            JsonOk("""{"error":{"type":"DataException","message":"no data","code":800}}"""));

        var result = await RunAsync();

        Assert.Equal(new PreviewRefreshResult(1, 1, 0), result);
        Assert.Equal(2, await _app.PreviewStatusOfAsync(track.Id));
    }

    [Theory]
    [InlineData("""{"error":{"type":"Exception","message":"Quota limit exceeded","code":4}}""")]
    [InlineData("""{"error":{"type":"Exception","message":"Service busy","code":700}}""")]
    public async Task ErreurDeezerEnHttp200_NeModifieRien_ComptePourEchec_Piege16(string payload)
    {
        // Le bug prod du 06/07 : un quota renvoyé en 200 marquait ~200 morceaux valides « sans preview ».
        var available = await _app.AddAsync(1001);
        var missing = await _app.AddAsync(FakeDeezerHandler.NoPreviewFrom + 1);
        _app.Deezer.Intercept = (_, _) => Task.FromResult<HttpResponseMessage?>(JsonOk(payload));

        var result = await RunAsync();

        Assert.Equal(new PreviewRefreshResult(2, 0, 2), result);
        Assert.Equal(1, await _app.PreviewStatusOfAsync(available.Id));
        Assert.Equal(2, await _app.PreviewStatusOfAsync(missing.Id));
    }

    [Fact]
    public async Task PanneHttp_NeModifieRien_ComptePourEchec()
    {
        var track = await _app.AddAsync(1001);
        _app.Deezer.Intercept = (_, _) => Task.FromResult<HttpResponseMessage?>(new HttpResponseMessage(System.Net.HttpStatusCode.InternalServerError));

        var result = await RunAsync();

        Assert.Equal(new PreviewRefreshResult(1, 0, 1), result);
        Assert.Equal(1, await _app.PreviewStatusOfAsync(track.Id));
    }

    [Fact]
    public async Task MorceauDesactive_NEstPasVerifie()
    {
        var track = await _app.AddAsync(1001);
        await _app.Api.ExecuteAsync($"UPDATE catalogue.tracks SET preview_status = 2, disabled_at = now() WHERE id = {track.Id}");
        _app.Deezer.Reset();

        var result = await RunAsync();

        Assert.Equal(new PreviewRefreshResult(0, 0, 0), result);
        Assert.Empty(_app.Deezer.Requests);
        Assert.Equal(2, await _app.PreviewStatusOfAsync(track.Id));
    }

    [Fact]
    public async Task TousLesMorceauxJouables_SontVerifies_CeuxQuiOntServiCompris()
    {
        // Un mode (à venir) peut tirer n'importe quel morceau : le contrôle ne saute plus ceux que le Daily garde en cooldown, ni ceux qu'un
        // autre mode a déjà joués. Environ 75 % du pool l'était avant, et son rang et son extrait vieillissaient.
        var fresh = await _app.AddAsync(1001);
        var servedByDaily = await _app.AddAsync(1002);
        var servedByOtherMode = await _app.AddAsync(1003);
        await _app.Api.ExecuteAsync($"UPDATE catalogue.tracks SET preview_status = 2 WHERE id IN ({fresh.Id}, {servedByDaily.Id}, {servedByOtherMode.Id})");
        _app.Usage.Set(servedByDaily.Id, new TrackUsage(new DateOnly(2026, 10, 3), 1, new DateOnly(2026, 11, 3), InCurrentChallenge: false));
        _app.OtherMode.Set(servedByOtherMode.Id, TrackUsage.None with { UsedByMode = true });
        _app.Deezer.Reset();

        var result = await RunAsync();

        Assert.Equal(new PreviewRefreshResult(3, 3, 0), result);
        Assert.Equal(["/track/1001", "/track/1002", "/track/1003"], _app.Deezer.Requests.Where(r => r.StartsWith("/track/")).Order());
        Assert.Equal(1, await _app.PreviewStatusOfAsync(fresh.Id));
        Assert.Equal(1, await _app.PreviewStatusOfAsync(servedByDaily.Id));
        Assert.Equal(1, await _app.PreviewStatusOfAsync(servedByOtherMode.Id));
    }

    [Fact]
    public async Task MorceauSupprimePendantLeControle_LesAutresSontMisAJour_LaTacheReussit()
    {
        // Lots d'un morceau : le morceau C est supprimé par l'admin pendant que B est contrôlé. Les résultats déjà
        // obtenus restent enregistrés (A, B), C est ignoré, la tâche ne lève rien.
        await using var app = CatalogueApi.Create(await postgres.CreateDatabaseAsync(), new Dictionary<string, string> { ["Catalogue:Refresh:BatchSize"] = "1" });
        _ = app.Api.Server;
        var a = await app.AddAsync(1001);
        var b = await app.AddAsync(1002);
        var c = await app.AddAsync(1003);
        await app.Api.ExecuteAsync($"UPDATE catalogue.tracks SET preview_status = 2 WHERE id IN ({a.Id}, {b.Id}, {c.Id})");
        app.Deezer.Intercept = async (request, _) =>
        {
            if (request.RequestUri!.AbsolutePath == "/track/1002")
                await app.Api.ExecuteAsync($"DELETE FROM catalogue.tracks WHERE id = {c.Id}");
            return null;
        };

        await using var scope = app.Api.Services.CreateAsyncScope();
        var report = Assert.IsType<Dictionary<string, int>>(await scope.ServiceProvider.GetRequiredService<RefreshPreviewsJob>().RunAsync(Ct));

        Assert.Equal(3, report["checked"]);
        Assert.Equal(2, report["updated"]);
        Assert.Equal(0, report["failed"]);
        Assert.Equal(1, await app.PreviewStatusOfAsync(a.Id));
        Assert.Equal(1, await app.PreviewStatusOfAsync(b.Id));
        Assert.Equal(0L, await app.Api.ScalarAsync<long>($"SELECT count(*) FROM catalogue.tracks WHERE id = {c.Id}"));
    }

    [Fact]
    public async Task LeRangEstMisAJour_AvecSaDate()
    {
        var track = await _app.AddAsync(1001);
        await _app.Api.ExecuteAsync($"UPDATE catalogue.tracks SET deezer_rank = 1, rank_updated_at = NULL WHERE id = {track.Id}");

        await RunAsync();

        Assert.Equal(1L, await _app.Api.ScalarAsync<long>(
            $"SELECT count(*) FROM catalogue.tracks WHERE id = {track.Id} AND deezer_rank = {500_000 + 1001 % 1000} AND rank_updated_at = '{CatalogueApi.Start:O}'"));
    }

    [Fact]
    public async Task PlusDeDixMorceaux_TousVerifies_PlusieursLots()
    {
        for (var i = 0; i < 23; i++)
            await _app.AddAsync(2000 + i);
        _app.Deezer.Reset();

        var result = await RunAsync();

        Assert.Equal(new PreviewRefreshResult(23, 0, 0), result);
        Assert.Equal(23, _app.Deezer.Requests.Count(r => r.StartsWith("/track/")));
    }

    // ---------- Genres de l'album : rattrapage ----------

    /// <summary>Un morceau déjà dans le pool dont les genres n'ont jamais été lus (pool d'avant les genres).</summary>
    private async Task<TrackSummary> AddWithoutGenresAsync(long deezerTrackId)
    {
        var track = await _app.AddAsync(deezerTrackId);
        await _app.Api.ExecuteAsync($"DELETE FROM catalogue.track_genres WHERE track_id = {track.Id}");
        await _app.Api.ExecuteAsync($"UPDATE catalogue.tracks SET album_id = NULL, genres_checked_at = NULL WHERE id = {track.Id}");
        return track;
    }

    private async Task<string[]> GenresOfAsync(int trackId) =>
        [.. (await _app.ListAsync()).Single(t => t.Id == trackId).Genres];

    [Fact]
    public async Task Rattrapage_LitAlbumEtGenres_DesMorceauxQuiNEnOntPas()
    {
        var track = await AddWithoutGenresAsync(1001);
        _app.Deezer.Reset();

        await RunAsync();

        Assert.Equal(["Dance", "Rap/Hip Hop"], await GenresOfAsync(track.Id));
        Assert.Equal(1L, await _app.Api.ScalarAsync<long>($"SELECT count(*) FROM catalogue.tracks WHERE id = {track.Id} AND album_id = 2 AND genres_checked_at IS NOT NULL"));
        Assert.Equal(["/album/2", "/track/1001"], _app.Deezer.Requests.Where(r => !r.EndsWith(".mp3", StringComparison.Ordinal)).Order());
    }

    [Fact]
    public async Task Rattrapage_UnAppelParAlbum_MemeAvecPlusieursMorceauxDuMemeAlbum()
    {
        var first = await AddWithoutGenresAsync(1001);
        var second = await AddWithoutGenresAsync(1011);
        var third = await AddWithoutGenresAsync(1002);
        _app.Deezer.Reset();

        await RunAsync();

        // 1001 et 1011 partagent l'album 2, 1002 est sur l'album 3 : deux albums lus pour trois morceaux.
        Assert.Equal(["/album/2", "/album/3"], _app.Deezer.Requests.Where(r => r.StartsWith("/album/")).Order());
        Assert.Equal(["Dance", "Rap/Hip Hop"], await GenresOfAsync(first.Id));
        Assert.Equal(["Dance", "Rap/Hip Hop"], await GenresOfAsync(second.Id));
        Assert.Equal(["Rock"], await GenresOfAsync(third.Id));
    }

    [Fact]
    public async Task Rattrapage_GenresDejaLus_NeSontPasRedemandes()
    {
        var track = await _app.AddAsync(1001);
        _app.Deezer.Reset();

        await RunAsync();

        Assert.DoesNotContain(_app.Deezer.Requests, r => r.StartsWith("/album/"));
        Assert.Equal(["Dance", "Rap/Hip Hop"], await GenresOfAsync(track.Id));
    }

    [Fact]
    public async Task Rattrapage_AlbumIndisponible_NeChangeRien_EtLeProchainControleReessaie()
    {
        var track = await AddWithoutGenresAsync(1001);
        _app.Deezer.Intercept = (request, _) => Task.FromResult<HttpResponseMessage?>(
            request.RequestUri!.AbsolutePath.StartsWith("/album/", StringComparison.Ordinal) ? JsonOk("""{"error":{"type":"Exception","message":"Quota limit exceeded","code":4}}""") : null);

        await RunAsync();

        Assert.Empty(await GenresOfAsync(track.Id));
        Assert.Equal(1L, await _app.Api.ScalarAsync<long>($"SELECT count(*) FROM catalogue.tracks WHERE id = {track.Id} AND album_id = 2 AND genres_checked_at IS NULL"));

        // Deezer répond de nouveau : le morceau est rattrapé.
        _app.Deezer.Intercept = null;
        await RunAsync();

        Assert.Equal(["Dance", "Rap/Hip Hop"], await GenresOfAsync(track.Id));
    }

    [Fact]
    public async Task Rattrapage_AlbumSupprime_800_LaisseLeGenreVide_EtNeLeRedemandePlus()
    {
        var track = await AddWithoutGenresAsync(1001);
        _app.Deezer.Intercept = (request, _) => Task.FromResult<HttpResponseMessage?>(
            request.RequestUri!.AbsolutePath.StartsWith("/album/", StringComparison.Ordinal) ? JsonOk("""{"error":{"type":"DataException","message":"no data","code":800}}""") : null);

        await RunAsync();
        _app.Deezer.Intercept = null;
        _app.Deezer.Reset();
        await RunAsync();

        Assert.Empty(await GenresOfAsync(track.Id));
        Assert.Equal(1L, await _app.Api.ScalarAsync<long>($"SELECT count(*) FROM catalogue.tracks WHERE id = {track.Id} AND genres_checked_at IS NOT NULL"));
        Assert.DoesNotContain(_app.Deezer.Requests, r => r.StartsWith("/album/"));
    }

    [Fact]
    public async Task GenreSaisiALaMain_EstReluChezDeezerChaqueMois_EtLesGenresDeDeezerLEcrasent()
    {
        var track = await _app.AddAsync(1001);
        await _app.Admin().PatchAsJsonAsync($"/api/admin/catalogue/tracks/{track.Id}", new RenameTrack("A", "T", "Blues"), Ct);
        _app.Deezer.Reset();

        // Lu il y a moins d'un mois : rien n'est redemandé, le genre saisi reste.
        await RunAsync();
        Assert.DoesNotContain(_app.Deezer.Requests, r => r.StartsWith("/album/"));
        Assert.Equal(["Blues"], await GenresOfAsync(track.Id));

        // Plus d'un mois : l'album est relu, et les genres de Deezer écrasent celui saisi.
        _app.Time.Advance(TimeSpan.FromDays(31));
        await RunAsync();
        Assert.Equal(["Dance", "Rap/Hip Hop"], await GenresOfAsync(track.Id));
        Assert.Equal(0L, await _app.Api.ScalarAsync<long>($"SELECT count(*) FROM catalogue.tracks WHERE id = {track.Id} AND genres_manual"));
    }

    [Fact]
    public async Task Rattrapage_UnMorceauQuiChangeDAlbumChezDeezer_PerdLesGenresDeLAncien()
    {
        var track = await _app.AddAsync(1001);
        await _app.Api.ExecuteAsync($"UPDATE catalogue.tracks SET album_id = 99 WHERE id = {track.Id}");
        _app.Deezer.Reset();

        await RunAsync();

        // L'album chez Deezer (2) n'est plus celui noté (99) : ses genres sont relus.
        Assert.Equal(["/album/2", "/track/1001"], _app.Deezer.Requests.Where(r => !r.EndsWith(".mp3", StringComparison.Ordinal)).Order());
        Assert.Equal(["Dance", "Rap/Hip Hop"], await GenresOfAsync(track.Id));
    }

    [Fact]
    public async Task Rattrapage_NouvelAlbumIndisponible_RetireQuandMemeLesGenresDeLAncien()
    {
        var track = await _app.AddAsync(1001);
        await _app.Api.ExecuteAsync($"UPDATE catalogue.tracks SET album_id = 99 WHERE id = {track.Id}");
        _app.Deezer.Intercept = (request, _) => Task.FromResult<HttpResponseMessage?>(
            request.RequestUri!.AbsolutePath.StartsWith("/album/", StringComparison.Ordinal) ? JsonOk("""{"error":{"type":"Exception","message":"Quota limit exceeded","code":4}}""") : null);

        await RunAsync();

        // Les genres notés étaient ceux de l'album 99 : ils ne valent plus, même si le nouvel album n'a pas pu être lu (il le sera au prochain contrôle).
        Assert.Empty(await GenresOfAsync(track.Id));
        Assert.Equal(1L, await _app.Api.ScalarAsync<long>($"SELECT count(*) FROM catalogue.tracks WHERE id = {track.Id} AND album_id = 2 AND genres_checked_at IS NULL"));
    }

    [Fact]
    public async Task LaTacheEstDeclareeSousSonIdentifiant_EtSonCronParDefaut()
    {
        await using var scope = _app.Api.Services.CreateAsyncScope();

        Assert.Equal("catalogue-refresh", RefreshPreviewsJob.Id);
        Assert.Equal("0 23 * * *", RefreshPreviewsJob.DefaultCron);
        Assert.NotNull(scope.ServiceProvider.GetService<RefreshPreviewsJob>());
    }

    private async Task<PreviewRefreshResult> RunAsync()
    {
        await using var scope = _app.Api.Services.CreateAsyncScope();
        var result = await scope.ServiceProvider.GetRequiredService<RefreshPreviewsJob>().RunAsync(Ct);
        var report = Assert.IsType<Dictionary<string, int>>(result);
        return new PreviewRefreshResult(report["checked"], report["updated"], report["failed"]);
    }

    private static HttpResponseMessage JsonOk(string body) =>
        new(System.Net.HttpStatusCode.OK) { Content = new StringContent(body, System.Text.Encoding.UTF8, "application/json") };
}
