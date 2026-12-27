using System.Net;
using InSeconds.Api.Modules.Live.Application;
using InSeconds.Api.Modules.Live.Domain;
using InSeconds.IntegrationTests.Daily;
using Microsoft.Extensions.DependencyInjection;

namespace InSeconds.IntegrationTests.Live;

/// <summary>L'écran Live de l'admin : qui est à bord, les jours, les morceaux à regarder, et jamais le morceau en cours.</summary>
public class AdminLiveTests(PostgresFixture postgres) : IAsyncLifetime
{
    private GameApi _game = null!;
    private Gamer _lea = null!;

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    public async ValueTask InitializeAsync()
    {
        _game = await GameApi.CreateAsync(await postgres.CreateDatabaseAsync(), tracks: 12, settings: new Dictionary<string, string> { ["Live:Enabled"] = "true", ["Live:BotsEnabled"] = "true" });
        _lea = await _game.NewPlayerAsync("Léa");
        await _game.Api.ExecuteAsync($"INSERT INTO players.account_permissions (player_id, key, granted_at) VALUES ('{_lea.Id}', 'players.tester', now())");
    }

    public ValueTask DisposeAsync() => _game.DisposeAsync();

    private async Task<AdminLiveResponse> ReadAsync() => (await _game.App.Admin().GetFromJsonAsync<AdminLiveResponse>("/api/admin/live", Ct))!;

    private async Task BoardAsync()
    {
        (await _lea.Client.PostAsync("/api/live/board", null, Ct)).EnsureSuccessStatusCode();
        await _game.Api.Services.GetRequiredService<LiveDispatcher>().Preparation;
    }

    private DateOnly Today => DateOnly.FromDateTime(_game.Time.GetUtcNow().UtcDateTime);

    [Fact]
    public async Task SansRien_ToutEstVide_EtUnTesteurNYAccedePas()
    {
        var live = await ReadAsync();

        Assert.True(live.Open);
        Assert.Empty(live.Aboard);
        Assert.Equal(new AdminLiveDayResponse(Today, 0, 0, 0), live.Today);
        Assert.Empty(live.Days);
        Assert.Empty(live.MostMissed);
        Assert.Empty(live.LeastLiked);
        Assert.Equal(HttpStatusCode.Forbidden, (await _lea.Client.GetAsync("/api/admin/live", Ct)).StatusCode);
    }

    [Fact]
    public async Task Ferme_LEcranLeDit_EtGardeLHistorique()
    {
        await _game.Api.ExecuteAsync($"INSERT INTO live.day_stats (date, players, trips, answers) VALUES ('{Today.AddDays(-1):yyyy-MM-dd}', 3, 4, 18)");
        await _game.SetSettingAsync("Live:Enabled", "false");

        var live = await ReadAsync();

        Assert.False(live.Open);
        Assert.Equal([new AdminLiveDayResponse(Today.AddDays(-1), 4, 3, 18)], live.Days);
    }

    [Fact]
    public async Task ABord_LesVraisJoueursPresents_JamaisLesFauxAdversaires_NiUnAbsent()
    {
        await BoardAsync();

        Assert.Equal(["Léa"], (await ReadAsync()).Aboard);

        _game.Time.Advance(TimeSpan.FromSeconds(30));
        Assert.Empty((await ReadAsync()).Aboard);
    }

