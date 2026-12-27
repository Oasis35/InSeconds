using System.Net;
using InSeconds.Api.Modules.Players.Application;
using static InSeconds.IntegrationTests.Daily.DailyApi;

namespace InSeconds.IntegrationTests.Daily;

/// <summary>L'audience du tableau de bord de l'admin, servie par Players : invités, inscrits, actifs, sources d'arrivée et comptes créés.</summary>
public class AdminAudienceTests(PostgresFixture postgres) : IAsyncLifetime
{
    private const string Route = "/api/admin/players/audience";

    private GameApi _game = null!;

    public async ValueTask InitializeAsync() => _game = await GameApi.CreateAsync(await postgres.CreateDatabaseAsync());

    public ValueTask DisposeAsync() => _game.DisposeAsync();

    private async Task<AdminAudienceResponse> ReadAsync(string query = "")
    {
        var response = await _game.App.Admin().GetAsync(Route + query, Ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<AdminAudienceResponse>(Ct))!;
    }

    private static string Day(DateOnly day) => $"?date={day:yyyy-MM-dd}";

    [Fact]
    public async Task SourcesDArrivee_DuJourEtDesTrenteJours_LaPlusFrequenteDAbord()
    {
        var day = Today.AddDays(-2);
        (string Source, DateOnly Day)[] arrivals =
        [
            ("instagram", day), ("instagram", day), ("share", day), ("direct", Today), ("instagram", Today.AddDays(-29)),
            // Hors de la fenêtre de 30 jours.
            ("share", Today.AddDays(-30)),
        ];
        foreach (var (source, created) in arrivals)
        {
            var player = await _game.NewPlayerAsync();
            await _game.Api.ExecuteAsync(
                $"UPDATE players.players SET acquisition_source = '{source}', created_at = '{created:yyyy-MM-dd} 12:00:00+00' WHERE id = '{player.Id}'");
        }

        // Un joueur d'avant la source notée n'y figure pas.
        var old = await _game.NewPlayerAsync();
        await _game.Api.ExecuteAsync($"UPDATE players.players SET acquisition_source = NULL, created_at = '{day:yyyy-MM-dd} 12:00:00+00' WHERE id = '{old.Id}'");

        var audience = await ReadAsync(Day(day));

        Assert.Equal([new("instagram", 2), new("share", 1)], audience.DayArrivals);
        Assert.Equal([new("instagram", 3), new("direct", 1), new("share", 1)], audience.Arrivals);
    }

    [Fact]
    public async Task JoueursDuJour_ChacunCompteUneFois_EtDansChaqueModeQuIlAJoue()
    {
        var lea = await _game.NewPlayerAsync("Léa");
        var tom = await _game.NewPlayerAsync();
        (await lea.Client.PostAsync("/api/daily/sessions", null, Ct)).EnsureSuccessStatusCode();
        foreach (var player in new[] { lea, tom })
            await _game.Api.ExecuteAsync(
                $"INSERT INTO live.answers (player_id, trip_id, artist_correct, title_correct, score, listened_seconds, answered, played_at) VALUES ('{player.Id}', gen_random_uuid(), true, true, 1, 0.5, true, '{Today:yyyy-MM-dd} 12:00:00+00')");

        var day = (await ReadAsync()).DayPlayers;

        Assert.Equal(2, day.Players);
        Assert.Equal(new Dictionary<string, int> { ["daily"] = 1, ["playlists"] = 0, ["live"] = 2 }, day.Modes.ToDictionary(m => m.Mode, m => m.Players));
        Assert.Equal(0, (await ReadAsync(Day(Today.AddDays(-1)))).DayPlayers.Players);
    }

    [Fact]
    public async Task JoueursDUnJourCompte_LeChiffreDeLaNuitReste_MemeUneFoisLesPartiesPurgees()
    {
        var day = Today.AddDays(-200);
        await _game.Api.ExecuteAsync(
            $"INSERT INTO players.day_activity (date, players) VALUES ('{day:yyyy-MM-dd}', 9); INSERT INTO live.day_stats (date, players, trips, answers) VALUES ('{day:yyyy-MM-dd}', 4, 6, 20); INSERT INTO playlists.day_stats (date, challenges_created, sessions_started, sessions_finished, players) VALUES ('{day:yyyy-MM-dd}', 1, 8, 7, 5)");

        var players = (await ReadAsync(Day(day))).DayPlayers;

        Assert.Equal(9, players.Players);
        Assert.Equal(new Dictionary<string, int> { ["daily"] = 0, ["playlists"] = 5, ["live"] = 4 }, players.Modes.ToDictionary(m => m.Mode, m => m.Players));
    }

