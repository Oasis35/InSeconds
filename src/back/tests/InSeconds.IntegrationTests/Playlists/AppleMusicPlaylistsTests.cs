using System.Net;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.Api.Testing.AppleMusic;
using InSeconds.IntegrationTests.Daily;
using Microsoft.AspNetCore.Mvc;

namespace InSeconds.IntegrationTests.Playlists;

/// <summary>
/// Une playlist Apple Music de bout en bout : l'interrupteur (fermé par défaut), la préparation en file, le nouveau tirage et la liste qui n'est plus gardée. Apple Music et Deezer
/// sont ceux de l'hôte de test, le reste est l'application.
/// </summary>
public class AppleMusicPlaylistsTests(PostgresFixture postgres) : IAsyncLifetime
{
    private const string Link = $"https://music.apple.com/us/playlist/route-de-nuit/{FakeAppleMusicPlaylists.KnownPlaylistId}?l=en";

    private const string LibraryLink = "https://music.apple.com/fr/library/playlist/p.AWXodVXt5BXl0B";

    private GameApi _game = null!;

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    public async ValueTask InitializeAsync() =>
        _game = await GameApi.CreateAsync(
            await postgres.CreateDatabaseAsync(), tracks: 0,
            // L'horloge est simulée : pas de pause entre deux lots de recherches.
            new Dictionary<string, string> { ["Catalogue:Refresh:BatchDelay"] = "00:00:00" }, services => services.AddFakeAppleMusic());

    public ValueTask DisposeAsync() => _game.DisposeAsync();

    private Task OpenAsync() => _game.SetSettingAsync("Catalogue:AppleMusic:Enabled", "true");

    private async Task<Gamer> NewTesterAsync(string pseudo)
    {
        var gamer = await _game.NewPlayerAsync(pseudo);
        await _game.Api.ExecuteAsync($"INSERT INTO players.account_permissions (player_id, key, granted_at) VALUES ('{gamer.Id}', 'players.tester', now())");
        return gamer;
    }

    private static Task<HttpResponseMessage> StartAsync(Gamer gamer, string? playlist = Link, string? code = null) =>
        gamer.Client.PostAsJsonAsync("/api/playlists/imports", new StartPlaylistImport(playlist, code), Ct);

    private static Task<HttpResponseMessage> CreateAsync(Gamer gamer, string playlist) =>
        gamer.Client.PostAsJsonAsync("/api/playlists", new CreatePlaylistChallenge(playlist), Ct);

    private static async Task<MyPlaylistsResponse> MineAsync(Gamer gamer) => (await gamer.Client.GetFromJsonAsync<MyPlaylistsResponse>("/api/playlists/mine", Ct))!;

    /// <summary>La playlist, une fois sa préparation finie.</summary>
    private static async Task<MyPlaylistResponse> PreparedAsync(Gamer gamer)
    {
        for (var attempt = 0; ; attempt++)
        {
            var mine = await MineAsync(gamer);
            if (mine is { Imports.Count: 0, Playlists: [var playlist] })
                return playlist;
            Assert.True(attempt < 200, $"La préparation n'a pas abouti ({mine.Imports?.FirstOrDefault()?.ErrorCode}).");
            await Task.Delay(100, Ct);
        }
    }

    private static async Task AssertRefusedAsync(HttpResponseMessage response, HttpStatusCode status, string code)
    {
        Assert.Equal(status, response.StatusCode);
        Assert.Equal(code, (await response.Content.ReadFromJsonAsync<ProblemDetails>(Ct))!.Extensions["code"]?.ToString());
    }

    private Task<long> ChallengesAsync() => _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_challenges");

    [Fact]
    public async Task Ferme_AucunePlaylistNeSAjoute_EtLEcranLeSait()
    {
        var alice = await NewTesterAsync("Alice");

        await AssertRefusedAsync(await StartAsync(alice), HttpStatusCode.Conflict, PlaylistsErrorCodes.AppleMusicClosed);
        await AssertRefusedAsync(await StartAsync(alice, LibraryLink), HttpStatusCode.Conflict, PlaylistsErrorCodes.AppleMusicClosed);
        await AssertRefusedAsync(await CreateAsync(alice, Link), HttpStatusCode.Conflict, PlaylistsErrorCodes.AppleMusicClosed);

        Assert.False((await MineAsync(alice)).AppleMusicOpen);
        await OpenAsync();
        Assert.True((await MineAsync(alice)).AppleMusicOpen);
    }

