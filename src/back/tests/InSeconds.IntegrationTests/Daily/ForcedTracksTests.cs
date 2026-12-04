using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using InSeconds.Api.Modules.Daily.Application;
using static InSeconds.IntegrationTests.Daily.DailyApi;

namespace InSeconds.IntegrationTests.Daily;

/// <summary>
/// Imposer des morceaux au défi de demain (admin) : seuls les tirables demain (jouables, hors cooldown), jamais plus qu'un défi n'en compte, rien
/// une fois demain tiré ; un imposé devenu inéligible avant minuit est remplacé par le tirage, le défi ne tombe pas.
/// </summary>
public class ForcedTracksTests(PostgresFixture postgres) : IAsyncLifetime
{
    private const string Route = "/api/admin/daily/forced-tracks";

    private static readonly DateOnly Tomorrow = Today.AddDays(1);

    private GameApi _game = null!;

    public async ValueTask InitializeAsync() => _game = await GameApi.CreateAsync(await postgres.CreateDatabaseAsync());

    public ValueTask DisposeAsync() => _game.DisposeAsync();

    private Task<HttpResponseMessage> PutAsync(params int[] ids) => _game.App.Admin().PutAsJsonAsync(Route, new SetForcedTracks(ids), Ct);

    private async Task<ForcedTracksResponse> StateAsync() => (await _game.App.Admin().GetFromJsonAsync<ForcedTracksResponse>(Route, Ct))!;

    private static async Task<string?> CodeAsync(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<JsonElement>(Ct)).GetProperty("code").GetString();

    [Fact]
    public async Task Imposer_Tirables_SontRendus_PuisDansLeDefiDeDemain()
    {
        var response = await PutAsync(7, 21);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var state = await StateAsync();
        Assert.Equal(Tomorrow, state.Date);
        Assert.Equal(5, state.Required);
        Assert.False(state.Generated);
        Assert.Equal([7, 21], state.TrackIds);

        await _game.GenerateAsync(Tomorrow);

        var tracks = await _game.App.TracksOfAsync(Tomorrow);
        Assert.Equal(5, tracks.Count);
        Assert.Contains(7, tracks);
        Assert.Contains(21, tracks);
    }

    [Fact]
    public async Task Imposer_RemplaceLesPrecedents_ListeVideLesEfface()
    {
        await PutAsync(7, 21);
        await PutAsync(30);
        Assert.Equal([30], (await StateAsync()).TrackIds);

        var response = await PutAsync();

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Empty((await StateAsync()).TrackIds);
    }

    [Fact]
    public async Task Imposer_MorceauEnCooldown_409_RienNEstEcrit()
    {
        // 40 morceaux, 75 %, 5 par défi : 6 jours de cooldown. Les morceaux du défi du jour ne sont pas tirables demain.
        await _game.App.AddChallengeAsync(Today, 1, 2, 3, 4, 5);

        var response = await PutAsync(7, 3);

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal("daily.forced_track_unavailable", await CodeAsync(response));
        Assert.Empty((await StateAsync()).TrackIds);
    }

    [Fact]
    public async Task Imposer_MorceauDesactiveSansExtraitOuInconnu_409()
    {
        await _game.App.AddTracksAsync(1, 100, previewStatus: 1, disabled: true);
        await _game.App.AddTracksAsync(1, 101, previewStatus: 2);

        foreach (var id in new[] { 100, 101, 9999 })
        {
            var response = await PutAsync(id);
            Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
            Assert.Equal("daily.forced_track_unavailable", await CodeAsync(response));
        }
    }

    [Fact]
    public async Task Imposer_PlusQueLeNombreDuDefi_400()
    {
        var response = await PutAsync(1, 2, 3, 4, 5, 6);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("daily.forced_tracks_too_many", await CodeAsync(response));
    }

    [Fact]
    public async Task Imposer_UnMemeMorceauDeuxFois_ComptePourUn()
    {
        var response = await PutAsync(7, 7, 7);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal([7], (await StateAsync()).TrackIds);
    }

    [Fact]
    public async Task Imposer_DefiDeDemainDejaTire_409_ClosedEtRienNeChange()
    {
        await _game.GenerateAsync(Tomorrow);
        var before = await _game.App.TracksOfAsync(Tomorrow);

        var response = await PutAsync(7);

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal("daily.forced_tracks_closed", await CodeAsync(response));
        Assert.Equal(before, await _game.App.TracksOfAsync(Tomorrow));
        var state = await StateAsync();
        Assert.True(state.Generated);
        Assert.Empty(state.TrackIds);
    }

    [Fact]
    public async Task Piege_UnImposeDevenuInegibleAvantMinuit_EstRemplace_LeDefiSeGenere_EtLAdminLeVoit()
    {
        await PutAsync(7, 21);
        await _game.Api.ExecuteAsync("UPDATE catalogue.tracks SET disabled_at = now() WHERE id = 7");

        var result = await _game.App.GenerateAsync(Tomorrow);

        Assert.Equal(5, result.TrackCount);
        var tracks = await _game.App.TracksOfAsync(Tomorrow);
        Assert.DoesNotContain(7, tracks);
        Assert.Contains(21, tracks);

        // Minuit passé : « demain » est devenu « aujourd'hui », l'imposé perdu se lit.
        _game.Time.Advance(TimeSpan.FromDays(1));
        var state = await StateAsync();
        Assert.Equal(1, state.ReplacedToday);
    }

    [Fact]
    public async Task Generation_PurgeLesImposesDesJoursPasses()
    {
        await PutAsync(7);

        await _game.GenerateAsync(Tomorrow.AddDays(1));

        Assert.Equal(0L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM daily.forced_tracks"));
    }

    [Fact]
    public async Task DefiDeDemain_ComptePrendEnCompteLesImposes()
    {
        await PutAsync(7, 21);

        var next = await _game.App.Admin().GetFromJsonAsync<NextChallengeResponse>("/api/admin/daily/next-challenge", Ct);

        Assert.Equal(40, next!.EligibleCount);
    }
}
