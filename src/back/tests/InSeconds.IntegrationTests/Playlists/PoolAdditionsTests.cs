using System.Net;
using System.Net.Http.Json;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.IntegrationTests.Daily;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;

namespace InSeconds.IntegrationTests.Playlists;

/// <summary>
/// Retrouver à la main chez Deezer un morceau qu'une playlist Spotify n'a pas donné : la liste des perdus rendue au créateur, la recherche, l'ajout au pool des
/// prochains tirages (jamais aux défis déjà tirés), les refus, et ce qui s'efface avec le compte.
/// </summary>
public class PoolAdditionsTests(PostgresFixture postgres) : IAsyncLifetime
{
    private const string SpotifyLink = "https://open.spotify.com/playlist/37i9dQZF1DX8a1tdzq5tbM";

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private readonly ScriptedPlaylistSource _source = new();
    private readonly CapturingLoggerProvider _logs = new();
    private GameApi _game = null!;

    public async ValueTask InitializeAsync() =>
        _game = await GameApi.CreateAsync(
            await postgres.CreateDatabaseAsync(), tracks: 0, settings: null,
            services =>
            {
                services.RemoveAll<IPlaylistSource>();
                services.AddSingleton<IPlaylistSource>(_source);
                services.AddSingleton<ILoggerProvider>(_logs);
            });

    public ValueTask DisposeAsync() => _game.DisposeAsync();

    private async Task<Gamer> NewTesterAsync(string pseudo)
    {
        var gamer = await _game.NewPlayerAsync(pseudo);
        await _game.Api.ExecuteAsync($"INSERT INTO players.account_permissions (player_id, key, granted_at) VALUES ('{gamer.Id}', 'players.tester', now())");
        return gamer;
    }

