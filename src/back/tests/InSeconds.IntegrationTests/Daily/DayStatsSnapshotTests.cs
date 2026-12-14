using System.Net;
using System.Net.Http.Json;
using InSeconds.Api.Modules.Daily.Application;
using InSeconds.Api.Modules.Daily.Domain;
using InSeconds.Api.Modules.Gameplay.Contracts;
using Microsoft.Extensions.DependencyInjection;
using Wolverine;
using static InSeconds.IntegrationTests.Daily.DailyApi;

namespace InSeconds.IntegrationTests.Daily;

/// <summary>
/// La photo figée d'un jour terminé pour de bon : la veille et avant (pas de fenêtre de grâce après minuit, piège 18). La tâche
/// <c>daily-close-day</c> et le recalcul de l'admin écrivent la même photo.
/// </summary>
public class DayStatsSnapshotTests(PostgresFixture postgres) : IAsyncLifetime
{
    // Aujourd'hui : 5 octobre ; l'avant-veille (dernier jour qu'on peut figer) : le 3.
    private static readonly DateOnly Closable = Today.AddDays(-2);

    private GameApi _game = null!;

    public async ValueTask InitializeAsync() => _game = await GameApi.CreateAsync(await postgres.CreateDatabaseAsync());

    public ValueTask DisposeAsync() => _game.DisposeAsync();

    private async Task<(Guid Alice, Guid Bob, Guid Carol)> SeedClosedDayAsync(DateOnly day)
    {
        await _game.App.AddChallengeAsync(day, 1, 2, 3, 4, 5);
        var alice = await _game.NewPlayerAsync("Alice");
        var bob = await _game.NewPlayerAsync("Bob");
        var carol = await _game.NewPlayerAsync();
        // Alice trouve tout à 1 s (4250 points), Bob rate le premier morceau et trouve le reste à 2 s avec une prolongation, Carol est restée en cours.
        await _game.AddSessionAsync(alice.Id, day, 1, Enumerable.Repeat((1m, true, true, false, 850), 5).ToArray());
        await _game.AddSessionAsync(bob.Id, day, 1,
            [(1m, false, false, false, 0), (2m, true, true, true, 550), (2m, true, true, true, 550), (2m, true, true, true, 550), (2m, true, true, true, 550)]);
        await _game.AddSessionAsync(carol.Id, day, 0, (1m, true, true, false, 850));
        return (alice.Id, bob.Id, carol.Id);
    }

