using System.Net;
using System.Net.Http.Json;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.IntegrationTests.Daily;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace InSeconds.IntegrationTests.Playlists;

/// <summary>Modifier la liste d'une playlist faite à la main : la lire, la remplacer (retirer, remplacer un titre sans extrait, renommer), et ce qui ne bouge jamais (les défis déjà tirés).</summary>
public class HandMadeEditTests(PostgresFixture postgres) : IAsyncLifetime
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private readonly ScriptedPlaylistSource _source = new();
    private GameApi _game = null!;

    public async ValueTask InitializeAsync() =>
        _game = await GameApi.CreateAsync(
            await postgres.CreateDatabaseAsync(), tracks: 0, settings: null,
            services =>
            {
                services.RemoveAll<IPlaylistSource>();
                services.AddSingleton<IPlaylistSource>(_source);
            });

    public ValueTask DisposeAsync() => _game.DisposeAsync();

    private async Task<Gamer> NewTesterAsync(string pseudo)
    {
        var gamer = await _game.NewPlayerAsync(pseudo);
        await _game.Api.ExecuteAsync($"INSERT INTO players.account_permissions (player_id, key, granted_at) VALUES ('{gamer.Id}', 'players.tester', now())");
        return gamer;
    }

    private static async Task<PlaylistChallengeResponse> CreateAsync(Gamer gamer, int count, string? title = "Mes tubes")
    {
        var response = await gamer.Client.PostAsJsonAsync(
            "/api/playlists/custom", new CreateHandMadePlaylist(title, [.. Enumerable.Range(1, count).Select(i => (long)i)]), Ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;
    }

    private static Task<HttpResponseMessage> EditAsync(Gamer gamer, string code, IEnumerable<long> ids, string? title = null) =>
        gamer.Client.PutAsJsonAsync($"/api/playlists/{code}/pool", new EditHandMadePool(title, [.. ids]), Ct);

    private static async Task<string> CodeOfProblemAsync(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<ProblemDetails>(Ct))!.Extensions["code"]!.ToString()!;

    [Fact]
    public async Task Lecture_RendLaListeAvecLesMuets_SansLireDeezer()
    {
        var alice = await NewTesterAsync("Alice");
        var created = await CreateAsync(alice, 8);
        await _game.Api.ExecuteAsync("UPDATE playlists.playlist_pool_additions SET preview_state = 2 WHERE deezer_track_id = 3");

        var response = await alice.Client.GetAsync($"/api/playlists/{created.Code}/pool", Ct);
        var pool = (await response.Content.ReadFromJsonAsync<HandMadePoolResponse>(Ct))!;

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("Mes tubes", pool.Title);
        Assert.Equal(8, pool.Tracks.Count);
        Assert.Equal([3L], pool.Tracks.Where(t => t.Silent).Select(t => t.DeezerTrackId));
        Assert.Equal(0, _source.Reads);
    }

    [Fact]
    public async Task Remplacement_UnMuetEstEcrase_LesAutresGardentLeurEtat_EtLeDefiEnvoyeNeBougePas()
    {
        var alice = await NewTesterAsync("Alice");
        var created = await CreateAsync(alice, 8);
        var sentBefore = await _game.Api.ScalarAsync<string>(
            "SELECT string_agg(deezer_track_id::text, ',' ORDER BY deezer_track_id) FROM playlists.playlist_challenge_tracks");
        await _game.Api.ExecuteAsync("UPDATE playlists.playlist_pool_additions SET preview_state = 2 WHERE deezer_track_id = 3");
        await _game.Api.ExecuteAsync("UPDATE playlists.playlist_pool_additions SET preview_state = 1, preview_checked_at = '2020-01-01' WHERE deezer_track_id = 4");

        // Le 3 (muet) est remplacé par le 99.
        var response = await EditAsync(alice, created.Code, [1, 2, 99, 4, 5, 6, 7, 8]);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal("1,2,4,5,6,7,8,99", await _game.Api.ScalarAsync<string>(
            "SELECT string_agg(deezer_track_id::text, ',' ORDER BY deezer_track_id) FROM playlists.playlist_pool_additions"));
        Assert.Equal(1, await _game.Api.ScalarAsync<long>("SELECT preview_state::bigint FROM playlists.playlist_pool_additions WHERE deezer_track_id = 99"));
        // Un morceau resté garde son état et sa date : il n'a pas été relu chez Deezer.
        Assert.Equal(2020, await _game.Api.ScalarAsync<long>("SELECT extract(year FROM preview_checked_at)::bigint FROM playlists.playlist_pool_additions WHERE deezer_track_id = 4"));
        Assert.Equal(sentBefore, await _game.Api.ScalarAsync<string>(
            "SELECT string_agg(deezer_track_id::text, ',' ORDER BY deezer_track_id) FROM playlists.playlist_challenge_tracks"));
    }

    [Fact]
    public async Task NouveauTirage_ApresEdition_PuiseDansLaNouvelleListe()
    {
        var alice = await NewTesterAsync("Alice");
        var created = await CreateAsync(alice, 6);

        await EditAsync(alice, created.Code, [101, 102, 103, 104, 105]);
        var redraw = (await (await alice.Client.PostAsync($"/api/playlists/{created.Code}/redraw", null, Ct)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;

        Assert.Equal(5, redraw.PlayableTracks);
        Assert.Equal("101,102,103,104,105", await _game.Api.ScalarAsync<string>(
            "SELECT string_agg(deezer_track_id::text, ',' ORDER BY deezer_track_id) FROM playlists.playlist_challenge_tracks WHERE challenge_id = (SELECT max(id) FROM playlists.playlist_challenges)"));
    }

    [Fact]
    public async Task Renommer_ChangeLeNomDeTousLesDefisDeLaPlaylist_EtUnNomReserveEstRemplace()
    {
        var alice = await NewTesterAsync("Alice");
        var created = await CreateAsync(alice, 6);
        await alice.Client.PostAsync($"/api/playlists/{created.Code}/redraw", null, Ct);

        await EditAsync(alice, created.Code, Enumerable.Range(1, 6).Select(i => (long)i), "Soirée du samedi");

        Assert.Equal(2, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_challenges WHERE playlist_title = 'Soirée du samedi'"));
    }

    [Fact]
    public async Task SousLeMinimum_EstRefuse_SansAppelDeezer_EtLaListeNeBougePas()
    {
        var alice = await NewTesterAsync("Alice");
        var created = await CreateAsync(alice, 8);

        var response = await EditAsync(alice, created.Code, [1, 2, 3, 4]);

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal("playlists.not_enough_tracks", await CodeOfProblemAsync(response));
        Assert.Equal(8, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_pool_additions"));
    }

    [Fact]
    public async Task PlusDeCinquanteMorceaux_OuUnDoublon_SontRefuses()
    {
        var alice = await NewTesterAsync("Alice");
        var created = await CreateAsync(alice, 8);

        var tooMany = await EditAsync(alice, created.Code, Enumerable.Range(1, 51).Select(i => (long)i));
        var duplicate = await EditAsync(alice, created.Code, [1, 2, 3, 4, 4, 5]);

        Assert.Equal(HttpStatusCode.BadRequest, tooMany.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, duplicate.StatusCode);
    }

    [Fact]
    public async Task UnMorceauSansExtrait_EstRefuse_EtUnePanneDeezerDit503_SansRienChanger()
    {
        var alice = await NewTesterAsync("Alice");
        var created = await CreateAsync(alice, 8);
        _source.TrackLookups[50] = new PlaylistTrackLookup.NotPlayable();
        _source.TrackLookups[51] = new PlaylistTrackLookup.Unavailable();

        var silent = await EditAsync(alice, created.Code, [1, 2, 3, 4, 50]);
        var down = await EditAsync(alice, created.Code, [1, 2, 3, 4, 51]);

        Assert.Equal("playlists.track_not_playable", await CodeOfProblemAsync(silent));
        Assert.Equal(HttpStatusCode.ServiceUnavailable, down.StatusCode);
        Assert.Equal(8, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_pool_additions"));
    }

    [Fact]
    public async Task UnAutreCreateur_UnNonTesteur_EtUnDefiPasAlaMain_SontRefuses()
    {
        var alice = await NewTesterAsync("Alice");
        var bob = await NewTesterAsync("Bob");
        var created = await CreateAsync(alice, 6);
        var plain = await _game.NewPlayerAsync("Carole");
        _source.Reading = ScriptedPlaylistSource.Found("Deezer", 20);
        var deezer = (await (await alice.Client.PostAsJsonAsync("/api/playlists", new CreatePlaylistChallenge("123"), Ct)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;

        var other = await EditAsync(bob, created.Code, [1, 2, 3, 4, 5]);
        var notTester = await EditAsync(plain, created.Code, [1, 2, 3, 4, 5]);
        var notHandMade = await EditAsync(alice, deezer.Code, [1, 2, 3, 4, 5]);
        var read = await bob.Client.GetAsync($"/api/playlists/{created.Code}/pool", Ct);

        Assert.Equal("playlists.challenge_not_found", await CodeOfProblemAsync(other));
        Assert.Equal(HttpStatusCode.Forbidden, notTester.StatusCode);
        Assert.Equal("playlists.not_a_hand_made_playlist", await CodeOfProblemAsync(notHandMade));
        Assert.Equal(HttpStatusCode.NotFound, read.StatusCode);
    }
}
