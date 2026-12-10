using System.Net;
using System.Net.Http.Json;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.IntegrationTests.Daily;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace InSeconds.IntegrationTests.Playlists;

/// <summary>La playlist faite à la main : recherche, création (5 à 50 morceaux choisis chez Deezer), pool pour « Tirer 5 autres », refus.</summary>
public class HandMadePlaylistTests(PostgresFixture postgres) : IAsyncLifetime
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private readonly ScriptedPlaylistSource _source = new();
    private GameApi _game = null!;

    public async ValueTask InitializeAsync() => _game = await NewGameAsync(null);

    private async Task<GameApi> NewGameAsync(IReadOnlyDictionary<string, string>? settings) =>
        await GameApi.CreateAsync(
            await postgres.CreateDatabaseAsync(), tracks: 0, settings,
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

    private static Task<HttpResponseMessage> CreateAsync(Gamer gamer, int count, string? title = null) =>
        gamer.Client.PostAsJsonAsync("/api/playlists/custom", new CreateHandMadePlaylist(title, [.. Enumerable.Range(1, count).Select(i => (long)i)]), Ct);

    private static async Task<string> CodeOfProblemAsync(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<ProblemDetails>(Ct))!.Extensions["code"]!.ToString()!;

    [Fact]
    public async Task Creation_TireCinqMorceauxEtGardeToutLePool()
    {
        var alice = await NewTesterAsync("Alice");

        var response = await CreateAsync(alice, 8, "Mes tubes");
        var created = (await response.Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("Mes tubes", created.PlaylistTitle);
        Assert.Equal(8, created.PlayableTracks);
        Assert.False(created.SmallPlaylist);
        Assert.Null(created.LostTracks);
        Assert.Equal(8, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_pool_additions"));
        Assert.Equal(5, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_challenge_tracks"));
        Assert.True(await _game.Api.ScalarAsync<bool>("SELECT hand_made FROM playlists.playlist_challenges"));
        Assert.True(await _game.Api.ScalarAsync<long>("SELECT playlist_id FROM playlists.playlist_challenges") < 0);
    }

    [Fact]
    public async Task Creation_SansNom_PrendLeNomParDefaut()
    {
        var alice = await NewTesterAsync("Alice");

        var created = (await (await CreateAsync(alice, 5)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;

        Assert.Equal(Challenge.HandMadeTitle, created.PlaylistTitle);
    }

    [Fact]
    public async Task NouveauTirage_PuiseDansLePoolDesMorceauxChoisis_SansLireDeezer()
    {
        var alice = await NewTesterAsync("Alice");
        var created = (await (await CreateAsync(alice, 12, "Mes tubes")).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;

        var response = await alice.Client.PostAsync($"/api/playlists/{created.Code}/redraw", null, Ct);
        var redraw = (await response.Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.NotEqual(created.Code, redraw.Code);
        Assert.Equal("Mes tubes", redraw.PlaylistTitle);
        Assert.Equal(12, redraw.PlayableTracks);
        Assert.Equal(0, _source.Reads);
        Assert.Equal(2, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_challenges WHERE hand_made"));
        Assert.Equal(1, await _game.Api.ScalarAsync<long>("SELECT count(DISTINCT playlist_id) FROM playlists.playlist_challenges"));
    }

    [Fact]
    public async Task Creation_SousCinqMorceaux_Refuse()
    {
        var alice = await NewTesterAsync("Alice");

        var response = await CreateAsync(alice, 4);

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal("playlists.not_enough_tracks", await CodeOfProblemAsync(response));
    }

    [Fact]
    public async Task Creation_AuDessusDeCinquante_OuAvecDoublon_Refuse()
    {
        var alice = await NewTesterAsync("Alice");

        var tooMany = await CreateAsync(alice, 51);
        var duplicate = await alice.Client.PostAsJsonAsync("/api/playlists/custom", new CreateHandMadePlaylist(null, [1, 2, 3, 4, 4]), Ct);

        Assert.Equal(HttpStatusCode.BadRequest, tooMany.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, duplicate.StatusCode);
    }

    [Fact]
    public async Task Creation_MorceauNonJouable_Refuse_EtDeezerMuet_503()
    {
        var alice = await NewTesterAsync("Alice");
        _source.TrackLookups[3] = new PlaylistTrackLookup.NotPlayable();
        var notPlayable = await CreateAsync(alice, 6);
        _source.TrackLookups[3] = new PlaylistTrackLookup.Unavailable();
        var unavailable = await CreateAsync(alice, 6);

        Assert.Equal(HttpStatusCode.Conflict, notPlayable.StatusCode);
        Assert.Equal("playlists.track_not_playable", await CodeOfProblemAsync(notPlayable));
        Assert.Equal(HttpStatusCode.ServiceUnavailable, unavailable.StatusCode);
        Assert.Equal("playlists.deezer_unavailable", await CodeOfProblemAsync(unavailable));
        Assert.Equal(0, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_challenges"));
    }

    [Fact]
    public async Task Creation_SansLeDroitTesteur_403_EtLaRechercheAussi()
    {
        var bob = await _game.NewPlayerAsync("Bob");

        var create = await CreateAsync(bob, 5);
        var search = await bob.Client.GetAsync("/api/playlists/tracks/search?q=daft", Ct);

        Assert.Equal(HttpStatusCode.Forbidden, create.StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, search.StatusCode);
        Assert.Equal("playlists.not_allowed", await CodeOfProblemAsync(create));
    }

    [Fact]
    public async Task Recherche_RendLesMorceauxJouables_UneRequeteCourteRendRien_DeezerMuet503()
    {
        var alice = await NewTesterAsync("Alice");
        _source.Search = new PlaylistSearch.Found([new PlaylistSearchHit(9, "Daft Punk", "Contact", "https://cdn.example/p9.mp3")]);

        var found = await alice.Client.GetFromJsonAsync<PlaylistSearchResponse>("/api/playlists/tracks/search?q=daft", Ct);
        _source.LastQuery = null;
        var tooShort = await alice.Client.GetFromJsonAsync<PlaylistSearchResponse>("/api/playlists/tracks/search?q=d", Ct);
        var queryAfterShort = _source.LastQuery;
        _source.Search = new PlaylistSearch.Unavailable();
        var down = await alice.Client.GetAsync("/api/playlists/tracks/search?q=daft", Ct);

        Assert.Equal(9, found!.Hits.Single().DeezerTrackId);
        Assert.Empty(tooShort!.Hits);
        Assert.Null(queryAfterShort);
        Assert.Equal(HttpStatusCode.ServiceUnavailable, down.StatusCode);
    }

    [Fact]
    public async Task LesRoutesSpotify_RefusentUneplaylistFaiteALaMain()
    {
        var alice = await NewTesterAsync("Alice");
        var created = (await (await CreateAsync(alice, 6)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;

        var add = await alice.Client.PostAsJsonAsync($"/api/playlists/{created.Code}/additions", new AddPoolTrack(777, "A", "B"), Ct);

        Assert.Equal(HttpStatusCode.Conflict, add.StatusCode);
        Assert.Equal("playlists.not_a_spotify_playlist", await CodeOfProblemAsync(add));
    }

    [Fact]
    public async Task NouveauTirage_ParUnAutreJoueur_404()
    {
        var alice = await NewTesterAsync("Alice");
        var bob = await NewTesterAsync("Bob");
        var created = (await (await CreateAsync(alice, 6)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;

        var response = await bob.Client.PostAsync($"/api/playlists/{created.Code}/redraw", null, Ct);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal("playlists.challenge_not_found", await CodeOfProblemAsync(response));
    }

    [Fact]
    public async Task Creation_NomReserve_EstRemplace_EtNomTropLong_400()
    {
        var alice = await NewTesterAsync("Alice");

        var reserved = (await (await CreateAsync(alice, 5, "InSeconds")).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;
        var tooLong = await CreateAsync(alice, 5, new string('a', Challenge.PlaylistTitleLength + 1));

        Assert.Equal(Challenge.GenericTitle, reserved.PlaylistTitle);
        Assert.Equal(HttpStatusCode.BadRequest, tooLong.StatusCode);
    }

    [Fact]
    public async Task Creation_AuDessusDeLaLimiteDeDefis_409_AvantTouteLectureDeDeezer()
    {
        await _game.DisposeAsync();
        _game = await NewGameAsync(new Dictionary<string, string> { ["Playlists:MaxChallengesPerPlayer"] = "1" });
        var alice = await NewTesterAsync("Alice");
        Assert.Equal(HttpStatusCode.OK, (await CreateAsync(alice, 5)).StatusCode);
        _source.TrackLookups[1] = new PlaylistTrackLookup.Unavailable();

        var response = await CreateAsync(alice, 5);

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal("playlists.limit_reached", await CodeOfProblemAsync(response));
    }
}