    [Fact]
    public async Task JoueursDuDefi_UnJourFige_GardeSaPhoto_MemeUnJoueurEfface()
    {
        var day = Today.AddDays(-2);
        await _game.App.AddChallengeAsync(day, 1, 2, 3, 4, 5);
        var reste = await _game.NewPlayerAsync();
        var efface = await _game.NewPlayerAsync();
        await _game.AddSessionAsync(reste.Id, day, 1);
        await _game.AddSessionAsync(efface.Id, day, 2);
        (await _game.App.Admin().PostAsync($"/api/admin/daily/challenges/{day:yyyy-MM-dd}/stats/recompute", null, Ct)).EnsureSuccessStatusCode();
        await _game.Api.ExecuteAsync($"DELETE FROM daily.sessions WHERE player_id = '{efface.Id}'");

        Assert.Equal(2, (await ReadAsync(Day(day))).DayPlayers.Modes.Single(m => m.Mode == "daily").Players);
    }

    [Fact]
    public async Task ComptesCrees_LesComptesOuvertsCeJourLa_EnUtc()
    {
        var day = Today.AddDays(-1);
        var matin = await _game.NewPlayerAsync("Matin");
        var soir = await _game.NewPlayerAsync("Soir");
        var veille = await _game.NewPlayerAsync("Veille");
        var lendemain = await _game.NewPlayerAsync("Lendemain");
        await SetLinkedAtAsync(matin.Id, $"{day:yyyy-MM-dd} 00:00:00+00");
        await SetLinkedAtAsync(soir.Id, $"{day:yyyy-MM-dd} 23:59:59+00");
        await SetLinkedAtAsync(veille.Id, $"{day.AddDays(-1):yyyy-MM-dd} 23:59:59+00");
        await SetLinkedAtAsync(lendemain.Id, $"{Today:yyyy-MM-dd} 00:00:00+00");

        Assert.Equal(2, (await ReadAsync(Day(day))).AccountsCreatedOnDay);
    }

    [Fact]
    public async Task Joueurs_InvitesComptesEtActifs_LesSupprimesNeComptentPas()
    {
        var now = Start;
        var guestRecent = await _game.NewPlayerAsync();
        var guestOld = await _game.NewPlayerAsync();
        var accountRecent = await _game.NewPlayerAsync("Recent");
        var accountMonth = await _game.NewPlayerAsync("Month");
        await _game.NewPlayerAsync("Never");
        var deleted = await _game.NewPlayerAsync("Gone");
        await SetLastSeenAsync(guestRecent.Id, now.AddDays(-1));
        await SetLastSeenAsync(guestOld.Id, now.AddDays(-90));
        await SetLastSeenAsync(accountRecent.Id, now.AddDays(-6));
        await SetLastSeenAsync(accountMonth.Id, now.AddDays(-20));
        await SetLastSeenAsync(deleted.Id, now);
        await _game.ErasePlayerAsync(deleted.Id);

        var breakdown = (await ReadAsync()).Breakdown;

        // Actifs sur 7 jours : l'invité d'hier et le compte d'il y a 6 jours ; sur 30 jours : plus le compte d'il y a 20 jours.
        Assert.Equal((2, 3, 2, 3), (breakdown.TotalGuests, breakdown.TotalRegistered, breakdown.ActiveLast7Days, breakdown.ActiveLast30Days));
    }

    [Fact]
    public async Task SansDefiNiJoueur_LAudienceSeLitQuandMeme()
    {
        var audience = await ReadAsync();

        Assert.Equal((0, 0), (audience.Breakdown.TotalGuests, audience.Breakdown.TotalRegistered));
        Assert.Empty(audience.Arrivals);
        Assert.Empty(audience.DayArrivals);
    }

    [Fact]
    public async Task DateInvalide_400_CodeStable()
    {
        await GameAsserts.ProblemAsync(await _game.App.Admin().GetAsync(Route + "?date=hier", Ct), HttpStatusCode.BadRequest, "players.invalid_date");
        await GameAsserts.ProblemAsync(await _game.App.Admin().GetAsync(Route + "?date=2026-9-1", Ct), HttpStatusCode.BadRequest, "players.invalid_date");
    }

    [Fact]
    public async Task ReserveAUnAdmin_401Et403()
    {
        Assert.Equal(HttpStatusCode.Unauthorized, (await _game.Api.CreateClient().GetAsync(Route, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await _game.Api.CreateClient(TestUser.Player).GetAsync(Route, Ct)).StatusCode);
    }

    private Task SetLastSeenAsync(Guid playerId, DateTimeOffset at) =>
        _game.Api.ExecuteAsync($"UPDATE players.players SET last_seen_at = '{at:yyyy-MM-dd HH:mm:ss}+00' WHERE id = '{playerId}'");

    private Task SetLinkedAtAsync(Guid playerId, string at) =>
        _game.Api.ExecuteAsync($"UPDATE players.accounts SET linked_at = '{at}' WHERE player_id = '{playerId}'");

    private static CancellationToken Ct => TestContext.Current.CancellationToken;
}
