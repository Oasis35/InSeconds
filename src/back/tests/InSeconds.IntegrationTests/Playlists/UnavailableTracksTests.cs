using System.Net;
using System.Net.Http.Json;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.IntegrationTests.Daily;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace InSeconds.IntegrationTests.Playlists;

/// <summary>
/// Les titres indisponibles d'une playlist, montrés à son seul créateur par le « i » de « Tes playlists » : la même liste que la fiche de l'admin, sans jamais appeler un service, et rien
/// d'un titre qui peut sortir (piège 31).
/// </summary>
public class UnavailableTracksTests(PostgresFixture postgres) : IAsyncLifetime
{
    private const string SpotifyLink = "https://open.spotify.com/playlist/37i9dQZF1DX8a1tdzq5tbM";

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

    private static PlaylistReading DeezerList(int playable, int silent) => new PlaylistReading.Found(new PlaylistContent(
        9876543210, "Road trip", playable + silent, [.. Enumerable.Range(1, playable).Select(i => new PlaylistTrack(i, $"Artiste {i}", $"Titre {i}", $"Titre {i}", null))],
        Silent: [.. Enumerable.Range(901, silent).Select(i => new PlaylistTrack(i, $"Muet {i}", $"Sans son {i}", $"Sans son {i}", null))]));

    private async Task<string> CreateAsync(Gamer gamer, PlaylistReading reading, string link = "123")
    {
        _source.Reading = reading;
        var response = (await gamer.Client.PostAsJsonAsync("/api/playlists", new CreatePlaylistChallenge(link), Ct)).EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!.Code;
    }