    private async Task<PlaylistChallengeResponse> CreateSpotifyChallengeAsync(Gamer gamer, int found = 40, int read = 100)
    {
        _source.Reading = ScriptedPlaylistSource.FoundFromSpotify("Dance Classics", found, read);
        var response = await gamer.Client.PostAsJsonAsync("/api/playlists", new CreatePlaylistChallenge(SpotifyLink), Ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;
    }

    private static Task<HttpResponseMessage> AddAsync(Gamer gamer, string code, long deezerId, string artist = "Perdu 41", string title = "Chanson 41") =>
        gamer.Client.PostAsJsonAsync($"/api/playlists/{code}/additions", new AddPoolTrack(deezerId, artist, title), Ct);

    private static async Task<string> CodeOfProblemAsync(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<ProblemDetails>(Ct))!.Extensions["code"]!.ToString()!;

    [Fact]
    public async Task Creation_DepuisSpotify_RendLesMorceauxPerdus_EtUnePlaylistDeezerAucun()
    {
        var alice = await NewTesterAsync("Alice");

        var spotify = await CreateSpotifyChallengeAsync(alice, found: 40, read: 100);
        _source.Reading = ScriptedPlaylistSource.Found("Deezer", 20);
        var deezer = (await (await alice.Client.PostAsJsonAsync("/api/playlists", new CreatePlaylistChallenge("123"), Ct)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;

        Assert.Equal(60, spotify.LostTracks!.Count);
        Assert.Equal(new LostTrackResponse("Perdu 41", "Chanson 41"), spotify.LostTracks[0]);
        Assert.Null(deezer.LostTracks);
    }

    [Fact]
    public async Task Ajout_RejointLePoolDuProchainTirage_EtRetireLeMorceauDesPerdus()
    {
        var alice = await NewTesterAsync("Alice");
        var created = await CreateSpotifyChallengeAsync(alice);

        var added = await AddAsync(alice, created.Code, 777);
        var redraw = (await (await alice.Client.PostAsync($"/api/playlists/{created.Code}/redraw", null, Ct)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;

        Assert.Equal(HttpStatusCode.NoContent, added.StatusCode);
        Assert.Equal(41, redraw.PlayableTracks);
        Assert.Equal(59, redraw.LostTracks!.Count);
        Assert.DoesNotContain(redraw.LostTracks, l => l.Title == "Chanson 41");
    }

    [Fact]
    public async Task Ajout_NeChangePasLesDefisDejaTires()
    {
        var alice = await NewTesterAsync("Alice");
        var created = await CreateSpotifyChallengeAsync(alice);
        using (var scope = _game.Api.Services.CreateScope())
        {
            var before = (await scope.ServiceProvider.GetRequiredService<IChallengeStore>().FindByCodeAsync(created.Code, Ct))!;
            var ids = before.Tracks.Select(t => t.DeezerTrackId).ToList();
            await AddAsync(alice, created.Code, 777);
            var after = (await scope.ServiceProvider.GetRequiredService<IChallengeStore>().FindByCodeAsync(created.Code, Ct))!;
            Assert.Equal(ids, after.Tracks.Select(t => t.DeezerTrackId));
        }
    }

    [Fact]
    public async Task Ajout_DeuxFoisLeMemeMorceau_NeFaitRien()
    {
        var alice = await NewTesterAsync("Alice");
        var created = await CreateSpotifyChallengeAsync(alice);

        await AddAsync(alice, created.Code, 777);
        var again = await AddAsync(alice, created.Code, 777);

        Assert.Equal(HttpStatusCode.NoContent, again.StatusCode);
        Assert.Equal(1, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_pool_additions"));
    }

    [Fact]
    public async Task Ajout_DeuxFoisLeMemeMorceauEnMemeTemps_NeFaitQuUneLigneEtAucuneErreur()
    {
        var alice = await NewTesterAsync("Alice");
        var created = await CreateSpotifyChallengeAsync(alice);

        var responses = await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => AddAsync(alice, created.Code, 777)));

        Assert.All(responses, r => Assert.Equal(HttpStatusCode.NoContent, r.StatusCode));
        Assert.Equal(1, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_pool_additions"));
    }

    [Fact]
    public async Task Ajout_UnMorceauSansExtrait_EstRefuse_UneAbsenceDeReponseAussi()
    {
        var alice = await NewTesterAsync("Alice");
        var created = await CreateSpotifyChallengeAsync(alice);
        _source.TrackLookups[1] = new PlaylistTrackLookup.NotPlayable();
        _source.TrackLookups[2] = new PlaylistTrackLookup.Unavailable();

        var noPreview = await AddAsync(alice, created.Code, 1);
        var down = await AddAsync(alice, created.Code, 2);

        Assert.Equal((HttpStatusCode.Conflict, PlaylistsErrorCodes.TrackNotPlayable), (noPreview.StatusCode, await CodeOfProblemAsync(noPreview)));
        Assert.Equal((HttpStatusCode.ServiceUnavailable, PlaylistsErrorCodes.DeezerUnavailable), (down.StatusCode, await CodeOfProblemAsync(down)));
        Assert.Equal(0, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_pool_additions"));
    }

    [Fact]
    public async Task Ajout_PlafondDeMorceauxAjoutes_EstRefuse()
    {
        var alice = await NewTesterAsync("Alice");
        var created = await CreateSpotifyChallengeAsync(alice);
        for (var i = 1; i <= PoolAddition.MaxPerPlaylist; i++)
            await _game.Api.ExecuteAsync(
                $"INSERT INTO playlists.playlist_pool_additions (creator_id, playlist_id, deezer_track_id, source_key, artist, title, display_title, added_at) " +
                $"VALUES ('{alice.Id}', -123456789, {5000 + i}, 'k{i}', 'a', 't', 't', now())");

        var response = await AddAsync(alice, created.Code, 777);

        Assert.Equal((HttpStatusCode.Conflict, PlaylistsErrorCodes.AdditionsLimitReached), (response.StatusCode, await CodeOfProblemAsync(response)));
    }

    [Fact]
    public async Task Ajout_ReserveAuCreateur_AuTesteur_EtAUnDefiSpotify()
    {
        var alice = await NewTesterAsync("Alice");
        var bob = await NewTesterAsync("Bob");
        var guest = await _game.NewPlayerAsync("Invité");
        var created = await CreateSpotifyChallengeAsync(alice);
        _source.Reading = ScriptedPlaylistSource.Found("Deezer", 20);
        var deezer = (await (await alice.Client.PostAsJsonAsync("/api/playlists", new CreatePlaylistChallenge("123"), Ct)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;

        var other = await AddAsync(bob, created.Code, 777);
        var notTester = await AddAsync(guest, created.Code, 777);
        var notSpotify = await AddAsync(alice, deezer.Code, 777);
        var unknown = await AddAsync(alice, "ZZZZZZZZ", 777);

        Assert.Equal((HttpStatusCode.NotFound, PlaylistsErrorCodes.ChallengeNotFound), (other.StatusCode, await CodeOfProblemAsync(other)));
        Assert.Equal((HttpStatusCode.Forbidden, PlaylistsErrorCodes.NotAllowed), (notTester.StatusCode, await CodeOfProblemAsync(notTester)));
        Assert.Equal((HttpStatusCode.Conflict, PlaylistsErrorCodes.NotASpotifyPlaylist), (notSpotify.StatusCode, await CodeOfProblemAsync(notSpotify)));
        Assert.Equal(HttpStatusCode.NotFound, unknown.StatusCode);
    }

    [Fact]
    public async Task Recherche_RendLesMorceauxJouablesAvecLeurExtrait_SansPochette()
    {
        var alice = await NewTesterAsync("Alice");
        var created = await CreateSpotifyChallengeAsync(alice);
        _source.Search = new PlaylistSearch.Found([new PlaylistSearchHit(9, "Daft Punk", "Contact", "https://cdn.example/p9.mp3")]);

        var response = await alice.Client.GetAsync($"/api/playlists/{created.Code}/search?q=Daft%20Punk%20Contact", Ct);
        var body = await response.Content.ReadAsStringAsync(Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Contains("\"previewUrl\":\"https://cdn.example/p9.mp3\"", body, StringComparison.Ordinal);
        Assert.DoesNotContain("cover", body, StringComparison.OrdinalIgnoreCase);
        Assert.Equal("Daft Punk Contact", _source.LastQuery);
    }

    [Fact]
    public async Task Recherche_UneRequeteTropCourte_RendUneListeVide_SansInterrogerDeezer()
    {
        var alice = await NewTesterAsync("Alice");
        var created = await CreateSpotifyChallengeAsync(alice);

        var response = await alice.Client.GetFromJsonAsync<PlaylistSearchResponse>($"/api/playlists/{created.Code}/search?q=a", Ct);

        Assert.Empty(response!.Hits);
        Assert.Null(_source.LastQuery);
    }

    [Fact]
    public async Task Recherche_DeezerSansReponse_Rend503_EtLesRefusDeLAjoutValent()
    {
        var alice = await NewTesterAsync("Alice");
        var bob = await NewTesterAsync("Bob");
        var created = await CreateSpotifyChallengeAsync(alice);
        _source.Search = new PlaylistSearch.Unavailable();

        var down = await alice.Client.GetAsync($"/api/playlists/{created.Code}/search?q=Contact", Ct);
        var other = await bob.Client.GetAsync($"/api/playlists/{created.Code}/search?q=Contact", Ct);

        Assert.Equal(HttpStatusCode.ServiceUnavailable, down.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, other.StatusCode);
    }

    [Fact]
    public async Task Piege36_LeTexteCherche_NEstJamaisDansLesJournaux()
    {
        var alice = await NewTesterAsync("Alice");
        var created = await CreateSpotifyChallengeAsync(alice);

        await alice.Client.GetAsync($"/api/playlists/{created.Code}/search?q=motsecretdelarecherche", Ct);
        await AddAsync(alice, created.Code, 777, "Perdu 41", "Chanson 41");

        Assert.DoesNotContain(_logs.Messages, m => m.Contains("motsecretdelarecherche", StringComparison.OrdinalIgnoreCase));
        Assert.DoesNotContain(_logs.Messages, m => m.Contains("Chanson 41", StringComparison.Ordinal));
        Assert.DoesNotContain(_logs.Messages, m => m.Contains(created.Code, StringComparison.Ordinal));
    }

    [Fact]
    public async Task Purge_UneFoisLesDefisSupprimes_LesAjoutsPartentAvecEux()
    {
        var alice = await NewTesterAsync("Alice");
        var created = await CreateSpotifyChallengeAsync(alice);
        await AddAsync(alice, created.Code, 777);

        await _game.Api.ExecuteAsync("DELETE FROM playlists.playlist_challenges");
        using var scope = _game.Api.Services.CreateScope();
        var removed = await scope.ServiceProvider.GetRequiredService<IPoolAdditionStore>().DeleteOrphansAsync(Ct);

        Assert.Equal(1, removed);
    }
}
