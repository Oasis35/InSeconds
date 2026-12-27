using System.Net;
using InSeconds.Api.Modules.Players.Application;
using static InSeconds.IntegrationTests.Daily.DailyApi;

namespace InSeconds.IntegrationTests.Daily;

/// <summary>La page Audience de l'admin : les trois chiffres, les semaines et les arrivées par source (le calcul fin : <c>AudienceReportTests</c>).</summary>
public class AdminAudienceStatsTests(PostgresFixture postgres) : IAsyncLifetime
{
    private const string Route = "/api/admin/players/audience/stats";

    private GameApi _game = null!;

    public async ValueTask InitializeAsync() => _game = await GameApi.CreateAsync(await postgres.CreateDatabaseAsync());

    public ValueTask DisposeAsync() => _game.DisposeAsync();

    private async Task<StatsResponse> ReadAsync(string query = "")
    {
        var response = await _game.App.Admin().GetAsync(Route + query, Ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<StatsResponse>(Ct))!;
    }

    private async Task<Gamer> NewArrivalAsync(DateOnly created, string? source)
    {
        var player = await _game.NewPlayerAsync();
        await _game.Api.ExecuteAsync(
            $"UPDATE players.players SET acquisition_source = {(source is null ? "NULL" : $"'{source}'")}, "
            + $"created_at = '{created:yyyy-MM-dd} 12:00:00+00' WHERE id = '{player.Id}'");
        return player;
    }

    [Theory]
    [InlineData("?days=0")]
    [InlineData("?days=15")]
    [InlineData("?days=365")]
    public async Task PeriodeInconnue_400(string query)
    {
        var response = await _game.App.Admin().GetAsync(Route + query, Ct);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("admin.invalid_period", await response.Content.ReadAsStringAsync(Ct));
    }

    [Fact]
    public async Task ModeInconnu_400()
    {
        var response = await _game.App.Admin().GetAsync(Route + "?mode=runs", Ct);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("admin.invalid_mode", await response.Content.ReadAsStringAsync(Ct));
    }

    private Task PlayLiveAsync(Gamer player, DateOnly day) => _game.Api.ExecuteAsync(
        $"INSERT INTO live.answers (player_id, trip_id, artist_correct, title_correct, score, listened_seconds, answered, played_at) VALUES ('{player.Id}', gen_random_uuid(), true, true, 1, 0.5, true, '{day:yyyy-MM-dd} 12:00:00+00')");

    [Fact]
    public async Task TousLesModes_UnJoueurCompteUneFoisParJour_EtUnHabitueJoueQuatreJoursQuelQueSoitLeMode()
    {
        for (var back = 4; back >= 1; back--)
            await _game.App.AddChallengeAsync(Today.AddDays(-back), 1, 2, 3, 4, 5);
        var alice = await _game.NewPlayerAsync("Alice");
        // Deux jours au Défi, trois au Live, dont un en commun : quatre jours différents.
        foreach (var back in new[] { 4, 3 })
            await _game.AddSessionAsync(alice.Id, Today.AddDays(-back), 1, (1m, true, true, false, 850));
        foreach (var back in new[] { 3, 2, 1 })
            await PlayLiveAsync(alice, Today.AddDays(-back));

        Assert.Equal(new StatsFiguresResponse(1, 1, 0, 0), (await ReadAsync("?days=7")).Current);
        Assert.Equal(new StatsFiguresResponse(0.5, 0, 0, 0), (await ReadAsync("?days=7&mode=daily")).Current);
        Assert.Equal(new StatsFiguresResponse(1, 0, 0, 0), (await ReadAsync("?days=7&mode=live")).Current);
        Assert.Equal(0, (await ReadAsync("?days=7&mode=playlists")).Current.PlayersPerDay);
        // Au Live, elle est nouvelle ; tous modes, elle est déjà une habituée.
        Assert.Equal(1, (await ReadAsync("?days=7&mode=live")).Weeks[^1].Newcomers);
        Assert.Equal(new StatsWeekResponse(Today.AddDays(-7), 1, 0, 0), (await ReadAsync("?days=7")).Weeks[^1]);
    }

    [Fact]
    public async Task ArriveesDUnMode_CellesDeQuiYAJoueLeJourMeme_LeDefiLesPrendToutes()
    {
        var day = Today.AddDays(-3);
        await _game.App.AddChallengeAsync(day, 1, 2, 3, 4, 5);
        var live = await NewArrivalAsync(day, "instagram");
        await NewArrivalAsync(day, "share");
        await PlayLiveAsync(live, day);
        await PlayLiveAsync(live, day.AddDays(1));

        Assert.Equal([new StatsCohortResponse("instagram", 1, 1, 1, 0, 0)], (await ReadAsync("?mode=live")).Sources);
        Assert.Equal(2, (await ReadAsync("?mode=daily")).Sources.Sum(s => s.New));
        Assert.Equal(2, (await ReadAsync()).Sources.Sum(s => s.New));
    }

