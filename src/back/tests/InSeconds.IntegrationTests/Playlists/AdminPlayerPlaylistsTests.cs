using System.Net;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.IntegrationTests.Daily;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace InSeconds.IntegrationTests.Playlists;

/// <summary>Les playlists d'un joueur sur sa page dans l'admin : ses défis, ses parties, celles chez d'autres.</summary>
public class AdminPlayerPlaylistsTests(PostgresFixture postgres) : IAsyncLifetime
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

    private async Task<string> CreateAsync(Gamer gamer, string title)
    {
        _source.Reading = ScriptedPlaylistSource.Found(title, 12);
        return (await (await gamer.Client.PostAsJsonAsync("/api/playlists", new CreatePlaylistChallenge("123"), Ct)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!.Code;
    }

    private async Task PlayAsync(Gamer gamer, string code) => (await gamer.Client.PostAsync($"/api/playlists/{code}/sessions", null, Ct)).EnsureSuccessStatusCode();

    private Task SetSessionAsync(Gamer player, string code, int status, int score, int daysAgo) =>
        _game.Api.ExecuteAsync(
            $"""
             UPDATE playlists.play_sessions SET status = {status}, total_score = {score}, started_at = (date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC') - interval '{daysAgo} days'
             WHERE player_id = '{player.Id}' AND challenge_id = (SELECT id FROM playlists.playlist_challenges WHERE code = '{code}')
             """);

    private Task<AdminPlayerPlaylistsResponse?> ReadAsync(Gamer player) =>
        _game.App.Admin().GetFromJsonAsync<AdminPlayerPlaylistsResponse>($"/api/admin/playlists/players/{player.Id}", Ct);

    [Fact]
    public async Task SansRien_ToutEstVide()
    {
        var playlists = (await ReadAsync(await _game.NewPlayerAsync("Tom")))!;

        Assert.Equal((0, 0, 0), (playlists.Created, playlists.Sessions, playlists.AtOthers));
        Assert.Empty(playlists.Playlists);
        Assert.Empty(playlists.Games);
    }

    [Fact]
    public async Task SesDefis_SesParties_EtCellesChezUnAutre()
    {
        var alice = await NewTesterAsync("Alice");
        var bob = await NewTesterAsync("Bob");
        var first = await CreateAsync(alice, "Road trip");
        _game.Time.Advance(TimeSpan.FromMinutes(5));
        var second = await CreateAsync(alice, "Road trip");
        var other = await CreateAsync(bob, "Disney");
        await PlayAsync(alice, first);
        await PlayAsync(alice, second);
        await PlayAsync(bob, second);
        await PlayAsync(alice, other);
        await SetSessionAsync(alice, first, status: 1, score: 640, daysAgo: 29);
        await SetSessionAsync(alice, second, status: 2, score: 100, daysAgo: 30);
        await SetSessionAsync(alice, other, status: 1, score: 580, daysAgo: 1);

        var playlists = (await ReadAsync(alice))!;

        Assert.Equal((2, 3, 1), (playlists.Created, playlists.Sessions, playlists.AtOthers));
        var id = await _game.Api.ScalarAsync<int>($"SELECT id FROM playlists.playlist_challenges WHERE code = '{second}'");
        Assert.Equal([new AdminPlayerPlaylist(id, "Road trip", 2, 3)], playlists.Playlists);
        Assert.Equal(
            [("Disney", "Bob", "Completed", 580), ("Road trip", null, "Completed", 640)],
            playlists.Games.Select(g => (g.Title, g.CreatorPseudo, g.Status, g.Score)));
        Assert.DoesNotContain(second, await _game.App.Admin().GetStringAsync($"/api/admin/playlists/players/{alice.Id}", Ct));

        await SetSessionAsync(alice, second, status: 2, score: 100, daysAgo: 0);
        var latest = (await ReadAsync(alice))!.Games[0];
        Assert.Equal(("Road trip", "Abandoned", null), (latest.Title, latest.Status, latest.Score));
    }

    [Fact]
    public async Task InviteOuInconnu_404_EtUnJoueurNYAccedePas()
    {
        var guest = await _game.NewPlayerAsync();
        Assert.Equal(HttpStatusCode.NotFound, (await _game.App.Admin().GetAsync($"/api/admin/playlists/players/{guest.Id}", Ct)).StatusCode);
        var tom = await _game.NewPlayerAsync("Tom");

        Assert.Equal(HttpStatusCode.NotFound, (await _game.App.Admin().GetAsync($"/api/admin/playlists/players/{Guid.NewGuid()}", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await tom.Client.GetAsync($"/api/admin/playlists/players/{tom.Id}", Ct)).StatusCode);
    }
}
