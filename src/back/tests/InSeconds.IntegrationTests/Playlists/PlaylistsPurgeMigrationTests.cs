using System.Net.Http.Json;
using InSeconds.Api.Infrastructure.Persistence.Migrations;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.IntegrationTests.Daily;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace InSeconds.IntegrationTests.Playlists;

/// <summary>La migration <c>PlaylistsPurgeAll</c> : toutes les données du mode playlist partent d'un coup, les remplacements d'extraits (pas de donnée de joueur) restent.</summary>
public class PlaylistsPurgeMigrationTests(PostgresFixture postgres) : IAsyncLifetime
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private static readonly string[] Tables =
    [
        "play_answers", "play_sessions", "group_challenges", "playlist_challenge_tracks", "playlist_challenges", "playlist_pool_additions", "playlist_sources",
        "refresh_run_changes", "refresh_runs",
    ];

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

    [Fact]
    public async Task LaPurge_VideToutesLesTablesDuMode_EtGardeLesRemplacements()
    {
        var gamer = await _game.NewPlayerAsync("Alice");
        await _game.Api.ExecuteAsync($"INSERT INTO players.account_permissions (player_id, key, granted_at) VALUES ('{gamer.Id}', 'players.tester', now())");
        _source.Reading = ScriptedPlaylistSource.Found("Road trip", 12);
        var created = await gamer.Client.PostAsJsonAsync("/api/playlists", new CreatePlaylistChallenge("123"), Ct);
        Assert.True(created.IsSuccessStatusCode);
        var code = (await created.Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!.Code;
        Assert.True((await gamer.Client.PostAsync($"/api/playlists/{code}/sessions", null, Ct)).IsSuccessStatusCode);
        Assert.True((await gamer.Client.PostAsJsonAsync("/api/playlists/custom", new CreateHandMadePlaylist("Mes tubes", [1, 2, 3, 4, 5, 6, 7]), Ct)).IsSuccessStatusCode);
        await _game.Api.ExecuteAsync("""
            INSERT INTO catalogue.deezer_substitutions (original_deezer_track_id, original_artist, original_title, replacement_deezer_track_id, replacement_artist, replacement_title, kind, origin, status, created_at, last_read_at)
            VALUES (1, 'A', 'T', 2, 'A', 'T2', 2, 3, 0, now(), now())
            """);
        Assert.True(await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_challenges") > 0);
        Assert.True(await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_challenge_tracks") > 0);
        Assert.True(await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.play_sessions") > 0);

        await _game.Api.ExecuteAsync(PlaylistsPurgeAll.PurgeSql);

        foreach (var table in Tables)
            Assert.Equal(0, await _game.Api.ScalarAsync<long>($"SELECT count(*) FROM playlists.{table}"));
        Assert.Equal(1, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.deezer_substitutions"));
        Assert.Equal(1, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM players.players"));
    }
}
