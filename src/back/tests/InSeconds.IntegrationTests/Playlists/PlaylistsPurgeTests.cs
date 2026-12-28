using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.IntegrationTests.Daily;
using Microsoft.Extensions.DependencyInjection;

namespace InSeconds.IntegrationTests.Playlists;

/// <summary>
/// Tâche <c>playlists-purge-challenges</c>, appelée directement : un défi sans partie depuis 90 jours (la dernière partie, sinon la création) est supprimé
/// avec ses morceaux et ses parties ; les autres restent.
/// </summary>
public class PlaylistsPurgeTests(PostgresFixture postgres) : IAsyncLifetime
{
    private GameApi _game = null!;

    public async ValueTask InitializeAsync()
    {
        _game = await GameApi.CreateAsync(await postgres.CreateDatabaseAsync(), tracks: 10);
        // Les dates des défis sont posées par now() de la base : l'horloge de l'API doit lui correspondre.
        _game.Time.SetUtcNow(DateTimeOffset.UtcNow);
    }

    public ValueTask DisposeAsync() => _game.DisposeAsync();

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private async Task<string> CreateChallengeAsync(Guid creatorId, string createdAt, string? lastPlayedAt)
    {
        using var scope = _game.Api.Services.CreateScope();
        var code = ChallengeCode.Generate();
        var tracks = Enumerable.Range(1, 5).Select(i => new PlaylistTrack(i, $"Artiste {i}", $"Titre {i}", $"Titre {i}", null)).ToList();
        scope.ServiceProvider.GetRequiredService<IChallengeStore>().Add(Challenge.Create(code, creatorId, 123, "Ma playlist", null, 11, tracks, DateTimeOffset.UtcNow));
        await scope.ServiceProvider.GetRequiredService<InSecondsDbContext>().SaveChangesAsync(Ct);
        await _game.Api.ExecuteAsync(
            $"UPDATE playlists.playlist_challenges SET created_at = {createdAt}, last_played_at = {lastPlayedAt ?? "NULL"} WHERE code = '{code}'");
        return code;
    }

    private async Task PlayAsync(Guid playerId, string code)
    {
        using var scope = _game.Api.Services.CreateScope();
        var challenge = (await scope.ServiceProvider.GetRequiredService<IChallengeStore>().FindByCodeAsync(code, Ct))!;
        await scope.ServiceProvider.GetRequiredService<IPlaySessionStore>()
            .AddAsync(PlaySession.Start(playerId, challenge.Id, DateTimeOffset.UtcNow), Ct);
        await scope.ServiceProvider.GetRequiredService<InSecondsDbContext>().SaveChangesAsync(Ct);
    }

    private async Task<Dictionary<string, object?>> RunAsync()
    {
        await using var scope = _game.Api.Services.CreateAsyncScope();
        var result = await scope.ServiceProvider.GetRequiredService<PlaylistsPurgeJob>().RunAsync(Ct);
        return Assert.IsType<Dictionary<string, object?>>(result);
    }

