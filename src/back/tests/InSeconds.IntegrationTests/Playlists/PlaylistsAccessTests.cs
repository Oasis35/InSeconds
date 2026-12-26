using System.Net;
using System.Net.Http.Json;
using InSeconds.Api.Modules.Players.Application;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.IntegrationTests.Daily;

namespace InSeconds.IntegrationTests.Playlists;

/// <summary>L'interrupteur <c>Playlists:OpenToAll</c> : qui accède aux playlists, fermé puis ouvert, sans redémarrer.</summary>
public class PlaylistsAccessTests(PostgresFixture postgres) : IAsyncLifetime
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;
    private GameApi _game = null!;

    public async ValueTask InitializeAsync() =>
        _game = await GameApi.CreateAsync(await postgres.CreateDatabaseAsync(), tracks: 0, settings: null);

    public async ValueTask DisposeAsync() => await _game.DisposeAsync();

    [Fact]
    public async Task Ferme_SeulLeTesteurAcces_Ouvert_ToutCompte_JamaisUnInvite()
    {
        var account = await _game.NewPlayerAsync("Alice");
        var tester = await _game.NewPlayerAsync("Testeur");
        await _game.Api.ExecuteAsync($"INSERT INTO players.account_permissions (player_id, key, granted_at) VALUES ('{tester.Id}', 'players.tester', now())");
        var guest = await _game.NewPlayerAsync();

        Assert.Equal(HttpStatusCode.Forbidden, await MineAsync(account));
        Assert.Equal(HttpStatusCode.OK, await MineAsync(tester));
        Assert.DoesNotContain(PlaylistsAccess.Key, await PermissionsAsync(account));
        Assert.Contains(PlaylistsAccess.Key, await PermissionsAsync(tester));

        await _game.SetSettingAsync("Playlists:OpenToAll", "true");

        Assert.Equal(HttpStatusCode.OK, await MineAsync(account));
        Assert.Contains(PlaylistsAccess.Key, await PermissionsAsync(account));
        Assert.Equal(HttpStatusCode.Forbidden, await MineAsync(guest));
        Assert.Empty(await PermissionsAsync(guest));
        Assert.Equal(HttpStatusCode.Forbidden, (await guest.Client.PostAsJsonAsync("/api/playlists", new CreatePlaylistChallenge("https://www.deezer.com/playlist/1"), Ct)).StatusCode);

        await _game.SetSettingAsync("Playlists:OpenToAll", "false");

        Assert.Equal(HttpStatusCode.Forbidden, await MineAsync(account));
    }

    private static async Task<HttpStatusCode> MineAsync(Gamer gamer) => (await gamer.Client.GetAsync("/api/playlists/mine", Ct)).StatusCode;

    private static async Task<IReadOnlyList<string>> PermissionsAsync(Gamer gamer) =>
        (await gamer.Client.GetFromJsonAsync<PlayerMeResponse>("/api/players/me", Ct))!.Permissions;
}
