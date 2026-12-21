using System.Net;
using System.Net.Http.Json;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.IntegrationTests.Daily;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace InSeconds.IntegrationTests.Playlists;

/// <summary>
/// « Tes playlists » : <c>GET /api/playlists/mine</c> rend une ligne par playlist du créateur, décrite par son défi le plus récent, réservée aux testeurs, et
/// ne montre jamais les playlists d'un autre joueur.
/// </summary>
public class MyPlaylistsTests(PostgresFixture postgres) : IAsyncLifetime
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private readonly ScriptedPlaylistSource _deezer = new();
    private GameApi _game = null!;

    public async ValueTask InitializeAsync() =>
        _game = await GameApi.CreateAsync(
            await postgres.CreateDatabaseAsync(), tracks: 0, settings: null,
            services =>
            {
                services.RemoveAll<IPlaylistSource>();
                services.AddSingleton<IPlaylistSource>(_deezer);
            });

    public ValueTask DisposeAsync() => _game.DisposeAsync();

    private async Task<Gamer> NewTesterAsync(string pseudo)
    {
        var gamer = await _game.NewPlayerAsync(pseudo);
        await _game.Api.ExecuteAsync($"INSERT INTO players.account_permissions (player_id, key, granted_at) VALUES ('{gamer.Id}', 'players.tester', now())");
        return gamer;
    }

    private static async Task<PlaylistChallengeResponse> CreateAsync(Gamer gamer, string pasted = "https://www.deezer.com/fr/playlist/9876543210") =>
        (await (await gamer.Client.PostAsJsonAsync("/api/playlists", new CreatePlaylistChallenge(pasted), Ct)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;

    private static async Task<MyPlaylistsResponse> MineAsync(Gamer gamer) =>
        (await gamer.Client.GetFromJsonAsync<MyPlaylistsResponse>("/api/playlists/mine", Ct))!;

    [Fact]
    public async Task UnTesteurSansDefi_VoitUneListeVide()
    {
        var alice = await NewTesterAsync("Alice");

        Assert.Empty((await MineAsync(alice)).Playlists);
    }

    [Fact]
    public async Task UnePlaylistTireePlusieursFois_ResteUneSeuleLigne_AvecLeCodeDuDefiLePlusRecent()
    {
        _deezer.Reading = ScriptedPlaylistSource.Found("Soirée 90s", 20);
        var alice = await NewTesterAsync("Alice");
        var first = await CreateAsync(alice);
        _game.Time.Advance(TimeSpan.FromMinutes(1));
        var second = (await (await alice.Client.PostAsync($"/api/playlists/{first.Code}/redraw", null, Ct)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;

        var line = Assert.Single((await MineAsync(alice)).Playlists);

        Assert.Equal((second.Code, "Soirée 90s", "deezer"), (line.Code, line.Title, line.Kind));
    }

    [Fact]
    public async Task UneLigne_DitLesMorceauxVus_LeSurN_EtLesNouveauxTitres()
    {
        _deezer.Reading = ScriptedPlaylistSource.Found("Soirée 90s", 20);
        // Deezer annonce 32 titres à la vérification que le nouveau tirage met en file : sans cela elle rend 0 (le réglage par défaut du faux) et, passant entre le
        // réglage de la taille et sa lecture, efface les douze nouveaux titres selon l'ordre des tâches.
        _deezer.Check = new PlaylistCheck.Found(32);
        var alice = await NewTesterAsync("Alice");
        var first = await CreateAsync(alice);

        var line = Assert.Single((await MineAsync(alice)).Playlists);
        Assert.Equal((5, 20, (int?)null), (line.SeenTracks, line.PlayableTracks, line.NewTracks));

        // Un nouveau tirage préfère les jamais vus : dix morceaux distincts.
        var second = (await (await alice.Client.PostAsync($"/api/playlists/{first.Code}/redraw", null, Ct)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;
        Assert.Equal(10, Assert.Single((await MineAsync(alice)).Playlists).SeenTracks);

        // La vérification silencieuse a vu Deezer passer à 32 titres, tous jouables : douze nouveaux titres jouables depuis le dernier tirage.
        await _game.Api.ExecuteAsync("UPDATE playlists.playlist_sources SET announced_tracks = 32, playable_tracks = 32, silent_tracks = 0");
        Assert.Equal(12, Assert.Single((await MineAsync(alice)).Playlists).NewTracks);

        // Un nouveau tirage tire dans la dernière liste connue, sans attendre Deezer : tant que la relecture en file n'est pas passée, les douze restent à voir.
        _game.Time.Advance(TimeSpan.FromMinutes(1));
        var stale = (await alice.Client.PostAsync($"/api/playlists/{second.Code}/redraw", null, Ct)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct);
        Assert.Equal(12, Assert.Single((await MineAsync(alice)).Playlists).NewTracks);

        // La liste relue à côté annonce les 32 titres : le tirage suivant les connaît, plus rien de nouveau tant que Deezer ne bouge plus.
        _deezer.Reading = ScriptedPlaylistSource.FoundAnnouncing("Soirée 90s", 32, 32);
        _game.Time.Advance(TimeSpan.FromMinutes(1));
        await alice.Client.PostAsync($"/api/playlists/{(await stale)!.Code}/redraw", null, Ct);
        Assert.Null(Assert.Single((await MineAsync(alice)).Playlists).NewTracks);
    }

    [Fact]
    public async Task LesPlaylistsDeLOrigineDifferente_ONtLeurGenre_EtLaPlusRecenteVientEnPremier()
    {
        var alice = await NewTesterAsync("Alice");
        _deezer.Reading = ScriptedPlaylistSource.Found("Ma playlist bleue", 20);
        await CreateAsync(alice);
        _game.Time.Advance(TimeSpan.FromMinutes(1));
        _deezer.Reading = ScriptedPlaylistSource.FoundFromSpotify("Ma playlist verte", 20, 25);
        await CreateAsync(alice, "https://open.spotify.com/playlist/37i9dQZF1DX8a1tdzq5tbM");
        _game.Time.Advance(TimeSpan.FromMinutes(1));
        var hand = await alice.Client.PostAsJsonAsync("/api/playlists/custom", new CreateHandMadePlaylist("Ma soirée rock", [1, 2, 3, 4, 5, 6]), Ct);
        Assert.Equal(HttpStatusCode.OK, hand.StatusCode);

        var lines = (await MineAsync(alice)).Playlists;

        Assert.Equal([("Ma soirée rock", "hand"), ("Ma playlist verte", "spotify"), ("Ma playlist bleue", "deezer")], lines.Select(l => (l.Title, l.Kind)));
    }

    [Fact]
    public async Task UnJoueur_NeVoitJamaisLesPlaylistsDUnAutre()
    {
        _deezer.Reading = ScriptedPlaylistSource.Found("À Alice", 20);
        var alice = await NewTesterAsync("Alice");
        var bob = await NewTesterAsync("Bob");
        await CreateAsync(alice);

        Assert.Empty((await MineAsync(bob)).Playlists);
        Assert.Single((await MineAsync(alice)).Playlists);
    }

    [Fact]
    public async Task SansLeDroitTesteur_403_EtSansCookie_401()
    {
        var plain = await _game.NewPlayerAsync("Simple");

        Assert.Equal(HttpStatusCode.Forbidden, (await plain.Client.GetAsync("/api/playlists/mine", Ct)).StatusCode);
        using var anonymous = _game.Api.CreateClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/api/playlists/mine", Ct)).StatusCode);
    }
}
