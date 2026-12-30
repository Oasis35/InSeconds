using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.IntegrationTests.Daily;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace InSeconds.IntegrationTests.Playlists;

/// <summary>La vérification, la relecture et les compteurs valent pour toutes les origines : Deezer, Spotify et faite à la main.</summary>
public class UniversalRefreshTests(PostgresFixture postgres) : IAsyncLifetime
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

    private static Task<HttpResponseMessage> CreateAsync(Gamer gamer, string pasted) =>
        gamer.Client.PostAsJsonAsync("/api/playlists", new CreatePlaylistChallenge(pasted), Ct);

    private static async Task<MyPlaylistsResponse> MineAsync(Gamer gamer) =>
        (await gamer.Client.GetFromJsonAsync<MyPlaylistsResponse>("/api/playlists/mine", Ct))!;

    private async Task WaitForAsync(Func<bool> condition)
    {
        for (var i = 0; i < 200 && !condition(); i++)
        {
            _game.Time.Advance(TimeSpan.FromMilliseconds(300));
            await Task.Delay(25, Ct);
        }

        Assert.True(condition(), "La vérification n'a pas eu lieu à temps.");
    }

    private const string SpotifyLink = "https://open.spotify.com/playlist/37i9dQZF1DX8a1tdzq5tbM";

    [Fact]
    public async Task UnePlaylistSpotify_EstVerifieeParSonOrigine_UneInchangeeNEstPasRelue()
    {
        var alice = await NewTesterAsync("Alice");
        _source.Reading = ScriptedPlaylistSource.FoundFromSpotify("Sons du week-end", found: 8, read: 10);
        _source.Check = new PlaylistCheck.Found(10, "aaa");
        await CreateAsync(alice, SpotifyLink);
        _source.CacheEmpty = true;
        _game.Time.Advance(TimeSpan.FromMinutes(20));

        // Première vérification : la ligne n'a pas d'empreinte connue, la taille est la même : rien ne change, aucune relecture de la conversion, même si le cache s'est
        // vidé (seul « Actualiser » de l'admin reconvertit pour le remplir).
        await MineAsync(alice);
        await WaitForAsync(() => _source.Checked.Count == 1);
        await WaitForAsync(() => _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_sources WHERE refresh_claimed_at IS NOT NULL").GetAwaiter().GetResult() == 0);

        Assert.Equal(["https://open.spotify.com/playlist/37i9dQZF1DX8a1tdzq5tbM"], _source.CheckedOrigins);
        Assert.Equal(1, _source.Reads);
    }

    [Fact]
    public async Task UnePlaylistSpotifyModifiee_EstRelue_EtSesCompteursSontMisAJour()
    {
        var alice = await NewTesterAsync("Alice");
        _source.Reading = ScriptedPlaylistSource.FoundFromSpotify("Sons du week-end", found: 8, read: 10);
        _source.Check = new PlaylistCheck.Found(10, "aaa");
        await CreateAsync(alice, SpotifyLink);
        _game.Time.Advance(TimeSpan.FromMinutes(20));
        await MineAsync(alice);
        await WaitForAsync(() => _source.Checked.Count == 1);
        await WaitForAsync(() => _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_sources WHERE refresh_claimed_at IS NOT NULL").GetAwaiter().GetResult() == 0);

        // Un morceau est remplacé à taille égale (l'empreinte change) : la conversion est relue.
        _source.Reading = ScriptedPlaylistSource.FoundFromSpotify("Sons du week-end", found: 9, read: 12);
        _source.Check = new PlaylistCheck.Found(12, "bbb");
        _game.Time.Advance(TimeSpan.FromMinutes(20));
        await MineAsync(alice);
        await WaitForAsync(() => _source.Reads == 2);
        // La taille s'enregistre après les compteurs (et libère la ligne) : on attend la fin de la vérification.
        await WaitForAsync(() => _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_sources WHERE refresh_claimed_at IS NOT NULL").GetAwaiter().GetResult() == 0);

        var line = Assert.Single((await MineAsync(alice)).Playlists);
        Assert.Equal(1, _source.QueuedReads);
        Assert.Equal((12, 9, 3, 1), (line.AnnouncedTracks, line.CurrentPlayableTracks, line.SilentTracks, line.NewTracks));
    }

    [Fact]
    public async Task Piege16_UneConversionPartielle_NeDonnePasSesCompteurs_EtEstRefaiteALaVerification()
    {
        var alice = await NewTesterAsync("Alice");
        var whole = (PlaylistReading.Found)ScriptedPlaylistSource.FoundFromSpotify("Sons du week-end", found: 8, read: 10);
        _source.Reading = new PlaylistReading.Found(whole.Playlist with { Partial = true });
        _source.Check = new PlaylistCheck.Found(10, "aaa");
        Assert.Equal(System.Net.HttpStatusCode.OK, (await CreateAsync(alice, SpotifyLink)).StatusCode);
        Assert.Equal(1, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_sources WHERE playable_tracks IS NULL AND silent_tracks IS NULL"));

        // Deezer répond de nouveau : la même page est reconvertie, bien qu'inchangée.
        _source.Reading = whole;
        _game.Time.Advance(TimeSpan.FromMinutes(20));
        await MineAsync(alice);
        await WaitForAsync(() => _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_sources WHERE playable_tracks = 8 AND silent_tracks = 2").GetAwaiter().GetResult() == 1);
    }

    [Fact]
    public async Task UnePanneDeSpotify_NeChangeRien_Piege16()
    {
        var alice = await NewTesterAsync("Alice");
        _source.Reading = ScriptedPlaylistSource.FoundFromSpotify("Sons du week-end", found: 8, read: 10);
        _source.Check = new PlaylistCheck.Found(10, "aaa");
        await CreateAsync(alice, SpotifyLink);
        _game.Time.Advance(TimeSpan.FromMinutes(20));
        _source.Check = new PlaylistCheck.Unavailable();

        await MineAsync(alice);
        await WaitForAsync(() => _source.Checked.Count == 1);
        _game.Time.Advance(TimeSpan.FromMinutes(1));

        var line = Assert.Single((await MineAsync(alice)).Playlists);
        Assert.False(line.Gone);
        Assert.Equal((10, 8, 2), (line.AnnouncedTracks, line.CurrentPlayableTracks, line.SilentTracks));
    }

    [Fact]
    public async Task UnePlaylistDeezer_RendJouablesEtMuets_EtLesNouveauxNeCompteQueDesJouables()
    {
        var alice = await NewTesterAsync("Alice");
        _source.Reading = ScriptedPlaylistSource.Found("Soirée 90s", 20);
        await CreateAsync(alice, "https://www.deezer.com/fr/playlist/9876543210");
        await _game.Api.ExecuteAsync("UPDATE playlists.playlist_sources SET announced_tracks = 30, playable_tracks = 22, silent_tracks = 8, checked_at = now()");

        var line = Assert.Single((await MineAsync(alice)).Playlists);

        // Trente annoncés, dont huit muets : deux titres jouables de plus qu'au tirage (20), pas dix.
        Assert.Equal((30, 22, 8, 2), (line.AnnouncedTracks, line.CurrentPlayableTracks, line.SilentTracks, line.NewTracks));
    }

    [Fact]
    public async Task UneVersionJouableTrouveeDepuisLeTirage_NEstPasUnNouveauTitre()
    {
        var alice = await NewTesterAsync("Alice");
        _source.Reading = ScriptedPlaylistSource.FoundAnnouncing("Soirée 90s", 12, 60);
        await CreateAsync(alice, "https://www.deezer.com/fr/playlist/9876543210");

        // La recherche en arrière-plan a trouvé quarante versions jouables : la playlist n'a pas grandi, rien de nouveau.
        await _game.Api.ExecuteAsync("UPDATE playlists.playlist_sources SET announced_tracks = 60, playable_tracks = 52, silent_tracks = 8, checked_at = now()");
        Assert.Null(Assert.Single((await MineAsync(alice)).Playlists).NewTracks);

        // Deux titres ajoutés chez Deezer : deux nouveaux, pas quarante-deux.
        await _game.Api.ExecuteAsync("UPDATE playlists.playlist_sources SET announced_tracks = 62, playable_tracks = 54, checked_at = now()");
        Assert.Equal(2, Assert.Single((await MineAsync(alice)).Playlists).NewTracks);
    }

    [Fact]
    public async Task UnePlaylistFaiteALaMain_RendLesCompteursDeSonPool()
    {
        var alice = await NewTesterAsync("Alice");
        await alice.Client.PostAsJsonAsync("/api/playlists/custom", new CreateHandMadePlaylist("Mes tubes", [.. Enumerable.Range(1, 9).Select(i => (long)i)]), Ct);
        await _game.Api.ExecuteAsync("UPDATE playlists.playlist_pool_additions SET preview_state = 2 WHERE deezer_track_id IN (1, 2)");

        var line = Assert.Single((await MineAsync(alice)).Playlists);

        Assert.Equal((9, 7, 2), (line.AnnouncedTracks, line.CurrentPlayableTracks, line.SilentTracks));
    }

    [Fact]
    public async Task UneSpotifyAvecAjoutsDuCreateur_CompteLesRetrouvesCommeJouables_EtPlusCommePerdus()
    {
        var alice = await NewTesterAsync("Alice");
        _source.Reading = ScriptedPlaylistSource.FoundFromSpotify("Sons du week-end", found: 8, read: 10);
        await CreateAsync(alice, SpotifyLink);
        // Deux morceaux perdus retrouvés à la main : ils rejoignent le pool du créateur.
        await _game.Api.ExecuteAsync(
            $"INSERT INTO playlists.playlist_pool_additions (creator_id, playlist_id, deezer_track_id, source_key, artist, title, display_title, added_at) " +
            $"SELECT '{alice.Id}', playlist_id, 9000 + g, repeat('a', 31) || g::text, 'A', 'T', 'T', now() FROM playlists.playlist_challenges, generate_series(1, 2) g");

        var line = Assert.Single((await MineAsync(alice)).Playlists);

        Assert.Equal((10, 0), (line.CurrentPlayableTracks, line.SilentTracks));
    }

    [Fact]
    public async Task UneSpotifyDisparue_EstMarqueeSansOublierLeCacheDeezer()
    {
        var alice = await NewTesterAsync("Alice");
        _source.Reading = ScriptedPlaylistSource.FoundFromSpotify("Sons du week-end", found: 8, read: 10);
        await CreateAsync(alice, SpotifyLink);
        _source.Check = new PlaylistCheck.NotFound();
        _game.Time.Advance(TimeSpan.FromMinutes(20));

        await MineAsync(alice);
        await WaitForAsync(() => _source.Checked.Count == 1);
        await WaitForAsync(() => _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_sources WHERE gone").GetAwaiter().GetResult() == 1);

        Assert.Empty(_source.Forgotten);
    }

    [Fact]
    public async Task LeTirageDUneSpotify_LitLaDerniereListeConnue_SansLireLaSource()
    {
        var alice = await NewTesterAsync("Alice");
        _source.Reading = ScriptedPlaylistSource.FoundFromSpotify("Sons du week-end", found: 8, read: 10);
        var created = (await (await CreateAsync(alice, SpotifyLink)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;

        var response = await alice.Client.PostAsync($"/api/playlists/{created.Code}/redraw", null, Ct);

        // Comme une playlist Deezer : le ▶ passe par la lecture « sans attendre » (le cache de la liste convertie), jamais par la lecture ordinaire.
        Assert.True(response.IsSuccessStatusCode);
        Assert.Equal((1, 1), (_source.Reads, _source.CachedReads));
    }
}
