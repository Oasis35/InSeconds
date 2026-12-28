using System.Diagnostics.Metrics;
using InSeconds.Api.Infrastructure.Jobs;
using InSeconds.Api.Modules.Players.Application;
using InSeconds.Api.Modules.Playlists.Application;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Diagnostics.Metrics.Testing;

namespace InSeconds.IntegrationTests.Players;

/// <summary>
/// Tâche <c>players-purge-expired-tokens</c>, appelée directement : les durées de conservation des données des joueurs
/// (<see cref="PlayerRetention"/>).
/// </summary>
public class PlayersPurgeTests(PostgresFixture postgres) : IAsyncLifetime
{
    private ApiFactory _api = null!;

    public async ValueTask InitializeAsync()
    {
        _api = new ApiFactory(await postgres.CreateDatabaseAsync());
        _ = _api.Server;
    }

    public ValueTask DisposeAsync() => _api.DisposeAsync();

    [Fact]
    public async Task SupprimeLesJetonsExpires_GardeLesAutres()
    {
        var playerId = await AddPlayerAsync("now()");
        await _api.ExecuteAsync($"""
            INSERT INTO players.auth_tokens (purpose, email, token_hash, created_at, expires_at, consumed_at) VALUES
              (1, 'expire@example.com', '\x01', now() - interval '1 hour', now() - interval '45 minutes', NULL),
              (1, 'utilise@example.com', '\x02', now() - interval '1 hour', now() - interval '45 minutes', now() - interval '50 minutes'),
              (1, 'valable@example.com', '\x03', now(), now() + interval '15 minutes', NULL);
            INSERT INTO players.auth_tokens (purpose, player_id, new_email, token_hash, created_at, expires_at) VALUES
              (2, '{playerId}', 'expire2@example.com', '\x04', now() - interval '1 hour', now() - interval '45 minutes');
            """);

        var report = await RunAsync();

        Assert.Equal(3, report["tokens"]);
        Assert.Equal("valable@example.com", await _api.ScalarAsync<string>("SELECT email::text FROM players.auth_tokens"));
    }

    [Fact]
    public async Task SupprimeLesAppareilsQuiNePeuventPlusServir()
    {
        var playerId = await AddPlayerAsync("now()");
        await _api.ExecuteAsync($"""
            INSERT INTO players.device_sessions (id, player_id, created_at, last_seen_at, revoked_at) VALUES
              (900001, '{playerId}', now() - interval '200 days', now() - interval '92 days', NULL),
              (900002, '{playerId}', now() - interval '200 days', now() - interval '89 days', NULL),
              (900003, '{playerId}', now() - interval '200 days', now() - interval '95 days', now() - interval '89 days'),
              (900004, '{playerId}', now() - interval '200 days', now() - interval '100 days', now() - interval '92 days'),
              (900005, '{playerId}', now() - interval '1 day', now(), NULL);
            """);

        var report = await RunAsync();

        // Sans visite depuis plus que la durée du cookie (90 jours, une journée de marge), ou révoqué depuis aussi longtemps.
        Assert.Equal(3, report["devices"]);
        var left = await _api.ScalarAsync<int[]>("SELECT array_agg(id ORDER BY id) FROM players.device_sessions");
        Assert.Equal(new[] { 900002, 900005 }, left);
    }