    [Fact]
    public async Task Ouvert_LaPlaylistSePrepareEnFile_PuisSeRetire_MemeRefermee()
    {
        await OpenAsync();
        var alice = await NewTesterAsync("Alice");

        await AssertRefusedAsync(await CreateAsync(alice, Link), HttpStatusCode.Conflict, PlaylistsErrorCodes.PreparationNeeded);
        Assert.Equal(HttpStatusCode.OK, (await StartAsync(alice)).StatusCode);

        var playlist = await PreparedAsync(alice);
        Assert.Equal(("Route de nuit", PlaylistKind.AppleMusic, FakeAppleMusicPlaylists.CoverUrl), (playlist.Title, playlist.Kind, playlist.CoverUrl));
        Assert.Equal(FakeAppleMusicPlaylists.FoundTracks, playlist.PlayableTracks);
        // Le lien gardé est le canonique, jamais celui qui a été collé (piège 36).
        Assert.Equal($"https://music.apple.com/fr/playlist/{FakeAppleMusicPlaylists.KnownPlaylistId}", await _game.Api.ScalarAsync<string>("SELECT origin_reference FROM playlists.playlist_challenges"));

        await _game.SetSettingAsync("Catalogue:AppleMusic:Enabled", "false");
        Assert.Equal(HttpStatusCode.OK, (await alice.Client.PostAsync($"/api/playlists/{playlist.Code}/redraw", null, Ct)).StatusCode);
        Assert.Equal(2, await ChallengesAsync());
    }

    [Fact]
    public async Task Refermee_LAdminNePeutPlusLActualiser_EtLeLit()
    {
        await OpenAsync();
        var alice = await NewTesterAsync("Alice");
        await StartAsync(alice);
        await PreparedAsync(alice);
        _game.Time.Advance(TimeSpan.FromMinutes(10));
        var id = Assert.Single((await _game.App.Admin().GetFromJsonAsync<AdminPlaylistsResponse>("/api/admin/playlists", Ct))!.Playlists).Id;

        await _game.SetSettingAsync("Catalogue:AppleMusic:Enabled", "false");
        await AssertRefusedAsync(await _game.App.Admin().PostAsync($"/api/admin/playlists/{id}/refresh", null, Ct), HttpStatusCode.Conflict, PlaylistsErrorCodes.AppleMusicClosed);

        await OpenAsync();
        Assert.Equal(HttpStatusCode.NoContent, (await _game.App.Admin().PostAsync($"/api/admin/playlists/{id}/refresh", null, Ct)).StatusCode);
    }

    [Fact]
    public async Task ListePlusGardee_LeTirageDemandeUnePreparation_QueLeCodeDuDefiRelance()
    {
        await OpenAsync();
        var alice = await NewTesterAsync("Alice");
        await StartAsync(alice);
        var playlist = await PreparedAsync(alice);
        await _game.Api.ExecuteAsync("DELETE FROM infra.deezer_cache");
        _game.Time.Advance(TimeSpan.FromMinutes(1));

        await AssertRefusedAsync(await alice.Client.PostAsync($"/api/playlists/{playlist.Code}/redraw", null, Ct), HttpStatusCode.Conflict, PlaylistsErrorCodes.PreparationNeeded);
        Assert.Equal(1, await ChallengesAsync());

        Assert.Equal(HttpStatusCode.OK, (await StartAsync(alice, playlist: null, playlist.Code)).StatusCode);
        var again = await PreparedAsync(alice);
        Assert.Equal(2, await ChallengesAsync());
        Assert.NotEqual(playlist.Code, again.Code);
        // Le nouveau défi est de la même playlist, et prend d'abord les morceaux jamais tirés.
        Assert.Equal(2 * PlaylistsOptions.DefaultTracksPerChallenge, again.SeenTracks);
    }

    [Fact]
    public async Task LeCodeDUnAutre_OuInconnu_NeDitRien()
    {
        await OpenAsync();
        var alice = await NewTesterAsync("Alice");
        var bob = await NewTesterAsync("Bob");
        await StartAsync(alice);
        var playlist = await PreparedAsync(alice);

        await AssertRefusedAsync(await StartAsync(bob, playlist: null, playlist.Code), HttpStatusCode.NotFound, PlaylistsErrorCodes.ChallengeNotFound);
        await AssertRefusedAsync(await StartAsync(bob, playlist: null, "ABCDEFGH"), HttpStatusCode.NotFound, PlaylistsErrorCodes.ChallengeNotFound);
        Assert.Equal(HttpStatusCode.BadRequest, (await StartAsync(bob, Link, playlist.Code)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await StartAsync(bob, playlist: null)).StatusCode);
    }

    [Theory]
    [InlineData(LibraryLink, HttpStatusCode.BadRequest, PlaylistsErrorCodes.AppleMusicLibraryLink)]
    [InlineData("https://music.apple.com/fr/album/x/697194953", HttpStatusCode.BadRequest, PlaylistsErrorCodes.InvalidPlaylist)]
    [InlineData("https://music.apple.com/fr/playlist/x/pl.u-introuvable", HttpStatusCode.NotFound, PlaylistsErrorCodes.PlaylistNotFound)]
    [InlineData($"https://music.apple.com/fr/playlist/x/{FakeAppleMusicPlaylists.UnavailableId}", HttpStatusCode.ServiceUnavailable, PlaylistsErrorCodes.AppleMusicUnavailable)]
    public async Task UnLienQuiNeDonneRien_DitPourquoi(string link, HttpStatusCode status, string code)
    {
        await OpenAsync();

        await AssertRefusedAsync(await StartAsync(await NewTesterAsync("Alice"), link), status, code);
    }
}
