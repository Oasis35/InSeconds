using System.Net;
using System.Net.Http.Json;
using InSeconds.Api.Modules.Daily.Application;
using static InSeconds.IntegrationTests.Daily.DailyApi;

namespace InSeconds.IntegrationTests.Daily;

/// <summary>Le tableau de bord de l'admin : activité, joueurs, jours disponibles et chiffres d'un jour.</summary>
public class AdminDashboardTests(PostgresFixture postgres) : IAsyncLifetime
{
    private const string Route = "/api/admin/daily/dashboard";

    private GameApi _game = null!;

    public async ValueTask InitializeAsync() => _game = await GameApi.CreateAsync(await postgres.CreateDatabaseAsync());

    public ValueTask DisposeAsync() => _game.DisposeAsync();

    private async Task<DashboardResponse> ReadAsync(string query = "")
    {
        var response = await _game.App.Admin().GetAsync(Route + query, Ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<DashboardResponse>(Ct))!;
    }

    private static string Day(DateOnly day) => $"?date={day:yyyy-MM-dd}";

    [Fact]
    public async Task Activite_TrenteJoursJusquAAujourdhui_LesJoursSansPartieAZero()
    {
        await _game.App.AddChallengeAsync(Today, 1, 2, 3, 4, 5);
        await _game.App.AddChallengeAsync(Today.AddDays(-3), 1, 2, 3, 4, 5);
        var alice = await _game.NewPlayerAsync("Alice");
        var bob = await _game.NewPlayerAsync("Bob");
        await _game.AddSessionAsync(alice.Id, Today, 1, (1m, true, true, false, 850));
        await _game.AddSessionAsync(bob.Id, Today, 1, (1m, true, true, false, 850));
        await _game.AddSessionAsync(alice.Id, Today.AddDays(-3), 1, (1m, true, true, false, 850));
        // Une partie abandonnée n'est pas de l'activité terminée.
        await _game.AddSessionAsync(bob.Id, Today.AddDays(-3), 2, (1m, true, true, false, 850));

        var dashboard = await ReadAsync();

        Assert.Equal(30, dashboard.DailyActivity.Count);
        Assert.Equal((Today.AddDays(-29), Today), (dashboard.DailyActivity[0].Date, dashboard.DailyActivity[^1].Date));
        Assert.Equal(2, dashboard.DailyActivity.Single(d => d.Date == Today).PlayerCount);
        Assert.Equal(1, dashboard.DailyActivity.Single(d => d.Date == Today.AddDays(-3)).PlayerCount);
        Assert.Equal(1 + 2, dashboard.DailyActivity.Sum(d => d.PlayerCount));
    }

    [Fact]
    public async Task UnJourAvantLaFenetre_NeComptePasDansLActivite_MaisResteDisponible()
    {
        await _game.App.AddChallengeAsync(Today.AddDays(-40), 1, 2, 3, 4, 5);
        var alice = await _game.NewPlayerAsync("Alice");
        await _game.AddSessionAsync(alice.Id, Today.AddDays(-40), 1, (1m, true, true, false, 850));

        var dashboard = await ReadAsync();

        Assert.Equal(0, dashboard.DailyActivity.Sum(d => d.PlayerCount));
        Assert.Equal([Today.AddDays(-40)], dashboard.AvailableDates);
    }

    [Fact]
    public async Task JoursDisponibles_LesJoursQuiOntUnDefi_DuPlusRecentAuPlusAncien()
    {
        await _game.App.AddChallengeAsync(Today.AddDays(-2), 1, 2, 3, 4, 5);
        await _game.App.AddChallengeAsync(Today, 1, 2, 3, 4, 5);
        await _game.App.AddChallengeAsync(Today.AddDays(-9), 1, 2, 3, 4, 5);

        Assert.Equal([Today, Today.AddDays(-2), Today.AddDays(-9)], (await ReadAsync()).AvailableDates);
    }

    [Fact]
    public async Task ChiffresDuJour_ParDefautAujourdhui_TerminesAbandonsExpiresEnCours()
    {
        await _game.App.AddChallengeAsync(Today, 1, 2, 3, 4, 5);
        var players = new[] { await _game.NewPlayerAsync("Anna"), await _game.NewPlayerAsync("Bert"), await _game.NewPlayerAsync("Cleo"), await _game.NewPlayerAsync("Dora") };
        await _game.AddSessionAsync(players[0].Id, Today, 1, (1m, true, true, false, 1000));
        await _game.AddSessionAsync(players[1].Id, Today, 2, (1m, true, true, false, 500));
        await _game.AddSessionAsync(players[2].Id, Today, 3, (1m, true, true, false, 500));
        await _game.AddSessionAsync(players[3].Id, Today, 0, (1m, true, true, false, 500));

        var kpis = (await ReadAsync()).SelectedDayKpis!;

        Assert.Equal(Today, kpis.Date);
        Assert.Equal((1, 1, 1, 1, 4, 25.0, 1000.0), (kpis.CompletedCount, kpis.AbandonedCount, kpis.ExpiredCount, kpis.PendingCount, kpis.TotalSessions, kpis.CompletionRate, kpis.MedianScore));
    }

    [Fact]
    public async Task ChiffresDUnJourPasse_LesPartiesEnCoursSontDesExpirees()
    {
        var day = Today.AddDays(-4);
        await _game.App.AddChallengeAsync(day, 1, 2, 3, 4, 5);
        var alice = await _game.NewPlayerAsync("Alice");
        var bob = await _game.NewPlayerAsync("Bob");
        await _game.AddSessionAsync(alice.Id, day, 1, (1m, true, true, false, 850));
        await _game.AddSessionAsync(bob.Id, day, 0, (1m, true, true, false, 850));

        var kpis = (await ReadAsync(Day(day))).SelectedDayKpis!;

        Assert.Equal((1, 0, 1, 0, 2, 50.0), (kpis.CompletedCount, kpis.AbandonedCount, kpis.ExpiredCount, kpis.PendingCount, kpis.TotalSessions, kpis.CompletionRate));
    }