    private async Task<string> CreateHandMadeAsync(Gamer gamer, int count)
    {
        var response = await gamer.Client.PostAsJsonAsync("/api/playlists/custom", new CreateHandMadePlaylist("Mes tubes", [.. Enumerable.Range(1, count).Select(i => (long)i)]), Ct);
        return (await response.EnsureSuccessStatusCode().Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!.Code;
    }

    private static async Task<UnavailablePlaylistTracksResponse> ReadAsync(Gamer gamer, string code) =>
        (await gamer.Client.GetFromJsonAsync<UnavailablePlaylistTracksResponse>($"/api/playlists/{code}/unavailable", Ct))!;

    private static async Task<(HttpStatusCode, string)> RefusalAsync(HttpClient client, string code)
    {
        var response = await client.GetAsync($"/api/playlists/{code}/unavailable", Ct);
        return (response.StatusCode, (await response.Content.ReadFromJsonAsync<ProblemDetails>(Ct))!.Extensions["code"]!.ToString()!);
    }

    [Fact]
    public async Task Deezer_RendLesTitresSansExtrait_EtLaTailleAnnoncee_SansRienProposerDeChercher()
    {
        var alice = await NewTesterAsync("Alice");
        var code = await CreateAsync(alice, DeezerList(playable: 12, silent: 2));

        var response = await ReadAsync(alice, code);

        Assert.Equal([new("Muet 901", "Sans son 901", false), new("Muet 902", "Sans son 902", false)], response.Tracks);
        Assert.Equal((14, false), (response.AnnouncedTracks, response.SourceCapped));
    }

    [Fact]
    public async Task Deezer_PlusLongueQueCeQuOnLit_LaTailleSArreteAuPlafondDeLecture()
    {
        var alice = await NewTesterAsync("Alice");
        var code = await CreateAsync(alice, ScriptedPlaylistSource.FoundAnnouncing("Énorme", playable: 20, announced: 5000));

        Assert.Equal(1200, (await ReadAsync(alice, code)).AnnouncedTracks);
    }

    [Fact]
    public async Task Spotify_RendLesPerdusAChercher_PuisLesMuetsDuPool_EtUnRetrouveQuitteLaListe()
    {
        var alice = await NewTesterAsync("Alice");
        var code = await CreateAsync(alice, ScriptedPlaylistSource.FoundFromSpotify("Soirée", found: 8, read: 11), SpotifyLink);
        foreach (var (track, lost) in new[] { (501L, 9), (502L, 10) })
            (await alice.Client.PostAsJsonAsync($"/api/playlists/{code}/additions", new AddPoolTrack(track, $"Perdu {lost}", $"Chanson {lost}"), Ct)).EnsureSuccessStatusCode();
        await _game.Api.ExecuteAsync("UPDATE playlists.playlist_pool_additions SET preview_state = 2 WHERE deezer_track_id = 502");

        var response = await ReadAsync(alice, code);

        // Le perdu 9, retrouvé et jouable, n'y est plus ; le 10, retrouvé puis devenu muet, y est comme muet du pool : il ne se cherche plus.
        Assert.Equal([("Chanson 11", true), ("Morceau 502", false)], response.Tracks!.Select(t => (t.Title, t.CanFind)));
        Assert.Equal((11, false), (response.AnnouncedTracks, response.SourceCapped));
    }

    [Fact]
    public async Task Spotify_AuMaximumDeCentTitres_LeDit()
    {
        var alice = await NewTesterAsync("Alice");
        var code = await CreateAsync(alice, ScriptedPlaylistSource.FoundFromSpotify("Soirée", found: 90, read: 100), SpotifyLink);

        var response = await ReadAsync(alice, code);

        Assert.Equal((10, 100, true), (response.Tracks!.Count, response.AnnouncedTracks, response.SourceCapped));
    }

    [Fact]
    public async Task Piege31_FaiteALaMain_RendLesMuetsDeSonPool_JamaisCeluiDontUneVersionPeutSortir()
    {
        var alice = await NewTesterAsync("Alice");
        var code = await CreateHandMadeAsync(alice, 7);
        await _game.Api.ExecuteAsync("UPDATE playlists.playlist_pool_additions SET preview_state = 2 WHERE deezer_track_id IN (1, 2)");
        await _game.Api.ExecuteAsync("""
            INSERT INTO catalogue.deezer_substitutions (original_deezer_track_id, original_artist, original_title, replacement_deezer_track_id, replacement_artist, replacement_title, kind, origin, status, created_at, last_read_at)
            VALUES (1, 'Trouvé 1', 'Titre', 101, 'Trouvé 1', 'Version 101', 2, 3, 0, now(), now() - interval '10 days')
            """);
        var readAt = await _game.Api.ScalarAsync<DateTime>("SELECT last_read_at FROM catalogue.deezer_substitutions");

        var response = await ReadAsync(alice, code);

        Assert.Equal("Morceau 2", Assert.Single(response.Tracks!).Title);
        Assert.Equal(7, response.AnnouncedTracks);
        // Une lecture n'écrit rien : elle ne retarde pas la purge des remplacements dormants.
        Assert.Equal(readAt, await _game.Api.ScalarAsync<DateTime>("SELECT last_read_at FROM catalogue.deezer_substitutions"));
    }

    [Theory]
    [InlineData("123")]
    [InlineData(SpotifyLink)]
    public async Task Piege16_ListePasEnCache_NeDitRien_EtNAppelleAucunService(string link)
    {
        var alice = await NewTesterAsync("Alice");
        var code = await CreateAsync(alice, link == SpotifyLink ? ScriptedPlaylistSource.FoundFromSpotify("Soirée", found: 8, read: 11) : DeezerList(12, 2), link);
        _source.CacheEmpty = true;
        var calls = (_source.Reads, _source.CachedReads, _source.Checked.Count, _source.Refreshed.Count);

        var response = await ReadAsync(alice, code);

        // « On ne sait pas » (null) n'est pas « aucun titre indisponible » (liste vide) ; la taille est celle de la dernière lecture.
        Assert.Null(response.Tracks);
        Assert.Equal(link == SpotifyLink ? 11 : 14, response.AnnouncedTracks);
        Assert.Equal(calls, (_source.Reads, _source.CachedReads, _source.Checked.Count, _source.Refreshed.Count));
    }

    [Fact]
    public async Task ReserveeAuCreateur_UnAutreJoueurAuraitLeMeme404QuUnCodeInconnu()
    {
        var alice = await NewTesterAsync("Alice");
        var bob = await NewTesterAsync("Bob");
        var noRight = await _game.NewPlayerAsync("Carole");
        var code = await CreateAsync(alice, DeezerList(12, 2));

        Assert.Equal((HttpStatusCode.NotFound, PlaylistsErrorCodes.ChallengeNotFound), await RefusalAsync(bob.Client, code));
        Assert.Equal((HttpStatusCode.NotFound, PlaylistsErrorCodes.ChallengeNotFound), await RefusalAsync(alice.Client, "ZZZZZZZZ"));
        Assert.Equal((HttpStatusCode.Forbidden, PlaylistsErrorCodes.NotAllowed), await RefusalAsync(noRight.Client, code));
    }

    [Fact]
    public async Task UnInvite_NARienALire()
    {
        var alice = await NewTesterAsync("Alice");
        var code = await CreateAsync(alice, DeezerList(12, 2));
        var guest = await _game.NewPlayerAsync();

        Assert.Equal((HttpStatusCode.Forbidden, PlaylistsErrorCodes.NotAllowed), await RefusalAsync(guest.Client, code));
        Assert.Equal(HttpStatusCode.Unauthorized, (await _game.Api.CreateClient().GetAsync($"/api/playlists/{code}/unavailable", Ct)).StatusCode);
    }
}