    [Fact]
    public async Task EffaceLesComptesInactifsDepuis3Ans_PasLesAdminsNiLesInvites()
    {
        await PlayerDataSeed.AddChallengeAsync(_api);
        var inactive = await AddPlayerAsync("now() - interval '1100 days'", "inactif");
        var neverSeen = await AddPlayerAsync("NULL", "jamaisvu", createdAt: "now() - interval '1100 days'");
        var admin = await AddPlayerAsync("now() - interval '1100 days'", "admin", isAdmin: true);
        var recent = await AddPlayerAsync("now() - interval '1000 days'", "recent");
        var guest = await AddPlayerAsync("now() - interval '1100 days'");
        await PlayerDataSeed.AddGameAsync(_api, inactive);
        await PlayerDataSeed.AddGameAsync(_api, guest);
        await _api.ExecuteAsync($"INSERT INTO daily.streaks (player_id, current_streak, freezes) VALUES ('{inactive}', 0, 1)");
        using var erased = new MetricCollector<long>(
            _api.Services.GetRequiredService<IMeterFactory>(), PlayersMetrics.MeterName, PlayersMetrics.AccountsErasedName);

        var report = await RunAsync();

        Assert.Equal(2, report["accounts"]);
        Assert.Equal(["inactive", "inactive"], erased.GetMeasurementSnapshot().Where(m => m.Value != 0).Select(m => (string?)m.Tags["reason"]));
        Assert.Equal(
            new[] { admin, recent, guest }.Order().ToArray(),
            (await _api.ScalarAsync<Guid[]>("SELECT array_agg(id) FROM players.players"))!.Order().ToArray());
        Assert.Equal(0L, await _api.ScalarAsync<long>(
            $"SELECT count(*) FROM players.accounts WHERE player_id IN ('{inactive}', '{neverSeen}')"));
        Assert.Equal(0L, await _api.ScalarAsync<long>($"SELECT count(*) FROM daily.streaks WHERE player_id = '{inactive}'"));
        // Les parties d'un invité restent, anonymes : plus rien ne permet de le retrouver une fois ses appareils effacés.
        var played = await _api.ScalarAsync<Guid[]>("SELECT array_agg(player_id) FROM daily.sessions");
        Assert.Equal(new[] { guest }, played);
    }

    [Fact]
    public async Task EffaceLesComptesInactifs_UnGroupeSansAutreMembreDisparait_UnGroupeAvecDAutresPasseLaMain_JamaisDeGroupeVide()
    {
        var soloOwner = await AddPlayerAsync("now() - interval '1100 days'", "solo");
        var duoOwner = await AddPlayerAsync("now() - interval '1100 days'", "duo");
        var stays = await AddPlayerAsync("now() - interval '10 days'", "reste");
        await _api.ExecuteAsync($"""
            INSERT INTO social.groups (id, name, invite_code, owner_id, created_at) VALUES
              (9001, 'Solo', 'ABCD2345', '{soloOwner}', now() - interval '2000 days'),
              (9002, 'Duo', 'EFGH6789', '{duoOwner}', now() - interval '2000 days');
            INSERT INTO social.group_members (group_id, player_id, joined_at) VALUES
              (9001, '{soloOwner}', now() - interval '2000 days'),
              (9002, '{duoOwner}', now() - interval '2000 days'),
              (9002, '{stays}', now() - interval '1900 days');
            """);

        var report = await RunAsync();

        Assert.Equal(2, report["accounts"]);
        // Le groupe dont le dernier membre est effacé disparaît ; l'autre passe au membre resté, qui est seul dedans.
        Assert.Equal(new[] { 9002 }, await _api.ScalarAsync<int[]>("SELECT array_agg(id) FROM social.groups"));
        Assert.Equal(stays, await _api.ScalarAsync<Guid>("SELECT owner_id FROM social.groups WHERE id = 9002"));
        Assert.Equal(new[] { stays }, await _api.ScalarAsync<Guid[]>("SELECT array_agg(player_id) FROM social.group_members"));
        // Aucun groupe sans membre.
        Assert.Equal(0L, await _api.ScalarAsync<long>(
            "SELECT count(*) FROM social.groups g WHERE NOT EXISTS (SELECT 1 FROM social.group_members m WHERE m.group_id = g.id)"));
    }

    [Fact]
    public async Task RienAPurger_CompteRenduAZero()
    {
        var report = await RunAsync();

        Assert.Equal(0, report["tokens"]);
        Assert.Equal(0, report["devices"]);
        Assert.Equal(0, report["accounts"]);
        Assert.Equal(0, report["daysCounted"]);
    }