    /// <summary>Recalcule le jour : la carte rendue à l'admin, et la photo enregistrée en base.</summary>
    private async Task<(AdminChallengeStats Card, DayStatsPayload Stats)> RecomputeAsync(DateOnly day)
    {
        var response = await _game.App.Admin().PostAsync($"/api/admin/daily/challenges/{day:yyyy-MM-dd}/stats/recompute", null, Ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var card = (await response.Content.ReadFromJsonAsync<AdminChallengeStats>(Ct))!;
        var challenge = await _game.ChallengeIdAsync(day);
        var json = await _game.Api.ScalarAsync<string>($"SELECT payload::text FROM daily.challenge_day_stats WHERE challenge_id = {challenge}");
        return (card, DayStatsJson.Read(json!)!);
    }

    // --- le recalcul de l'admin ---

    [Fact]
    public async Task Recalcul_FigeLeJour_ScoresCompteursEtMorceaux()
    {
        var (alice, bob, carol) = await SeedClosedDayAsync(Closable);

        var result = await RecomputeAsync(Closable);

        var stats = result.Stats;
        Assert.Equal(Closable, stats.Date);
        // Deux parties terminées, une partie « en cours » d'un jour passé : jamais revenue, donc expirée.
        Assert.Equal((2, 0, 0, 1), (stats.PlayerCount, stats.PendingCount, stats.AbandonedCount, stats.ExpiredCount));
        Assert.Equal((2200, 4250), (stats.ScoreMin, stats.ScoreMax));
        Assert.Equal((3225.0, 3225.0), (stats.ScoreAvg, stats.ScoreMedian));
        Assert.Equal(5000, stats.MaxPossibleScore);
        Assert.Equal(2, stats.ScoreDistribution.Sum(b => b.Count));
        Assert.Equal(
            [(alice, "Completed", 4250), (bob, "Completed", 2200), (carol, "Expired", 850)],
            stats.Players.Select(p => (p.PlayerId, p.Status, p.Score)));
        // Le premier morceau : 3 réponses (Alice, Bob qui rate, Carol), l'artiste trouvé 2 fois sur 3.
        var first = stats.Tracks[0];
        Assert.Equal((1, 3, 66.7, 66.7, 0.0), (first.Position, first.TotalAnswers, first.ArtistCorrectRate, first.TitleCorrectRate, first.ExtendedRate));
        Assert.Equal(1, first.NotFoundCount);
        // Alice et Carol ont trouvé à 1 s, Bob a raté.
        Assert.Equal(2, first.GuessTimeDistribution.Single(b => b.Seconds == 1m).Count);
        // Bob a prolongé l'écoute sur les quatre autres.
        Assert.Equal(50.0, stats.Tracks[1].ExtendedRate);
    }

    [Fact]
    public async Task Recalcul_RendLaCarteCommeLaListe_AvecNomsEtPseudos()
    {
        var (alice, bob, carol) = await SeedClosedDayAsync(Closable);

        var (card, _) = await RecomputeAsync(Closable);

        // Même forme que GET /api/admin/daily/challenges/stats : l'écran remplace la carte sans recharger la liste.
        Assert.Equal((Closable, 2, 1, true), (card.Date, card.PlayerCount, card.ExpiredCount, card.CanRecompute));
        Assert.Equal(_game.Time.GetUtcNow(), card.ComputedAt);
        Assert.Equal(5, card.Tracks.Count);
        Assert.All(card.Tracks, t => Assert.False(string.IsNullOrEmpty(t.Artist)));
        Assert.All(card.Tracks, t => Assert.False(string.IsNullOrEmpty(t.Title)));
        Assert.Equal(
            [(alice, "Alice"), (bob, "Bob"), (carol, (string?)null)],
            card.Players.Select(p => (p.PlayerId, p.Pseudo)));

        var list = await _game.App.Admin().GetFromJsonAsync<AdminChallengeStatsResponse>("/api/admin/daily/challenges/stats", Ct);
        Assert.Equivalent(list!.Challenges.Single(c => c.Date == Closable), card);
    }

    [Fact]
    public async Task Recalcul_EnregistreLaPhoto_VersionDateEtContenu()
    {
        await SeedClosedDayAsync(Closable);
        var challenge = await _game.ChallengeIdAsync(Closable);

        await RecomputeAsync(Closable);

        Assert.Equal(1L, await _game.Api.ScalarAsync<long>($"SELECT count(*) FROM daily.challenge_day_stats WHERE challenge_id = {challenge}"));
        Assert.Equal((short)1, await _game.Api.ScalarAsync<short>($"SELECT version FROM daily.challenge_day_stats WHERE challenge_id = {challenge}"));
        var json = await _game.Api.ScalarAsync<string>($"SELECT payload::text FROM daily.challenge_day_stats WHERE challenge_id = {challenge}");
        var stored = DayStatsJson.Read(json!)!;
        Assert.Equal((Closable, 2), (stored.Date, stored.PlayerCount));
        Assert.Equal(_game.Time.GetUtcNow(), new DateTimeOffset(await _game.Api.ScalarAsync<DateTime>($"SELECT computed_at FROM daily.challenge_day_stats WHERE challenge_id = {challenge}"), TimeSpan.Zero));
    }

    [Fact]
    public async Task Recalcul_RemplaceLaPhoto_SansEnCreerUneSeconde_EtGardeLesNouveauxPaliers()
    {
        await SeedClosedDayAsync(Closable);
        await RecomputeAsync(Closable);
        await _game.SetSettingAsync("Daily:AllowedDurationsSeconds", "[1,2]");
        await _game.SetSettingAsync("Daily:DurationScores", """[{"seconds":1,"score":500},{"seconds":2,"score":200}]""");
        _game.Time.Advance(TimeSpan.FromHours(1));

        var second = await RecomputeAsync(Closable);

        // Les paliers et le barème de la photo sont ceux en vigueur au calcul : une photo déjà figée n'est pas réécrite par un réglage, seulement par un recalcul.
        Assert.Equal([1m, 2m], second.Stats.AllowedDurationsSeconds);
        Assert.Equal([new DurationScore(1, 500), new DurationScore(2, 200)], second.Stats.DurationScores);
        Assert.Equal(2500, second.Stats.MaxPossibleScore);
        Assert.Equal(1L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM daily.challenge_day_stats"));
        Assert.Equal(_game.Time.GetUtcNow(), second.Card.ComputedAt);
    }

    [Fact]
    public async Task Photo_GardeLesPaliersDuJourMemeSiUnReglageChangeApres()
    {
        await SeedClosedDayAsync(Closable);
        await RecomputeAsync(Closable);
        await _game.SetSettingAsync("Daily:AllowedDurationsSeconds", "[1,2]");

        var stored = DayStatsJson.Read((await _game.Api.ScalarAsync<string>("SELECT payload::text FROM daily.challenge_day_stats"))!)!;

        Assert.Equal(7, stored.AllowedDurationsSeconds.Count);
        Assert.Equal(DailyOptions.DefaultDurationScores, stored.DurationScores);
    }

    [Fact]
    public async Task Photo_ExclutLesJoueursSupprimes()
    {
        var (alice, bob, _) = await SeedClosedDayAsync(Closable);
        await _game.ErasePlayerAsync(bob);

        var stats = (await RecomputeAsync(Closable)).Stats;

        Assert.Equal(1, stats.PlayerCount);
        Assert.DoesNotContain(stats.Players, p => p.PlayerId == bob);
        Assert.Contains(stats.Players, p => p.PlayerId == alice);
        Assert.Equal(2, stats.Tracks[0].TotalAnswers);
        Assert.Equal((4250, 4250), (stats.ScoreMin, stats.ScoreMax));
    }

    [Fact]
    public async Task Recalcul_LeJourMeme_409DayNotOver_RienNEstEcrit_LaVeilleSeFige()
    {
        await _game.App.AddChallengeAsync(Today.AddDays(-1), 1, 2, 3, 4, 5);
        await _game.App.AddChallengeAsync(Today, 6, 7, 8, 9, 10);

        // Le jour même se joue encore : refusé, rien n'est écrit (piège 18).
        await GameAsserts.ProblemAsync(
            await _game.App.Admin().PostAsync($"/api/admin/daily/challenges/{Today:yyyy-MM-dd}/stats/recompute", null, Ct),
            HttpStatusCode.Conflict, "admin.day_not_over");
        Assert.Equal(0L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM daily.challenge_day_stats"));

        // La veille ne bouge plus (aucune fenêtre de grâce) : elle se fige.
        await RecomputeAsync(Today.AddDays(-1));
        Assert.Equal(1L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM daily.challenge_day_stats"));
    }

    [Fact]
    public async Task Recalcul_DateInvalideOuSansDefi_400Et404()
    {
        var admin = _game.App.Admin();

        await GameAsserts.ProblemAsync(await admin.PostAsync("/api/admin/daily/challenges/hier/stats/recompute", null, Ct), HttpStatusCode.BadRequest, "admin.invalid_date");
        await GameAsserts.ProblemAsync(await admin.PostAsync("/api/admin/daily/challenges/2026-9-1/stats/recompute", null, Ct), HttpStatusCode.BadRequest, "admin.invalid_date");
        await GameAsserts.ProblemAsync(await admin.PostAsync("/api/admin/daily/challenges/2026-01-01/stats/recompute", null, Ct), HttpStatusCode.NotFound, "common.not_found");
    }

    [Fact]
    public async Task Recalcul_ReserveAUnAdmin_401Et403()
    {
        await SeedClosedDayAsync(Closable);
        var route = $"/api/admin/daily/challenges/{Closable:yyyy-MM-dd}/stats/recompute";

        Assert.Equal(HttpStatusCode.Unauthorized, (await _game.Api.CreateClient().PostAsync(route, null, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await _game.Api.CreateClient(TestUser.Player).PostAsync(route, null, Ct)).StatusCode);
        Assert.Equal(0L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM daily.challenge_day_stats"));
    }

    [Fact]
    public async Task Recalcul_DeuxFoisEnMemeTemps_UneSeulePhoto_AucuneErreur()
    {
        await SeedClosedDayAsync(Closable);

        var responses = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ =>
            _game.App.Admin().PostAsync($"/api/admin/daily/challenges/{Closable:yyyy-MM-dd}/stats/recompute", null, Ct)));

        Assert.All(responses, r => Assert.Equal(HttpStatusCode.OK, r.StatusCode));
        Assert.Equal(1L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM daily.challenge_day_stats"));
    }

    // --- la tâche daily-close-day ---

    private async Task<IReadOnlyDictionary<string, object?>> RunJobAsync()
    {
        using var scope = _game.Api.Services.CreateScope();
        var job = new DailyCloseDayJob(
            scope.ServiceProvider.GetRequiredService<IMessageBus>(),
            scope.ServiceProvider.GetRequiredService<InSeconds.Api.Infrastructure.Time.IGameCalendar>(),
            scope.ServiceProvider.GetRequiredService<IDailyStatsQueries>(),
            scope.ServiceProvider.GetRequiredService<Microsoft.Extensions.Logging.ILogger<DailyCloseDayJob>>());
        return (IReadOnlyDictionary<string, object?>)(await job.RunAsync(Ct))!;
    }

    [Fact]
    public async Task Tache_FigeLaVeilleEtAvant_PasLeJourMeme()
    {
        await SeedClosedDayAsync(Closable);
        await _game.App.AddChallengeAsync(Today.AddDays(-1), 6, 7, 8, 9, 10);
        await _game.App.AddChallengeAsync(Today, 11, 12, 13, 14, 15);

        var report = await RunJobAsync();

        // Pas de fenêtre de grâce (piège 18) : la veille est figée dès la clôture, seul le jour même ne l'est pas.
        Assert.Equal(2, report["closed"]);
        Assert.Equal([$"{Closable:yyyy-MM-dd}", $"{Today.AddDays(-1):yyyy-MM-dd}"], (IEnumerable<string>)report["days"]!);
        Assert.Equal(2L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM daily.challenge_day_stats"));
    }

    [Fact]
    public async Task Tache_ExpireLesPartiesEnCoursDesDefisPasses_PasCelleDuJour()
    {
        // Carol est restée en cours sur l'avant-veille, Dan sur la veille : pas de fenêtre de grâce (piège 18), les deux expirent.
        var (alice, _, carol) = await SeedClosedDayAsync(Closable);
        await _game.App.AddChallengeAsync(Today.AddDays(-1), 6, 7, 8, 9, 10);
        var dan = await _game.NewPlayerAsync();
        await _game.AddSessionAsync(dan.Id, Today.AddDays(-1), 0, (1m, true, true, false, 850));

        var report = await RunJobAsync();

        Assert.Equal(2, report["expired"]);
        Assert.Equal(1L, await _game.Api.ScalarAsync<long>($"SELECT count(*) FROM daily.sessions WHERE player_id = '{carol}' AND status = 3 AND ended_at IS NOT NULL"));
        Assert.Equal(1L, await _game.Api.ScalarAsync<long>($"SELECT count(*) FROM daily.sessions WHERE player_id = '{dan.Id}' AND status = 3 AND ended_at IS NOT NULL"));
        Assert.Equal(1L, await _game.Api.ScalarAsync<long>($"SELECT count(*) FROM daily.sessions WHERE player_id = '{alice}' AND status = 1"));
        // La photo, faite après, compte Carol en « expirée » comme avant.
        var stored = DayStatsJson.Read((await _game.Api.ScalarAsync<string>("SELECT payload::text FROM daily.challenge_day_stats"))!)!;
        Assert.Equal((0, 1), (stored.PendingCount, stored.ExpiredCount));

        var second = await RunJobAsync();
        Assert.Equal(0, second["expired"]);
    }

    [Fact]
    public async Task Tache_RattrapeLesJoursPlusAnciensRestesSansPhoto_DuPlusAncienAuPlusRecent()
    {
        foreach (var offset in new[] { -3, -4, -6 })
            await _game.App.AddChallengeAsync(Today.AddDays(offset), 1, 2, 3, 4, 5);
        // Un jour déjà figé n'est pas refait par la tâche.
        await RunJobAsync();
        _game.Time.Advance(TimeSpan.FromHours(2));
        await _game.App.AddChallengeAsync(Today.AddDays(-8), 1, 2, 3, 4, 5);

        var report = await RunJobAsync();

        Assert.Equal(1, report["closed"]);
        Assert.Equal(4L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM daily.challenge_day_stats"));
        // Les trois premières photos gardent leur date : seule la nouvelle est postérieure.
        Assert.Equal(3L, await _game.Api.ScalarAsync<long>(
            "SELECT count(*) FROM daily.challenge_day_stats WHERE computed_at < (SELECT max(computed_at) FROM daily.challenge_day_stats)"));
    }

    [Fact]
    public async Task Tache_UnJourQuiEchoue_NEmpecheJamaisLesSuivants_PuisSeRetente()
    {
        foreach (var offset in new[] { -3, -4, -5 })
            await _game.App.AddChallengeAsync(Today.AddDays(offset), 1, 2, 3, 4, 5);
        // Le plus ancien jour ne peut pas être enregistré (une contrainte posée pour le test) : il passe toujours en premier.
        var oldest = await _game.ChallengeIdAsync(Today.AddDays(-5));
        await _game.Api.ExecuteAsync($"ALTER TABLE daily.challenge_day_stats ADD CONSTRAINT ck_test_refuse CHECK (challenge_id <> {oldest})");

        var failure = await Assert.ThrowsAsync<InSeconds.Api.Infrastructure.Jobs.JobFailedException>(() => RunJobAsync());

        // La tâche échoue (visible dans /jobs, Hangfire la retente), mais l'avant-veille et la veille de celle-ci sont figées.
        Assert.Equal("admin.close_day_failed", failure.Code);
        Assert.Equal(2L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM daily.challenge_day_stats"));
        Assert.Equal(0L, await _game.Api.ScalarAsync<long>($"SELECT count(*) FROM daily.challenge_day_stats WHERE challenge_id = {oldest}"));

        await _game.Api.ExecuteAsync("ALTER TABLE daily.challenge_day_stats DROP CONSTRAINT ck_test_refuse");
        var retry = await RunJobAsync();
        Assert.Equal(1, retry["closed"]);
        Assert.Equal(3L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM daily.challenge_day_stats"));
    }

    [Fact]
    public async Task Tache_RejoueeLeMemeJour_NeRefaitRien()
    {
        await SeedClosedDayAsync(Closable);
        await RunJobAsync();

        var second = await RunJobAsync();

        Assert.Equal(0, second["closed"]);
        Assert.Equal(1L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM daily.challenge_day_stats"));
    }

    [Fact]
    public async Task Tache_SansDefi_RienAFiger()
    {
        var report = await RunJobAsync();

        Assert.Equal(0, report["closed"]);
    }

    [Fact]
    public async Task Tache_EtRecalculAuMemeInstant_UneSeulePhoto()
    {
        await SeedClosedDayAsync(Closable);

        var recompute = _game.App.Admin().PostAsync($"/api/admin/daily/challenges/{Closable:yyyy-MM-dd}/stats/recompute", null, Ct);
        var job = RunJobAsync();
        await Task.WhenAll(recompute, job);

        Assert.Equal(HttpStatusCode.OK, (await recompute).StatusCode);
        Assert.Equal(1L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM daily.challenge_day_stats"));
    }

    [Fact]
    public async Task Photo_SupprimeeAvecLeDefi_PasDOrpheline()
    {
        await SeedClosedDayAsync(Closable);
        await RecomputeAsync(Closable);
        var challenge = await _game.ChallengeIdAsync(Closable);

        await _game.Api.ExecuteAsync($"DELETE FROM daily.answers; DELETE FROM daily.sessions; DELETE FROM daily.challenges WHERE id = {challenge}");

        Assert.Equal(0L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM daily.challenge_day_stats"));
    }

    // --- l'effacement d'un joueur (RGPD) ---

    [Fact]
    public async Task Effacement_AnonymiseLaLigneDuJoueurDansLesPhotos_SansRienRecalculer()
    {
        var older = Today.AddDays(-4);
        var (alice, bob, carol) = await SeedClosedDayAsync(Closable);
        await _game.App.AddChallengeAsync(older, 1, 2, 3, 4, 5);
        await _game.AddSessionAsync(alice, older, 1, Enumerable.Repeat((1m, true, true, false, 850), 5).ToArray());
        await RunJobAsync();
        var before = await StoredStatsAsync(Closable);
        var olderBefore = await StoredStatsAsync(older);

        await _game.ErasePlayerAsync(alice);

        var after = await StoredStatsAsync(Closable);
        var olderAfter = await StoredStatsAsync(older);
        // Le joueur n'apparaît plus nulle part, ni sous son identifiant ni dans le texte de la photo.
        Assert.DoesNotContain(after.Players, p => p.PlayerId == alice);
        Assert.DoesNotContain(olderAfter.Players, p => p.PlayerId == alice);
        Assert.Equal(0L, await _game.Api.ScalarAsync<long>($"SELECT count(*) FROM daily.challenge_day_stats WHERE payload::text LIKE '%{alice}%'"));
        // Sa ligne reste (statut, score, place) sous un identifiant neuf, différent d'un jour à l'autre ; les autres joueurs sont intacts.
        Assert.Equal(before.Players.Select(p => (p.Status, p.Score)), after.Players.Select(p => (p.Status, p.Score)));
        Assert.Equal([bob, carol], after.Players.Where(p => p.PlayerId == bob || p.PlayerId == carol).Select(p => p.PlayerId));
        var aliceRow = before.Players.ToList().FindIndex(p => p.PlayerId == alice);
        var newIds = new[] { after.Players[aliceRow].PlayerId, olderAfter.Players[0].PlayerId };
        Assert.NotEqual(Guid.Empty, newIds[0]);
        Assert.NotEqual(newIds[0], newIds[1]);
        Assert.DoesNotContain(newIds[0], new[] { alice, bob, carol });
        // Pas de recalcul : tout le reste de la photo est celui du jour.
        Assert.Equal(DayStatsJson.Write(before with { Players = after.Players }), DayStatsJson.Write(after));
        Assert.Equal(DayStatsJson.Write(olderBefore with { Players = olderAfter.Players }), DayStatsJson.Write(olderAfter));
    }

    [Fact]
    public async Task Effacement_DUnJoueurSansPhoto_NeToucheAucunePhoto()
    {
        await SeedClosedDayAsync(Closable);
        await RunJobAsync();
        var stranger = await _game.NewPlayerAsync("Zoe");
        var before = await _game.Api.ScalarAsync<string>("SELECT payload::text FROM daily.challenge_day_stats");

        await _game.ErasePlayerAsync(stranger.Id);

        Assert.Equal(before, await _game.Api.ScalarAsync<string>("SELECT payload::text FROM daily.challenge_day_stats"));
    }

    // --- le recalcul de tous les jours figés (admin) ---

    private const string RecomputeAllRoute = "/api/admin/daily/challenges/stats/recompute-all";

    private async Task<RecomputeAllDayStatsResponse> RecomputeAllAsync()
    {
        var response = await _game.App.Admin().PostAsync(RecomputeAllRoute, null, Ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<RecomputeAllDayStatsResponse>(Ct))!;
    }

    private async Task<DayStatsPayload> StoredStatsAsync(DateOnly day)
    {
        var challenge = await _game.ChallengeIdAsync(day);
        return DayStatsJson.Read((await _game.Api.ScalarAsync<string>($"SELECT payload::text FROM daily.challenge_day_stats WHERE challenge_id = {challenge}"))!)!;
    }

    [Fact]
    public async Task RecalculGlobal_RetireLaLigneAnonymeDUnJoueurEfface_SeulsLesJoursTerminesOntUnePhoto()
    {
        var older = Today.AddDays(-4);
        var (alice, _, _) = await SeedClosedDayAsync(Closable);
        await _game.App.AddChallengeAsync(older, 1, 2, 3, 4, 5);
        var dan = await _game.NewPlayerAsync("Dan");
        await _game.AddSessionAsync(dan.Id, older, 1, Enumerable.Repeat((1m, true, true, false, 850), 5).ToArray());
        await _game.AddSessionAsync(alice, older, 1, Enumerable.Repeat((1m, true, true, false, 850), 5).ToArray());
        await _game.App.AddChallengeAsync(Today.AddDays(-1), 6, 7, 8, 9, 10);
        await _game.App.AddChallengeAsync(Today, 11, 12, 13, 14, 15);
        await RunJobAsync();
        Assert.Contains((await StoredStatsAsync(Closable)).Players, p => p.PlayerId == alice);
        Assert.Contains((await StoredStatsAsync(older)).Players, p => p.PlayerId == alice);

        // L'effacement RGPD rend sa ligne anonyme sans recalculer : elle reste dans la photo, sous un autre identifiant.
        await _game.ErasePlayerAsync(alice);
        Assert.DoesNotContain((await StoredStatsAsync(Closable)).Players, p => p.PlayerId == alice);
        Assert.Equal(3, (await StoredStatsAsync(Closable)).Players.Count);

        var result = await RecomputeAllAsync();

        Assert.Equal(3, result.Recomputed);
        Assert.Empty(result.Failed);
        // Le recalcul global rejoint les lectures en direct : sa ligne anonyme a disparu.
        Assert.Equal(2, (await StoredStatsAsync(Closable)).Players.Count);
        Assert.Single((await StoredStatsAsync(older)).Players);
        Assert.Contains((await StoredStatsAsync(older)).Players, p => p.PlayerId == dan.Id);
        // Seuls les jours terminés pour de bon ont une photo : jamais le jour même (piège 18).
        Assert.Equal(3L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM daily.challenge_day_stats"));
    }

    [Fact]
    public async Task RecalculGlobal_FigeUnJourSansPhoto_EtSeRejoue()
    {
        await SeedClosedDayAsync(Closable);

        Assert.Equal(1, (await RecomputeAllAsync()).Recomputed);
        Assert.Equal(1, (await RecomputeAllAsync()).Recomputed);
        Assert.Equal(1L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM daily.challenge_day_stats"));
    }

    [Fact]
    public async Task RecalculGlobal_UnJourEnEchec_NEmpechePasLesAutres_EtEstRendu()
    {
        foreach (var offset in new[] { -3, -4, -5 })
            await _game.App.AddChallengeAsync(Today.AddDays(offset), 1, 2, 3, 4, 5);
        // Le plus ancien jour ne peut pas être enregistré (une contrainte posée pour le test) : il passe toujours en premier.
        var oldest = await _game.ChallengeIdAsync(Today.AddDays(-5));
        await _game.Api.ExecuteAsync($"ALTER TABLE daily.challenge_day_stats ADD CONSTRAINT ck_test_refuse CHECK (challenge_id <> {oldest})");

        var result = await RecomputeAllAsync();

        Assert.Equal(2, result.Recomputed);
        Assert.Equal([Today.AddDays(-5)], result.Failed);
        Assert.Equal(2L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM daily.challenge_day_stats"));
        Assert.Equal(0L, await _game.Api.ScalarAsync<long>($"SELECT count(*) FROM daily.challenge_day_stats WHERE challenge_id = {oldest}"));

        // Le verrou est rendu : on peut relancer, et le jour fautif se refait une fois la panne levée.
        await _game.Api.ExecuteAsync("ALTER TABLE daily.challenge_day_stats DROP CONSTRAINT ck_test_refuse");
        var retry = await RecomputeAllAsync();
        Assert.Equal((3, 0), (retry.Recomputed, retry.Failed.Count));
    }

    [Fact]
    public async Task RecalculGlobal_SeulLeJourMemeExiste_ZeroJour()
    {
        await _game.App.AddChallengeAsync(Today, 6, 7, 8, 9, 10);

        var result = await RecomputeAllAsync();

        Assert.Equal((0, 0), (result.Recomputed, result.Failed.Count));
        Assert.Equal(0L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM daily.challenge_day_stats"));
    }

    [Fact]
    public async Task RecalculGlobal_DejaEnCours_409RecomputeInProgress_PuisLeVerrouEstRendu()
    {
        await SeedClosedDayAsync(Closable);
        // Un autre recalcul global tient le verrou (une autre connexion, comme un autre onglet ou un autre conteneur).
        await using var scope = _game.Api.Services.CreateAsyncScope();
        var held = await scope.ServiceProvider.GetRequiredService<IDayStatsRecomputeLock>().TryAcquireAsync(Ct);
        Assert.NotNull(held);

        await GameAsserts.ProblemAsync(await _game.App.Admin().PostAsync(RecomputeAllRoute, null, Ct), HttpStatusCode.Conflict, "admin.recompute_in_progress");
        Assert.Equal(0L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM daily.challenge_day_stats"));

        await held.DisposeAsync();
        Assert.Equal(1, (await RecomputeAllAsync()).Recomputed);
        // Après un recalcul, le verrou est bien rendu.
        Assert.Equal(1, (await RecomputeAllAsync()).Recomputed);
    }

    [Fact]
    public async Task RecalculGlobal_VerrouRendu_MemeQuandUnJourEchoue()
    {
        await _game.App.AddChallengeAsync(Closable, 1, 2, 3, 4, 5);
        var challenge = await _game.ChallengeIdAsync(Closable);
        await _game.Api.ExecuteAsync($"ALTER TABLE daily.challenge_day_stats ADD CONSTRAINT ck_test_refuse CHECK (challenge_id <> {challenge})");

        Assert.Single((await RecomputeAllAsync()).Failed);

        await using var scope = _game.Api.Services.CreateAsyncScope();
        var again = await scope.ServiceProvider.GetRequiredService<IDayStatsRecomputeLock>().TryAcquireAsync(Ct);
        Assert.NotNull(again);
        await again.DisposeAsync();
    }

    [Fact]
    public async Task RecalculGlobal_ReserveAUnAdmin_401Et403()
    {
        await SeedClosedDayAsync(Closable);

        Assert.Equal(HttpStatusCode.Unauthorized, (await _game.Api.CreateClient().PostAsync(RecomputeAllRoute, null, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await _game.Api.CreateClient(TestUser.Player).PostAsync(RecomputeAllRoute, null, Ct)).StatusCode);
        Assert.Equal(0L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM daily.challenge_day_stats"));
    }

    [Fact]
    public async Task RecalculGlobal_EtTacheAuMemeInstant_UneSeulePhotoParJour()
    {
        await SeedClosedDayAsync(Closable);

        var all = _game.App.Admin().PostAsync(RecomputeAllRoute, null, Ct);
        var job = RunJobAsync();
        await Task.WhenAll(all, job);

        Assert.Equal(HttpStatusCode.OK, (await all).StatusCode);
        Assert.Equal(1L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM daily.challenge_day_stats"));
    }

    private static CancellationToken Ct => TestContext.Current.CancellationToken;
}
