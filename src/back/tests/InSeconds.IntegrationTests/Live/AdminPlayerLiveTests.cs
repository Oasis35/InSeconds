using System.Net;
using InSeconds.Api.Modules.Live.Application;
using InSeconds.IntegrationTests.Daily;

namespace InSeconds.IntegrationTests.Live;

/// <summary>Le live d'un joueur sur sa page dans l'admin : ses parties, son record, ses jours joués.</summary>
public class AdminPlayerLiveTests(PostgresFixture postgres) : IAsyncLifetime
{
    private GameApi _game = null!;
    private Gamer _lea = null!;

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    public async ValueTask InitializeAsync()
    {
        _game = await GameApi.CreateAsync(await postgres.CreateDatabaseAsync(), tracks: 0, settings: null);
        _lea = await _game.NewPlayerAsync("Léa");
    }

    public ValueTask DisposeAsync() => _game.DisposeAsync();

    private DateOnly Today => DateOnly.FromDateTime(_game.Time.GetUtcNow().UtcDateTime);

    private Task<AdminPlayerLiveResponse?> ReadAsync(Gamer player) => _game.App.Admin().GetFromJsonAsync<AdminPlayerLiveResponse>($"/api/admin/live/players/{player.Id}", Ct);

    private Task AddTripAsync(Gamer player, int daysAgo, int stops, int score, bool played = true) =>
        _game.Api.ExecuteAsync(
            $"""
             INSERT INTO live.answers (player_id, trip_id, artist_correct, title_correct, score, listened_seconds, answered, played_at)
             SELECT '{player.Id}', '{Guid.NewGuid()}', true, true, {score}, {(played ? "0.5" : "0")}, {played}, timestamptz '{Today.AddDays(-daysAgo):yyyy-MM-dd} 00:00:00+00' + n * interval '1 minute'
             FROM generate_series(0, {stops - 1}) n
             """);

    [Fact]
    public async Task SansPartie_ToutEstVide()
    {
        var live = (await ReadAsync(_lea))!;

        Assert.Equal((0, null, 0, 5), (live.Trips, live.Record, live.ActiveDays, live.StopsPerTrip));
        Assert.Empty(live.Games);
    }

    [Fact]
    public async Task SesParties_SonRecord_EtSesJours_JamaisCeuxDUnAutre()
    {
        var tom = await _game.NewPlayerAsync("Tom");
        await AddTripAsync(_lea, daysAgo: 0, stops: 2, score: 100);
        await AddTripAsync(_lea, daysAgo: 0, stops: 5, score: 200);
        await AddTripAsync(_lea, daysAgo: 6, stops: 5, score: 10);
        await AddTripAsync(_lea, daysAgo: 7, stops: 5, score: 20);
        await AddTripAsync(_lea, daysAgo: 29, stops: 5, score: 30);
        await AddTripAsync(_lea, daysAgo: 30, stops: 5, score: 40);
        // Monté à bord sans rien écouter : ni une partie, ni un jour joué.
        await AddTripAsync(_lea, daysAgo: 3, stops: 5, score: 0, played: false);
        await AddTripAsync(tom, daysAgo: 1, stops: 5, score: 900);
        await _game.Api.ExecuteAsync($"INSERT INTO live.records (player_id, score, set_at) VALUES ('{_lea.Id}', 1420, now())");

        var live = (await ReadAsync(_lea))!;

        Assert.Equal((6, 1420, 2), (live.Trips, live.Record, live.ActiveDays));
        (int, int)[] games = [(1000, 5), (200, 2), (50, 5), (100, 5), (150, 5)];
        Assert.Equal(games.Order(), live.Games.Select(g => (g.Score, g.Stops)).Order());
        Assert.Equal(live.Games.Select(g => g.StartedAt).OrderDescending(), live.Games.Select(g => g.StartedAt));
    }

    [Fact]
    public async Task InviteOuInconnu_404_EtUnJoueurNYAccedePas()
    {
        var guest = await _game.NewPlayerAsync();
        Assert.Equal(HttpStatusCode.NotFound, (await _game.App.Admin().GetAsync($"/api/admin/live/players/{guest.Id}", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _game.App.Admin().GetAsync($"/api/admin/live/players/{Guid.NewGuid()}", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await _lea.Client.GetAsync($"/api/admin/live/players/{_lea.Id}", Ct)).StatusCode);
    }
}