    [Fact]
    public async Task JoueursDuJour_ChacunCompteUneFoisQuelQueSoitLeMode_AvantLEffacement_EtUneSeuleFois()
    {
        // Alice joue dans les trois modes, Bob au live seulement, Carl est à bord du live sans rien écouter ; Alice revient aujourd'hui, un jour pas encore fini.
        var alice = await AddPlayerAsync("now()", "alice");
        var bob = await AddPlayerAsync("now()", "bob");
        var carl = await AddPlayerAsync("now()", "carl");
        var gone = await AddPlayerAsync("now() - interval '1100 days'", "parti");
        await _api.ExecuteAsync($"""
            INSERT INTO daily.challenges (id, date, seed, origin) VALUES
              (900001, (now() AT TIME ZONE 'UTC')::date - 3, 1, 1), (900002, (now() AT TIME ZONE 'UTC')::date, 1, 1);
            INSERT INTO daily.sessions (id, player_id, challenge_id, status, started_at, total_score, total_listened_seconds) VALUES
              (900001, '{alice}', 900001, 3, now(), 0, 0), (900002, '{alice}', 900002, 0, now(), 0, 0), (900003, '{gone}', 900001, 3, now(), 0, 0);
            INSERT INTO playlists.playlist_challenges (id, code, creator_id, playlist_id, playlist_title, seed, created_at) VALUES
              (900001, 'ABCD2345', '{alice}', 1, 'Titre', 1, now() - interval '3 days');
            INSERT INTO playlists.play_sessions (id, player_id, challenge_id, status, started_at, total_score, total_listened_seconds) VALUES
              (900001, '{alice}', 900001, 0, now() - interval '3 days', 0, 0);
            INSERT INTO live.answers (player_id, trip_id, artist_correct, title_correct, score, listened_seconds, answered, played_at) VALUES
              ('{alice}', gen_random_uuid(), false, false, 0, 1, true, now() - interval '3 days'),
              ('{bob}', gen_random_uuid(), false, false, 0, 1, false, now() - interval '3 days'),
              ('{bob}', gen_random_uuid(), false, false, 0, 1, true, now() - interval '1 day'),
              ('{carl}', gen_random_uuid(), false, false, 0, 0, false, now() - interval '1 day');
            """);

        var report = await RunAsync();

        Assert.Equal((1, 3), (report["accounts"], report["daysCounted"]));
        Assert.Equal("3 0 1", await DaysAsync());
        // La nuit suivante ne recompte rien : le compte effacé reste dans le total.
        await _api.ExecuteAsync($"DELETE FROM live.answers WHERE player_id = '{bob}'");
        Assert.Equal(0, (await RunAsync())["daysCounted"]);
        Assert.Equal("3 0 1", await DaysAsync());
    }

    [Fact]
    public async Task JoueursDuJour_SurPlaylist_UnePartieOuUneReponse_MinuitEstUtc_CommeLesChiffresDuMode_EtUneNuitManqueeSeRattrape()
    {
        var creator = await AddPlayerAsync("now()", "auteur");
        var player = await AddPlayerAsync("now()", "joueur");
        var today = await _api.ScalarAsync<string>("SELECT ((now() AT TIME ZONE 'UTC')::date)::text");
        await _api.ExecuteAsync($"""
            INSERT INTO playlists.playlist_challenges (id, code, creator_id, playlist_id, playlist_title, seed, created_at) VALUES (900001, 'ABCD2345', '{creator}', 1, 'Titre', 1, now());
            INSERT INTO playlists.play_sessions (id, player_id, challenge_id, status, started_at, total_score, total_listened_seconds) VALUES
              (900001, '{player}', 900001, 0, (date '{today}' - 4)::timestamp AT TIME ZONE 'UTC' + interval '23 hours 59 minutes', 0, 0);
            INSERT INTO playlists.play_answers (session_id, position, listened_seconds, artist_correct, title_correct, score, hint_level, answered_at) VALUES
              (900001, 1, 1, true, true, 1, 0, (date '{today}' - 3)::timestamp AT TIME ZONE 'UTC'),
              (900001, 2, 1, true, true, 1, 0, (date '{today}' - 1)::timestamp AT TIME ZONE 'UTC' - interval '1 second');
            """);

        Assert.Equal(4, (await RunAsync())["daysCounted"]);
        Assert.Equal("1 1 1 0", await DaysAsync());

        // Deux nuits perdues : la suivante les reprend, sans toucher aux jours déjà comptés.
        await _api.ExecuteAsync($"DELETE FROM players.day_activity WHERE date >= date '{today}' - 2");
        Assert.Equal(2, (await RunAsync())["daysCounted"]);
        Assert.Equal("1 1 1 0", await DaysAsync());

        await using var scope = _api.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<PlaylistsPurgeJob>().RunAsync(TestContext.Current.CancellationToken);
        Assert.Equal("1 1 1 0", await _api.ScalarAsync<string>("SELECT string_agg(players::text, ' ' ORDER BY date) FROM playlists.day_stats"));
    }