    [Fact]
    public async Task Nouveaux_LesJoueursDontCEstLaPremierePartieDuJeuDuJour()
    {
        var day = Today.AddDays(-1);
        await _game.App.AddChallengeAsync(day.AddDays(-5), 1, 2, 3, 4, 5);
        await _game.App.AddChallengeAsync(day, 1, 2, 3, 4, 5);
        await _game.App.AddChallengeAsync(Today, 1, 2, 3, 4, 5);
        var habitue = await _game.NewPlayerAsync("Habitue");
        var nouveau = await _game.NewPlayerAsync();
        var abandon = await _game.NewPlayerAsync();
        await _game.AddSessionAsync(habitue.Id, day.AddDays(-5), 1, (1m, true, true, false, 850));
        await _game.AddSessionAsync(habitue.Id, day, 1, (1m, true, true, false, 850));
        await _game.AddSessionAsync(nouveau.Id, day, 1, (1m, true, true, false, 850));
        // Une première partie abandonnée compte aussi : le joueur est arrivé ce jour-là.
        await _game.AddSessionAsync(abandon.Id, day, 2, (1m, true, true, false, 850));
        // Rejouer le lendemain ne refait pas de lui un nouveau joueur.
        await _game.AddSessionAsync(nouveau.Id, Today, 1, (1m, true, true, false, 850));

        Assert.Equal(2, (await ReadAsync(Day(day))).SelectedDayKpis!.NewPlayersCount);
        Assert.Equal(0, (await ReadAsync()).SelectedDayKpis!.NewPlayersCount);
    }

    [Fact]
    public async Task ParmiCeuxQuiOntFini_LesNouveauxSontCeuxDontCEstLaPremierePartie()
    {
        var day = Today.AddDays(-1);
        await _game.App.AddChallengeAsync(day.AddDays(-5), 1, 2, 3, 4, 5);
        await _game.App.AddChallengeAsync(day, 1, 2, 3, 4, 5);
        var habitue = await _game.NewPlayerAsync("Habitue");
        var nouveau = await _game.NewPlayerAsync();
        var abandon = await _game.NewPlayerAsync();
        await _game.AddSessionAsync(habitue.Id, day.AddDays(-5), 2, (1m, true, true, false, 850));
        await _game.AddSessionAsync(habitue.Id, day, 1, (1m, true, true, false, 850));
        await _game.AddSessionAsync(nouveau.Id, day, 1, (1m, true, true, false, 850));
        // Un nouveau qui abandonne n'a pas fini : il n'est ni l'un ni l'autre.
        await _game.AddSessionAsync(abandon.Id, day, 2, (1m, true, true, false, 850));

        var kpis = (await ReadAsync(Day(day))).SelectedDayKpis!;

        // 2 parties terminées : 1 nouveau, donc 1 habitué (sa première partie, abandonnée, compte quand même).
        Assert.Equal((2, 1), (kpis.CompletedCount, kpis.FirstTimeFinishersCount));
    }

    [Fact]
    public async Task UnJourSansDefi_PasDeChiffres_200()
    {
        await _game.App.AddChallengeAsync(Today, 1, 2, 3, 4, 5);

        Assert.Null((await ReadAsync(Day(Today.AddDays(-1)))).SelectedDayKpis);
    }

    [Fact]
    public async Task SansDefiDuTout_LeTableauDeBordSeLitQuandMeme()
    {
        var dashboard = await ReadAsync();

        Assert.Null(dashboard.SelectedDayKpis);
        Assert.Empty(dashboard.AvailableDates);
        Assert.Equal(30, dashboard.DailyActivity.Count);
    }

    [Fact]
    public async Task UnJoueurSupprime_DisparaitDeLActiviteEtDesChiffres()
    {
        await _game.App.AddChallengeAsync(Today, 1, 2, 3, 4, 5);
        var alice = await _game.NewPlayerAsync("Alice");
        var bob = await _game.NewPlayerAsync("Bob");
        await _game.AddSessionAsync(alice.Id, Today, 1, (1m, true, true, false, 850));
        await _game.AddSessionAsync(bob.Id, Today, 1, (1m, true, true, false, 850));
        await _game.ErasePlayerAsync(bob.Id);

        var dashboard = await ReadAsync();

        Assert.Equal(1, dashboard.DailyActivity.Single(d => d.Date == Today).PlayerCount);
        Assert.Equal(1, dashboard.SelectedDayKpis!.TotalSessions);
    }

    [Fact]
    public async Task DateInvalide_400_CodeStable()
    {
        await GameAsserts.ProblemAsync(await _game.App.Admin().GetAsync(Route + "?date=hier", Ct), HttpStatusCode.BadRequest, "admin.invalid_date");
        await GameAsserts.ProblemAsync(await _game.App.Admin().GetAsync(Route + "?date=2026-9-1", Ct), HttpStatusCode.BadRequest, "admin.invalid_date");
    }

    [Fact]
    public async Task ReserveAUnAdmin_401Et403()
    {
        Assert.Equal(HttpStatusCode.Unauthorized, (await _game.Api.CreateClient().GetAsync(Route, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await _game.Api.CreateClient(TestUser.Player).GetAsync(Route, Ct)).StatusCode);
    }

    private static CancellationToken Ct => TestContext.Current.CancellationToken;
}