    [Fact]
    public async Task Supprime_LesDefisSansPartieDepuis90Jours_GardeLesAutres()
    {
        var alice = await _game.NewPlayerAsync("Alice");
        var bob = await _game.NewPlayerAsync("Bob");
        // Jamais joué, créé il y a 91 jours : purgé. Créé il y a 89 jours : gardé. Joué il y a 10 jours, créé il y a 200 : gardé. Dernière partie il y a 91 jours : purgé.
        var oldUnplayed = await CreateChallengeAsync(alice.Id, "now() - interval '91 days'", null);
        var recentUnplayed = await CreateChallengeAsync(alice.Id, "now() - interval '89 days'", null);
        var oldButPlayed = await CreateChallengeAsync(alice.Id, "now() - interval '200 days'", "now() - interval '10 days'");
        var staleLastPlayed = await CreateChallengeAsync(alice.Id, "now() - interval '300 days'", "now() - interval '91 days'");
        await PlayAsync(bob.Id, oldUnplayed);
        await PlayAsync(bob.Id, oldButPlayed);

        var report = await RunAsync();

        Assert.Equal(2, report["challenges"]);
        Assert.Equal(new[] { oldButPlayed, recentUnplayed }.Order(), await Codes());
        Assert.DoesNotContain(staleLastPlayed, await Codes());
        // Les morceaux et la partie du défi purgé sont partis ; ceux du défi gardé restent.
        Assert.Equal(10L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_challenge_tracks"));
        Assert.Equal(1L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.play_sessions"));
    }

    [Fact]
    public async Task RienAPurger_RendZero()
    {
        var alice = await _game.NewPlayerAsync("Alice");
        await CreateChallengeAsync(alice.Id, "now()", null);

        Assert.Equal(0, (await RunAsync())["challenges"]);
        Assert.Equal(1L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_challenges"));
    }

    [Fact]
    public async Task LaDureeSuitLeReglage_PurgeAfterDays()
    {
        var alice = await _game.NewPlayerAsync("Alice");
        await CreateChallengeAsync(alice.Id, "now() - interval '40 days'", null);
        await _game.SetSettingAsync("Playlists:PurgeAfterDays", "30");

        Assert.Equal(1, (await RunAsync())["challenges"]);
    }

    /// <summary>Les jours comptés : « jours avant aujourd'hui : défis, parties commencées, parties finies, joueurs », les jours à zéro sautés.</summary>
    private Task<string?> DaysAsync() => _game.Api.ScalarAsync<string>(
        """
        SELECT coalesce(string_agg((now() AT TIME ZONE 'UTC')::date - date || ':' || challenges_created || ',' || sessions_started || ',' || sessions_finished || ',' || players, ' ' ORDER BY date), '')
        FROM playlists.day_stats WHERE challenges_created + sessions_started + sessions_finished + players > 0
        """);

    [Fact]
    public async Task Compteurs_LesJoursPassesSontComptesAvantLaPurge_LeJourEnCoursJamais()
    {
        var alice = await _game.NewPlayerAsync("Alice");
        var bob = await _game.NewPlayerAsync("Bob");
        // Un défi de 95 jours, joué ce jour-là seulement : sa partie est comptée, puis il est purgé dans la même nuit.
        var old = await CreateChallengeAsync(alice.Id, "now() - interval '95 days'", "now() - interval '95 days'");
        await PlayAsync(alice.Id, old);
        await PlayAsync(bob.Id, old);
        await _game.Api.ExecuteAsync("UPDATE playlists.play_sessions SET started_at = now() - interval '95 days'");
        await _game.Api.ExecuteAsync($"UPDATE playlists.play_sessions SET status = 1, ended_at = now() - interval '94 days' WHERE player_id = '{bob.Id}'");
        // Aujourd'hui : un défi et une partie, que la nuit prochaine comptera.
        await PlayAsync(alice.Id, await CreateChallengeAsync(alice.Id, "now()", "now()"));

        var report = await RunAsync();

        Assert.Equal((1, 95), (report["challenges"], report["daysCounted"]));
        Assert.Equal("95:1,2,0,2 94:0,0,1,0", await DaysAsync());
        // Une ligne par jour, sans trou, jusqu'à hier.
        Assert.Equal(95L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.day_stats"));
    }

    [Fact]
    public async Task Compteurs_UnJoueurNeCompteQuUneFoisParJour_UneReponseSuffit_UnAbandonNEstPasFini_MinuitEstUtc()
    {
        var alice = await _game.NewPlayerAsync("Alice");
        var bob = await _game.NewPlayerAsync("Bob");
        var today = DateOnly.FromDateTime(_game.Time.GetUtcNow().UtcDateTime);
        string At(int daysAgo, string time) => $"timestamptz '{today.AddDays(-daysAgo):yyyy-MM-dd} {time}+00'";
        // Alice : une partie commencée à J-3 juste avant minuit, une réponse à J-2 juste après ; une autre à J-3, abandonnée. Bob : une partie à J-3.
        var first = await CreateChallengeAsync(alice.Id, At(3, "00:00:00"), At(2, "00:01:00"));
        var second = await CreateChallengeAsync(alice.Id, At(3, "12:00:00"), At(3, "12:00:00"));
        await PlayAsync(alice.Id, first);
        await PlayAsync(alice.Id, second);
        await PlayAsync(bob.Id, second);
        await _game.Api.ExecuteAsync(
            $"""
             UPDATE playlists.play_sessions SET started_at = {At(3, "23:59:59")};
             UPDATE playlists.play_sessions SET status = 2, ended_at = {At(3, "23:59:59")} WHERE player_id = '{alice.Id}' AND challenge_id = (SELECT id FROM playlists.playlist_challenges WHERE code = '{second}');
             INSERT INTO playlists.play_answers (session_id, position, listened_seconds, artist_correct, title_correct, score, hint_level, answered_at)
             SELECT id, 1, 0.5, true, true, 100, 0, {At(2, "00:00:00")} FROM playlists.play_sessions WHERE status = 0 AND player_id = '{alice.Id}';
             """);

        await RunAsync();

        Assert.Equal("3:2,3,0,2 2:0,0,0,1", await DaysAsync());
    }

    [Fact]
    public async Task Compteurs_UnJourDejaCompte_NeSeRecompteJamais_EtUneNuitManqueeSeRattrape()
    {
        var alice = await _game.NewPlayerAsync("Alice");
        await CreateChallengeAsync(alice.Id, "now() - interval '3 days'", "now()");
        await RunAsync();
        await _game.Api.ExecuteAsync("DELETE FROM playlists.playlist_challenges");
        await _game.Api.ExecuteAsync("DELETE FROM playlists.day_stats WHERE date >= (now() AT TIME ZONE 'UTC')::date - 2");

        Assert.Equal(2, (await RunAsync())["daysCounted"]);
        Assert.Equal(0, (await RunAsync())["daysCounted"]);

        Assert.Equal("3:1,0,0,0", await DaysAsync());
    }

    [Fact]
    public async Task Activite_SansRien_AujourdhuiEstAZero_EtUnJoueurNYAccedePas()
    {
        var activity = await ActivityAsync();

        Assert.Equal(new AdminPlaylistDayResponse(DateOnly.FromDateTime(_game.Time.GetUtcNow().UtcDateTime), 0, 0, 0, 0), activity.Today);
        Assert.Empty(activity.Days);
        var alice = await _game.NewPlayerAsync("Alice");
        Assert.Equal(System.Net.HttpStatusCode.Forbidden, (await alice.Client.GetAsync("/api/admin/playlists/activity", Ct)).StatusCode);
    }

    [Fact]
    public async Task Activite_LesJoursQueLaNuitNaPasEncoreComptes_DonnentLesMemesChiffresQuApresElle()
    {
        var alice = await _game.NewPlayerAsync("Alice");
        var bob = await _game.NewPlayerAsync("Bob");
        var past = await CreateChallengeAsync(alice.Id, "now() - interval '3 days'", "now() - interval '2 days'");
        await PlayAsync(alice.Id, past);
        await PlayAsync(bob.Id, past);
        await _game.Api.ExecuteAsync("UPDATE playlists.play_sessions SET started_at = now() - interval '2 days'");
        await _game.Api.ExecuteAsync($"UPDATE playlists.play_sessions SET status = 1, ended_at = now() - interval '2 days' WHERE player_id = '{bob.Id}'");
        await PlayAsync(alice.Id, await CreateChallengeAsync(alice.Id, "now()", "now()"));

        var before = await ActivityAsync();
        Assert.Equal(0L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.day_stats"));
        await RunAsync();
        var after = await ActivityAsync();

        var today = before.Today.Date;
        Assert.Equal(new AdminPlaylistDayResponse(today, 1, 0, 1, 1), before.Today);
        AdminPlaylistDayResponse[] days = [new(today.AddDays(-3), 0, 0, 0, 1), new(today.AddDays(-2), 2, 1, 2, 0), new(today.AddDays(-1), 0, 0, 0, 0)];
        Assert.Equal(days, before.Days);
        Assert.Equal(days, after.Days);
        Assert.Equal(before.Today, after.Today);
    }

    private async Task<AdminPlaylistActivityResponse> ActivityAsync() =>
        (await _game.App.Admin().GetFromJsonAsync<AdminPlaylistActivityResponse>("/api/admin/playlists/activity", Ct))!;

    [Fact]
    public async Task Compteurs_EnEchec_LaPurgeNePartPas()
    {
        var alice = await _game.NewPlayerAsync("Alice");
        await CreateChallengeAsync(alice.Id, "now() - interval '91 days'", null);
        await _game.Api.ExecuteAsync("ALTER TABLE playlists.day_stats RENAME TO indisponible");

        await Assert.ThrowsAnyAsync<Exception>(RunAsync);

        Assert.Equal(1L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_challenges"));
    }

    [Fact]
    public async Task Compteurs_SansAucunDefi_RienNEstEcrit()
    {
        Assert.Equal(0, (await RunAsync())["daysCounted"]);
        Assert.Equal(0L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.day_stats"));
    }

    private Task<List<string>> Codes()
    {
        using var scope = _game.Api.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<InSecondsDbContext>();
        return Task.FromResult(db.Set<Challenge>().Select(c => c.Code).OrderBy(c => c).ToList());
    }
}