    [Fact]
    public async Task JoueursDuJour_EnEchec_LesComptesInactifsAttendent_LeResteEstPurge_PuisLaTacheEchoue()
    {
        await AddPlayerAsync("now() - interval '1100 days'", "inactif");
        await _api.ExecuteAsync("""
            INSERT INTO players.auth_tokens (purpose, email, token_hash, created_at, expires_at) VALUES
              (1, 'expire@example.com', '\x01', now() - interval '1 hour', now() - interval '45 minutes');
            ALTER TABLE players.day_activity RENAME TO hors_service;
            """);

        Assert.Equal(PlayersPurgeJob.FailedCode, (await Assert.ThrowsAsync<JobFailedException>(RunAsync)).Code);

        Assert.Equal(0L, await _api.ScalarAsync<long>("SELECT count(*) FROM players.auth_tokens"));
        Assert.Equal(1L, await _api.ScalarAsync<long>("SELECT count(*) FROM players.accounts"));
        await _api.ExecuteAsync("ALTER TABLE players.hors_service RENAME TO day_activity");
        Assert.Equal(1, (await RunAsync())["accounts"]);
    }

    private Task<string?> DaysAsync() => _api.ScalarAsync<string>("SELECT string_agg(players::text, ' ' ORDER BY date) FROM players.day_activity");

    [Fact]
    public async Task UneEtapeEnEchec_LesAutresPassent_PuisLaTacheEchoue()
    {
        await _api.ExecuteAsync("""
            INSERT INTO players.auth_tokens (purpose, email, token_hash, created_at, expires_at) VALUES
              (1, 'expire@example.com', '\x01', now() - interval '1 hour', now() - interval '45 minutes');
            ALTER TABLE players.device_sessions RENAME TO device_sessions_hors_service;
            """);
        await using var scope = _api.Services.CreateAsyncScope();

        var error = await Assert.ThrowsAsync<JobFailedException>(
            () => scope.ServiceProvider.GetRequiredService<PlayersPurgeJob>().RunAsync(TestContext.Current.CancellationToken));

        Assert.Equal(PlayersPurgeJob.FailedCode, error.Code);
        Assert.Equal(0L, await _api.ScalarAsync<long>("SELECT count(*) FROM players.auth_tokens"));
    }

    private async Task<Dictionary<string, object?>> RunAsync()
    {
        await using var scope = _api.Services.CreateAsyncScope();
        var result = await scope.ServiceProvider.GetRequiredService<PlayersPurgeJob>().RunAsync(TestContext.Current.CancellationToken);
        return Assert.IsType<Dictionary<string, object?>>(result);
    }

    private async Task<Guid> AddPlayerAsync(string lastSeenAt, string? pseudo = null, bool isAdmin = false, string createdAt = "now() - interval '2000 days'")
    {
        var id = Guid.NewGuid();
        await _api.ExecuteAsync($"INSERT INTO players.players (id, created_at, last_seen_at) VALUES ('{id}', {createdAt}, {lastSeenAt})");
        if (pseudo is not null)
            await _api.ExecuteAsync(
                $"INSERT INTO players.accounts (player_id, email, pseudo) VALUES ('{id}', '{pseudo}@example.com', '{pseudo}')");
        if (pseudo is not null && isAdmin)
            await _api.ExecuteAsync($"INSERT INTO players.account_permissions (player_id, key, granted_at) VALUES ('{id}', 'players.admin', now())");
        return id;
    }
}