    [Fact]
    public async Task Piege31_LeMorceauEnCours_NEstJamaisDesigne_NiParUneReponse_NiParUnVote()
    {
        // Tous les morceaux ont de quoi être dans les deux listes : la moindre écoute, le moindre vote s'y verrait.
        await _game.Api.ExecuteAsync("INSERT INTO live.track_tallies (track_id, answers, found, listened_seconds) SELECT id, 10, 1, 10 FROM catalogue.tracks; INSERT INTO live.track_votes (track_id, more, less) SELECT id, 0, 3 FROM catalogue.tracks");
        await BoardAsync();
        var before = await _game.App.Admin().GetStringAsync("/api/admin/live", Ct);
        _game.Time.Advance(TimeSpan.FromSeconds(5));
        (await _lea.Client.GetAsync("/api/live", Ct)).EnsureSuccessStatusCode();
        var station = _game.Api.Services.GetRequiredService<LiveStation>();
        Assert.Equal(LivePhase.Playing, station.Read((train, _, _) => train.Phase));
        Assert.Equal(before, await _game.App.Admin().GetStringAsync("/api/admin/live", Ct));

        var stop = station.Read((train, _, _) => train.Stop!.Number);
        (await _lea.Client.PostAsJsonAsync("/api/live/answers", new AnswerLive(stop, 0.5m, "Personne", "Rien"), Ct)).EnsureSuccessStatusCode();
        (await _lea.Client.PostAsJsonAsync("/api/live/votes", new VoteLive(stop, "less"), Ct)).EnsureSuccessStatusCode();
        for (var i = 0; i < 100 && await _game.Api.ScalarAsync<long>("SELECT count(*) FROM live.track_tallies WHERE answers = 11") == 0; i++)
            await Task.Delay(50, Ct);
        Assert.Equal(1L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM live.track_tallies WHERE answers = 11"));
        Assert.Equal(1L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM live.track_votes WHERE less = 4"));

        var during = await ReadAsync();
        Assert.All(during.MostMissed, t => Assert.Equal((9, 10), (t.Count, t.Total)));
        Assert.All(during.LeastLiked, t => Assert.Equal((3, 3), (t.Count, t.Total)));
        Assert.Equal((10, 10), (during.MostMissed.Count, during.LeastLiked.Count));
    }

    [Fact]
    public async Task Piege31_PendantUnMorceau_LesListesNeSeLisentPas_EllesAttendentLaPause()
    {
        await _game.Api.ExecuteAsync("INSERT INTO live.track_tallies (track_id, answers, found, listened_seconds) SELECT id, 10, 1, 10 FROM catalogue.tracks");
        await BoardAsync();
        _game.Time.Advance(TimeSpan.FromSeconds(5));
        (await _lea.Client.GetAsync("/api/live", Ct)).EnsureSuccessStatusCode();
        var station = _game.Api.Services.GetRequiredService<LiveStation>();
        Assert.Equal(LivePhase.Playing, station.Read((train, _, _) => train.Phase));
        Assert.Empty((await ReadAsync()).MostMissed);

        (await _lea.Client.PostAsync("/api/live/leave", null, Ct)).EnsureSuccessStatusCode();
        _game.Time.Advance(TimeSpan.FromMinutes(15));
        station.Look((_, _, _) => true);
        Assert.Equal(LivePhase.Parked, station.Read((train, _, _) => train.Phase));
        Assert.Equal(10, (await ReadAsync()).MostMissed.Count);
    }

    [Fact]
    public async Task Jours_CeuxQueLaNuitNaPasEncoreComptes_DonnentLesMemesChiffresQuApresElle()
    {
        await _game.Api.ExecuteAsync(
            $"""
             INSERT INTO live.answers (player_id, trip_id, artist_correct, title_correct, score, listened_seconds, answered, played_at)
             SELECT '{_lea.Id}', '11111111-1111-1111-1111-111111111111', true, true, 100, 0.5, n < 5, timestamptz '{Today.AddDays(-2):yyyy-MM-dd} 10:00:00+00' FROM generate_series(1, 5) n;
             INSERT INTO live.answers (player_id, trip_id, artist_correct, title_correct, score, listened_seconds, answered, played_at)
             VALUES ('{_lea.Id}', gen_random_uuid(), true, true, 100, 0.5, true, timestamptz '{Today:yyyy-MM-dd} 00:00:00+00');
             """);

        var before = await ReadAsync();
        Assert.Equal(0L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM live.day_stats"));
        using (var scope = _game.Api.Services.CreateScope())
            await scope.ServiceProvider.GetRequiredService<LiveAnswersPurgeJob>().RunAsync(Ct);
        var after = await ReadAsync();

        AdminLiveDayResponse[] days = [new(Today.AddDays(-2), 1, 1, 4), new(Today.AddDays(-1), 0, 0, 0)];
        Assert.Equal(days, before.Days);
        Assert.Equal(new AdminLiveDayResponse(Today, 1, 1, 1), before.Today);
        Assert.Equal(days, after.Days);
        Assert.Equal(before.Today, after.Today);
    }

    [Fact]
    public async Task Morceaux_LesPlusRates_EtLesMoinsAimes_AvecDeQuoiEnJuger()
    {
        // Par rang dans le pool. Écoutes : 1 raté 9 fois sur 10, 2 raté une fois sur 5, 3 toujours trouvé, 4 trop peu écouté. Votes : 1 autant de chaque, 2 trois « moins », 3 cinq « moins » contre un.
        await _game.Api.ExecuteAsync(
            """
            WITH t AS (SELECT id, row_number() OVER (ORDER BY id) AS n FROM catalogue.tracks)
            INSERT INTO live.track_tallies (track_id, answers, found, listened_seconds)
            SELECT id, v.answers, v.found, 10 FROM t JOIN (VALUES (1, 10, 1), (2, 5, 4), (3, 20, 20), (4, 4, 0)) v(n, answers, found) ON v.n = t.n;
            WITH t AS (SELECT id, row_number() OVER (ORDER BY id) AS n FROM catalogue.tracks)
            INSERT INTO live.track_votes (track_id, more, less)
            SELECT id, v.more, v.less FROM t JOIN (VALUES (1, 2, 2), (2, -1, 3), (3, 1, 5)) v(n, more, less) ON v.n = t.n;
            """);
        var first = await _game.Api.ScalarAsync<int>("SELECT min(id) FROM catalogue.tracks");

        var live = await ReadAsync();

        Assert.Equal([(first, 9, 10), (first + 1, 1, 5)], live.MostMissed.Select(t => (Id(t), t.Count, t.Total)));
        Assert.Equal([(first + 2, 5, 6), (first + 1, 3, 3)], live.LeastLiked.Select(t => (Id(t), t.Count, t.Total)));
    }

    /// <summary>Les morceaux semés s'appellent « Artiste N » / « Titre N ».</summary>
    private static int Id(AdminLiveTrackResponse track)
    {
        var id = int.Parse(track.Artist.Split(' ')[1], System.Globalization.CultureInfo.InvariantCulture);
        Assert.Equal($"Titre {id}", track.Title);
        return id;
    }
}
