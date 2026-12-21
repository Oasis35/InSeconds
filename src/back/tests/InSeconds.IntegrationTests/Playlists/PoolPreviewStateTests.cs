using System.Net;
using System.Net.Http.Json;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.IntegrationTests.Daily;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace InSeconds.IntegrationTests.Playlists;

/// <summary>L'état des extraits du pool d'une playlist faite à la main : un muet n'est jamais tiré, un muet vu au jeu est marqué, la vérification en file le revoit.</summary>
public class PoolPreviewStateTests(PostgresFixture postgres) : IAsyncLifetime
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private readonly ScriptedPlaylistSource _source = new();
    private GameApi _game = null!;

    public async ValueTask InitializeAsync()
    {
        _game = await GameApi.CreateAsync(
            await postgres.CreateDatabaseAsync(), tracks: 0, settings: null,
            services =>
            {
                services.RemoveAll<IPlaylistSource>();
                services.AddSingleton<IPlaylistSource>(_source);
            });
        _game.Time.SetUtcNow(DateTimeOffset.UtcNow);
    }

    public ValueTask DisposeAsync() => _game.DisposeAsync();

    private async Task<Gamer> NewTesterAsync(string pseudo)
    {
        var gamer = await _game.NewPlayerAsync(pseudo);
        await _game.Api.ExecuteAsync($"INSERT INTO players.account_permissions (player_id, key, granted_at) VALUES ('{gamer.Id}', 'players.tester', now())");
        return gamer;
    }

    private static async Task<PlaylistChallengeResponse> CreateAsync(Gamer gamer, int count) =>
        (await (await gamer.Client.PostAsJsonAsync("/api/playlists/custom", new CreateHandMadePlaylist("Mes tubes", [.. Enumerable.Range(1, count).Select(i => (long)i)]), Ct))
            .Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;

    private Task<long> StateOfAsync(long trackId) =>
        _game.Api.ScalarAsync<long>($"SELECT preview_state::bigint FROM playlists.playlist_pool_additions WHERE deezer_track_id = {trackId}");

    private async Task WaitForAsync(Func<bool> condition)
    {
        for (var i = 0; i < 200 && !condition(); i++)
        {
            _game.Time.Advance(TimeSpan.FromMilliseconds(300));
            await Task.Delay(25, Ct);
        }

        Assert.True(condition(), "La vérification n'a pas eu lieu à temps.");
    }

    [Fact]
    public async Task Creation_MarqueLesMorceauxChoisisJouables()
    {
        var alice = await NewTesterAsync("Alice");

        await CreateAsync(alice, 6);

        Assert.Equal(6, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_pool_additions WHERE preview_state = 1 AND preview_checked_at IS NOT NULL"));
    }

    [Fact]
    public async Task NouveauTirage_NeTireJamaisUnMorceauMuet()
    {
        var alice = await NewTesterAsync("Alice");
        var created = await CreateAsync(alice, 10);
        await _game.Api.ExecuteAsync("UPDATE playlists.playlist_pool_additions SET preview_state = 2 WHERE deezer_track_id IN (1, 2, 3)");

        for (var i = 0; i < 8; i++)
            Assert.Equal(HttpStatusCode.OK, (await alice.Client.PostAsync($"/api/playlists/{created.Code}/redraw", null, Ct)).StatusCode);

        // Les cinq du premier tirage ont pu contenir des muets (ils ne l'étaient pas encore) : seuls les huit nouveaux défis comptent.
        Assert.Equal(0, await _game.Api.ScalarAsync<long>(
            "SELECT count(*) FROM playlists.playlist_challenge_tracks t JOIN playlists.playlist_challenges c ON c.id = t.challenge_id " +
            "WHERE c.id <> (SELECT min(id) FROM playlists.playlist_challenges) AND t.artist IN ('Trouvé 1', 'Trouvé 2', 'Trouvé 3')"));
    }

    [Fact]
    public async Task NouveauTirage_SousCinqJouables_EstRefuse()
    {
        var alice = await NewTesterAsync("Alice");
        var created = await CreateAsync(alice, 7);
        await _game.Api.ExecuteAsync("UPDATE playlists.playlist_pool_additions SET preview_state = 2 WHERE deezer_track_id IN (1, 2, 3)");

        var response = await alice.Client.PostAsync($"/api/playlists/{created.Code}/redraw", null, Ct);

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal("playlists.not_enough_tracks", (await response.Content.ReadFromJsonAsync<ProblemDetails>(Ct))!.Extensions["code"]!.ToString());
    }

    [Fact]
    public async Task UnMuetVuAuJeu_EstMarque_UnMorceauSansReponseNeLEstPas_Piege16()
    {
        var alice = await NewTesterAsync("Alice");
        var created = await CreateAsync(alice, 10);
        var tracks = await _game.Api.ScalarAsync<string>(
            "SELECT string_agg(deezer_track_id::text, ',') FROM playlists.playlist_challenge_tracks WHERE challenge_id = (SELECT min(id) FROM playlists.playlist_challenges)");
        var ids = tracks!.Split(',').Select(long.Parse).ToList();
        _source.WithoutPreview.Add(ids[0]);

        var response = await alice.Client.GetAsync($"/api/playlists/{created.Code}/previews", Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(2, await StateOfAsync(ids[0]));
        Assert.Equal(1, await StateOfAsync(ids[1]));

        // Deezer n'a pas répondu pour un autre : rien n'est conclu (piège 16), le front redemande (503), aucun état ne change.
        _source.WithoutPreview.Clear();
        _source.UnavailablePreview.Add(ids[2]);
        Assert.Equal(HttpStatusCode.ServiceUnavailable, (await alice.Client.GetAsync($"/api/playlists/{created.Code}/previews", Ct)).StatusCode);
        Assert.Equal(1, await StateOfAsync(ids[2]));
    }

    [Fact]
    public async Task OuvrirLaListe_RevoitLesExtraits_UnMuetRevientQuandIlRedevientJouable()
    {
        var alice = await NewTesterAsync("Alice");
        await CreateAsync(alice, 8);
        _source.WithoutPreview.Add(2);
        _game.Time.Advance(PoolPreviewChecks.RecheckAfter + TimeSpan.FromMinutes(1));

        await alice.Client.GetAsync("/api/playlists/mine", Ct);
        await WaitForAsync(() => StateOfAsync(2).GetAwaiter().GetResult() == 2);

        Assert.Equal(1, await StateOfAsync(1));

        // Plus tard, l'extrait est de retour : le titre revient dans le pool.
        _source.WithoutPreview.Clear();
        _game.Time.Advance(PoolPreviewChecks.RecheckAfter + TimeSpan.FromMinutes(1));
        await alice.Client.GetAsync("/api/playlists/mine", Ct);
        await WaitForAsync(() => StateOfAsync(2).GetAwaiter().GetResult() == 1);
    }

    [Fact]
    public async Task Verification_DeezerSansReponse_NeChangeAucunEtat_Piege16()
    {
        var alice = await NewTesterAsync("Alice");
        await CreateAsync(alice, 6);
        _source.UnavailablePreview.Add(3);
        _game.Time.Advance(PoolPreviewChecks.RecheckAfter + TimeSpan.FromMinutes(1));

        await alice.Client.GetAsync("/api/playlists/mine", Ct);
        // La réservation date le morceau de l'horloge de l'API (dans le futur pour la base) ; sans réponse de Deezer, il est reporté de dix minutes seulement.
        await WaitForAsync(() => _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_pool_additions WHERE deezer_track_id = 3 AND preview_checked_at < now() + interval '1 hour'").GetAwaiter().GetResult() == 1);

        Assert.Equal(1, await StateOfAsync(3));
    }

    [Fact]
    public async Task UnTirage_NoteCombienDeJouablesEtDeMuetsLaPlaylistDeezerContient()
    {
        var alice = await NewTesterAsync("Alice");
        _source.Reading = new PlaylistReading.Found(new PlaylistContent(
            9876543210, "Soirée 90s", 10,
            [.. Enumerable.Range(1, 7).Select(i => new PlaylistTrack(i, $"Artiste {i}", $"Titre {i}", $"Titre {i}", null))],
            Silent: [.. Enumerable.Range(8, 3).Select(i => new PlaylistTrack(i, $"Artiste {i}", $"Titre {i}", $"Titre {i}", null))]));

        var response = await alice.Client.PostAsJsonAsync("/api/playlists", new CreatePlaylistChallenge("https://www.deezer.com/fr/playlist/9876543210"), Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(7, await _game.Api.ScalarAsync<long>("SELECT playable_tracks::bigint FROM playlists.playlist_sources WHERE playlist_id = 9876543210"));
        Assert.Equal(3, await _game.Api.ScalarAsync<long>("SELECT silent_tracks::bigint FROM playlists.playlist_sources WHERE playlist_id = 9876543210"));
    }
}
