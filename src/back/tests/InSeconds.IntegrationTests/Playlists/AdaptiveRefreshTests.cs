using System.Net.Http.Json;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.IntegrationTests.Daily;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace InSeconds.IntegrationTests.Playlists;

/// <summary>La fraîcheur adaptative et les budgets : une playlist inchangée est vérifiée de moins en moins souvent, une source fermée ou en panne ne bloque pas les autres.</summary>
public class AdaptiveRefreshTests(PostgresFixture postgres) : IAsyncLifetime
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private readonly ScriptedPlaylistSource _source = new();
    private GameApi _game = null!;

    public ValueTask InitializeAsync() => ValueTask.CompletedTask;

    private async Task StartAsync(Dictionary<string, string>? settings = null)
    {
        _game = await GameApi.CreateAsync(
            await postgres.CreateDatabaseAsync(), tracks: 0, settings,
            services =>
            {
                services.RemoveAll<IPlaylistSource>();
                services.AddSingleton<IPlaylistSource>(_source);
            });
        _game.Time.SetUtcNow(DateTimeOffset.UtcNow);
    }

    public async ValueTask DisposeAsync()
    {
        if (_game is not null)
            await _game.DisposeAsync();
    }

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

    private Task WaitForChecksAsync(int count) => WaitForAsync(() =>
        _source.Checked.Count == count
        && _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_sources WHERE refresh_claimed_at IS NOT NULL").GetAwaiter().GetResult() == 0);

    private Task<long> GapSecondsAsync() => _game.Api.ScalarAsync<long>("SELECT EXTRACT(EPOCH FROM next_check_at - checked_at)::bigint FROM playlists.playlist_sources");

    private Task<long> StreakAsync() => _game.Api.ScalarAsync<long>("SELECT unchanged_streak::bigint FROM playlists.playlist_sources");

    private const string Deezer = "https://www.deezer.com/fr/playlist/9876543210";

    [Fact]
    public async Task UnePlaylistInchangee_EstVerifieeDeMoinsEnMoins_UnChangementLaRemetAQuaranteCinqSecondes()
    {
        await StartAsync();
        var alice = await NewTesterAsync("Alice");
        _source.Reading = ScriptedPlaylistSource.Found("Soirée 90s", 20);
        _source.Check = new PlaylistCheck.Found(20);
        await CreateAsync(alice, Deezer);

        // Première vérification, inchangée : la suivante dans 2 minutes.
        _game.Time.Advance(TimeSpan.FromMinutes(1));
        await MineAsync(alice);
        await WaitForChecksAsync(1);
        Assert.Equal((1L, 120L), (await StreakAsync(), await GapSecondsAsync()));

        // Une minute plus tard, rien n'est dû : pas de nouvelle vérification.
        _game.Time.Advance(TimeSpan.FromMinutes(1));
        Assert.Equal(0, (await MineAsync(alice)).Refreshing);

        // Deux minutes après la première : inchangée encore, la suivante dans 10 minutes, puis une heure.
        _game.Time.Advance(TimeSpan.FromMinutes(2));
        await MineAsync(alice);
        await WaitForChecksAsync(2);
        Assert.Equal((2L, 600L), (await StreakAsync(), await GapSecondsAsync()));
        _game.Time.Advance(TimeSpan.FromMinutes(11));
        await MineAsync(alice);
        await WaitForChecksAsync(3);
        Assert.Equal((3L, 3600L), (await StreakAsync(), await GapSecondsAsync()));

        // Un changement la remet à la cadence de départ.
        _source.Check = new PlaylistCheck.Found(25);
        _game.Time.Advance(TimeSpan.FromMinutes(61));
        await MineAsync(alice);
        await WaitForChecksAsync(4);
        Assert.Equal((0L, 45L), (await StreakAsync(), await GapSecondsAsync()));
    }

    [Fact]
    public async Task UneLongueAbsence_RemetLaCadenceDeDepart()
    {
        await StartAsync();
        var alice = await NewTesterAsync("Alice");
        _source.Reading = ScriptedPlaylistSource.Found("Soirée 90s", 20);
        _source.Check = new PlaylistCheck.Found(20);
        await CreateAsync(alice, Deezer);
        await _game.Api.ExecuteAsync("UPDATE playlists.playlist_sources SET unchanged_streak = 3");

        _game.Time.Advance(TimeSpan.FromHours(30));
        await MineAsync(alice);
        await WaitForChecksAsync(1);

        Assert.Equal((0L, 45L), (await StreakAsync(), await GapSecondsAsync()));
    }

    [Fact]
    public async Task UneSourceEnPanne_NeChangeRien_ReprendApresUnDelai_SansBloquerLesAutres_Piege16()
    {
        await StartAsync();
        var alice = await NewTesterAsync("Alice");
        _source.Reading = ScriptedPlaylistSource.Found("Soirée 90s", 20);
        _source.Check = new PlaylistCheck.Found(20);
        await CreateAsync(alice, Deezer);
        _source.Check = new PlaylistCheck.Unavailable();
        _game.Time.Advance(TimeSpan.FromMinutes(1));

        await MineAsync(alice);
        await WaitForChecksAsync(1);

        Assert.Equal(0L, await StreakAsync());
        // La panne reporte la reprise de quelques minutes : une réouverture immédiate ne remet rien en file (la source n'est pas martelée).
        Assert.Equal(0, (await MineAsync(alice)).Refreshing);
        _game.Time.Advance(TimeSpan.FromMinutes(6));
        _source.Check = new PlaylistCheck.Found(20);
        await MineAsync(alice);
        await WaitForChecksAsync(2);
        Assert.Equal(1L, await StreakAsync());
    }

    [Fact]
    public async Task UnInterrupteurSpotifyFerme_NeLitAucunePage_EtLesPlaylistsDeezerContinuent()
    {
        await StartAsync(new Dictionary<string, string> { ["Playlists:SpotifyRefreshEnabled"] = "false" });
        var alice = await NewTesterAsync("Alice");
        _source.Reading = ScriptedPlaylistSource.FoundFromSpotify("Sons du week-end", found: 8, read: 10);
        await CreateAsync(alice, "https://open.spotify.com/playlist/37i9dQZF1DX8a1tdzq5tbM");
        _source.Reading = ScriptedPlaylistSource.Found("Soirée 90s", 20);
        _source.Check = new PlaylistCheck.Found(20);
        await CreateAsync(alice, Deezer);
        _game.Time.Advance(TimeSpan.FromMinutes(20));

        var mine = await MineAsync(alice);
        await WaitForChecksAsync(1);

        Assert.Equal(1, mine.Refreshing);
        Assert.Equal([(string?)null], _source.CheckedOrigins);
    }

    [Fact]
    public async Task UneSpotify_EstLueAuPlusUneFoisParIntervalle()
    {
        await StartAsync();
        var alice = await NewTesterAsync("Alice");
        _source.Reading = ScriptedPlaylistSource.FoundFromSpotify("Sons du week-end", found: 8, read: 10);
        _source.Check = new PlaylistCheck.Found(10);
        await CreateAsync(alice, "https://open.spotify.com/playlist/37i9dQZF1DX8a1tdzq5tbM");

        // La cadence de départ (45 s) ne vaut pas pour une page Spotify : l'intervalle minimal est de 15 minutes.
        _game.Time.Advance(TimeSpan.FromMinutes(5));
        Assert.Equal(0, (await MineAsync(alice)).Refreshing);
        _game.Time.Advance(TimeSpan.FromMinutes(11));
        await MineAsync(alice);
        await WaitForChecksAsync(1);

        Assert.Equal(900L, await GapSecondsAsync() - 0);
    }

    [Fact]
    public async Task UneSpotifyEnPanne_N_EstPasRelueAvantLIntervalleMinimal_Piege16()
    {
        await StartAsync();
        var alice = await NewTesterAsync("Alice");
        _source.Reading = ScriptedPlaylistSource.FoundFromSpotify("Sons du week-end", found: 8, read: 10);
        await CreateAsync(alice, "https://open.spotify.com/playlist/37i9dQZF1DX8a1tdzq5tbM");
        _source.Check = new PlaylistCheck.Unavailable();
        _game.Time.Advance(TimeSpan.FromMinutes(20));
        await MineAsync(alice);
        await WaitForChecksAsync(1);

        // Spotify limite peut-être le serveur : pas de nouvelle lecture avant l'intervalle minimal, même au-delà du délai d'une panne ordinaire (5 min).
        _game.Time.Advance(TimeSpan.FromMinutes(6));
        Assert.Equal(0, (await MineAsync(alice)).Refreshing);
        _game.Time.Advance(TimeSpan.FromMinutes(10));
        Assert.Equal(1, (await MineAsync(alice)).Refreshing);
    }
}