    [Fact]
    public async Task QuatreVingtDixJours_SeulLeDefiSeCompare_LesAutresModesPurgentLeursParties()
    {
        await _game.App.AddChallengeAsync(Today.AddDays(-200), 1, 2, 3, 4, 5);

        Assert.NotNull((await ReadAsync("?days=90&mode=daily")).Previous);
        Assert.Null((await ReadAsync("?days=90")).Previous);
        Assert.NotNull((await ReadAsync("?days=30")).Previous);
    }

    [Fact]
    public async Task SansParametre_TrenteJours()
    {
        Assert.Equal(30, (await ReadAsync()).Days);
        Assert.Equal(7, (await ReadAsync("?days=7")).Days);
    }

    [Fact]
    public async Task SansAdmin_Refuse()
    {
        var player = await _game.NewPlayerAsync("Alice");

        var response = await player.Client.GetAsync(Route, Ct);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task ChiffresEtSemaines_DepuisLesParties_ToutStatut_SansAujourdhui()
    {
        for (var back = 4; back >= 0; back--)
            await _game.App.AddChallengeAsync(Today.AddDays(-back), 1, 2, 3, 4, 5);
        var alice = await _game.NewPlayerAsync("Alice");
        var bob = await _game.NewPlayerAsync("Bob");
        for (var back = 4; back >= 1; back--)
            await _game.AddSessionAsync(alice.Id, Today.AddDays(-back), 1, (1m, true, true, false, 850));
        await _game.AddSessionAsync(bob.Id, Today.AddDays(-1), 2, (1m, true, false, false, 425));
        await _game.AddSessionAsync(bob.Id, Today, 1, (1m, true, true, false, 850));

        var stats = await ReadAsync("?days=7");

        // 5 parties sur les 4 jours terminés depuis le premier défi (aujourd'hui n'y est pas) : 1,25, arrondi à 1,3. Alice a joué 4 jours sur 7.
        Assert.Equal(new StatsFiguresResponse(1.3, 1, 0, 0), stats.Current);
        // Le jeu n'existait pas sept jours plus tôt : rien à comparer.
        Assert.Null(stats.Previous);
        // Alice est déjà une habituée (le même compte que le chiffre), Bob un nouveau.
        Assert.Equal([new StatsWeekResponse(Today.AddDays(-7), 1, 0, 1)], stats.Weeks);
    }

    [Fact]
    public async Task PremierePartie_JugeeSurToutesLesParties_MemeAvantLaPeriodeLue()
    {
        await _game.App.AddChallengeAsync(Today.AddDays(-60), 1, 2, 3, 4, 5);
        await _game.App.AddChallengeAsync(Today.AddDays(-1), 1, 2, 3, 4, 5);
        var alice = await _game.NewPlayerAsync("Alice");
        await _game.AddSessionAsync(alice.Id, Today.AddDays(-60), 1, (1m, true, true, false, 850));
        await _game.AddSessionAsync(alice.Id, Today.AddDays(-1), 1, (1m, true, true, false, 850));

        var stats = await ReadAsync("?days=7");

        Assert.Equal(new StatsWeekResponse(Today.AddDays(-7), 0, 1, 0), stats.Weeks[^1]);
        Assert.NotNull(stats.Previous);
    }

    [Fact]
    public async Task Sources_RegroupeesEtRetours_LesSansSourceAPart()
    {
        var day = Today.AddDays(-3);
        await _game.App.AddChallengeAsync(day, 1, 2, 3, 4, 5);
        await _game.App.AddChallengeAsync(day.AddDays(1), 1, 2, 3, 4, 5);
        var returned = await NewArrivalAsync(day, "instagram");
        await NewArrivalAsync(day, "l.instagram.com");
        await NewArrivalAsync(day, null);
        await _game.AddSessionAsync(returned.Id, day, 1, (1m, true, true, false, 850));
        await _game.AddSessionAsync(returned.Id, day.AddDays(1), 1, (1m, true, true, false, 850));

        var stats = await ReadAsync();

        Assert.Equal([new StatsCohortResponse("instagram", 2, 2, 1, 0, 0), new StatsCohortResponse("unknown", 1, 1, 0, 0, 0)], stats.Sources);
    }

    [Fact]
    public async Task SansDefi_ToutAZero()
    {
        var stats = await ReadAsync();

        Assert.Equal(new StatsFiguresResponse(0, 0, 0, 0), stats.Current);
        Assert.Null(stats.Previous);
        Assert.Empty(stats.Weeks);
        Assert.Empty(stats.Sources);
    }

    [Fact]
    public async Task JoueurEfface_NeFigurePlusNullePart()
    {
        var yesterday = Today.AddDays(-1);
        await _game.App.AddChallengeAsync(yesterday, 1, 2, 3, 4, 5);
        var alice = await NewArrivalAsync(yesterday, "share");
        await _game.AddSessionAsync(alice.Id, yesterday, 1, (1m, true, true, false, 850));
        Assert.Single((await ReadAsync()).Sources);

        await _game.ErasePlayerAsync(alice.Id);
        var stats = await ReadAsync();

        Assert.Equal(0, stats.Current.PlayersPerDay);
        Assert.Equal([new StatsWeekResponse(Today.AddDays(-7), 0, 0, 0)], stats.Weeks);
        Assert.Empty(stats.Sources);
    }
}
