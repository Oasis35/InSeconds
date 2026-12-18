using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using InSeconds.Api.Modules.Daily.Application;
using static InSeconds.IntegrationTests.Daily.DailyApi;

namespace InSeconds.IntegrationTests.Daily;

/// <summary>
/// Réparer le défi du jour par l'admin : le générer s'il manque, changer un morceau, tout refaire. Jamais un autre jour, jamais après que des joueurs
/// y ont touché.
/// </summary>
public class RepairTodayChallengeTests(PostgresFixture postgres) : IAsyncLifetime
{
    private const string Base = "/api/admin/daily/today";

    private GameApi _game = null!;

    public async ValueTask InitializeAsync() => _game = await GameApi.CreateAsync(await postgres.CreateDatabaseAsync());

    public ValueTask DisposeAsync() => _game.DisposeAsync();

    private Task<HttpResponseMessage> PostAsync(string route) => _game.App.Admin().PostAsync($"{Base}/{route}", null, Ct);

    private static async Task<string?> CodeAsync(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<JsonElement>(Ct)).GetProperty("code").GetString();

    private async Task<TodayRepairResponse> StateAsync() =>
        (await _game.App.Admin().GetFromJsonAsync<TodayRepairResponse>($"{Base}/repair", Ct))!;

    [Fact]
    public async Task Generer_SansDefi_CreeLeDefiDuJour_OrigineAdmin_PasLeLendemain()
    {
        var response = await PostAsync("generate");

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal(5, (await _game.App.TracksOfAsync(Today)).Count);
        Assert.Equal((short)3, await _game.App.OriginOfAsync(Today));
        Assert.Equal(1L, await _game.App.ChallengeCountAsync());
        Assert.Empty(await _game.App.TracksOfAsync(Today.AddDays(1)));
    }

    [Fact]
    public async Task Generer_DefiDejaLa_409_RienNeChange()
    {
        await _game.GenerateAsync();
        var before = await _game.App.TracksOfAsync(Today);

        var response = await PostAsync("generate");

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal("daily.challenge_exists", await CodeAsync(response));
        Assert.Equal(before, await _game.App.TracksOfAsync(Today));
    }

    [Fact]
    public async Task Generer_PoolInsuffisant_409_RienNEstEcrit()
    {
        await using var small = await GameApi.CreateAsync(await postgres.CreateDatabaseAsync(), tracks: 3);

        var response = await small.App.Admin().PostAsync($"{Base}/generate", null, Ct);

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal("daily.pool_insufficient", await CodeAsync(response));
        Assert.Equal(0L, await small.App.ChallengeCountAsync());
    }

    [Fact]
    public async Task Etat_SansDefi_PuisAvecDefiSansPartie()
    {
        var none = await StateAsync();
        Assert.False(none.HasChallenge);
        Assert.Empty(none.Tracks);

        await _game.GenerateAsync();
        var state = await StateAsync();
        Assert.True(state.HasChallenge);
        Assert.Equal(5, state.Tracks.Count);
        Assert.All(state.Tracks, t => Assert.Null(t.ReplaceBlocked));
        Assert.Null(state.RegenerateBlocked);
    }

    [Fact]
    public async Task Remplacer_AucunePartie_ChangeCeSeulMorceau_LesAutresRestent()
    {
        await _game.GenerateAsync();
        var before = await _game.App.TracksOfAsync(Today);

        var response = await PostAsync("tracks/2/replace");

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var after = await _game.App.TracksOfAsync(Today);
        Assert.NotEqual(before[1], after[1]);
        Assert.DoesNotContain(after[1], before);
        Assert.Equal(before.Where((_, i) => i != 1), after.Where((_, i) => i != 1));
        Assert.Equal((short)3, await _game.App.OriginOfAsync(Today));
    }

    [Fact]
    public async Task Remplacer_MorceauAvecReponse_409_AutreMorceauPermisSiAucunePartieEnCours()
    {
        await _game.GenerateAsync();
        var player = await _game.NewPlayerAsync("Alice");
        // Partie terminée sur les trois premiers morceaux seulement (abandonnée après trois réponses).
        await _game.AddSessionAsync(player.Id, Today, 2, (1m, true, true, false, 10), (1m, true, true, false, 10), (1m, true, true, false, 10));
        var before = await _game.App.TracksOfAsync(Today);

        var played = await PostAsync("tracks/3/replace");
        Assert.Equal(HttpStatusCode.Conflict, played.StatusCode);
        Assert.Equal("daily.repair_track_played", await CodeAsync(played));
        Assert.Equal(before, await _game.App.TracksOfAsync(Today));

        var state = await StateAsync();
        Assert.Equal("played", state.Tracks[2].ReplaceBlocked);
        Assert.Null(state.Tracks[3].ReplaceBlocked);

        var free = await PostAsync("tracks/4/replace");
        Assert.Equal(HttpStatusCode.NoContent, free.StatusCode);
    }

    [Fact]
    public async Task Remplacer_MorceauVerrouille_SansReponse_409()
    {
        await _game.GenerateAsync();
        var player = await _game.NewPlayerAsync("Alice");
        var session = await _game.AddSessionAsync(player.Id, Today, 2);
        await _game.Api.ExecuteAsync($"UPDATE daily.sessions SET current_position = 1, current_listened_seconds = 1 WHERE id = {session}");

        var response = await PostAsync("tracks/1/replace");

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal("daily.repair_track_played", await CodeAsync(response));
    }

    [Fact]
    public async Task Remplacer_PartieEnCours_409()
    {
        await _game.GenerateAsync();
        var alice = await _game.NewPlayerAsync("Alice");
        await alice.StartAsync();

        var response = await PostAsync("tracks/5/replace");

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal("daily.repair_sessions_in_progress", await CodeAsync(response));
        Assert.Equal("in_progress", (await StateAsync()).Tracks[4].ReplaceBlocked);
    }

    [Fact]
    public async Task Remplacer_PositionHorsDefi_404_SansDefi_404()
    {
        var none = await PostAsync("tracks/1/replace");
        Assert.Equal(HttpStatusCode.NotFound, none.StatusCode);
        Assert.Equal("daily.challenge_missing", await CodeAsync(none));

        await _game.GenerateAsync();
        var outside = await PostAsync("tracks/9/replace");
        Assert.Equal(HttpStatusCode.NotFound, outside.StatusCode);
        Assert.Equal("daily.track_not_found", await CodeAsync(outside));
    }

    [Fact]
    public async Task Regenerer_ZeroPartie_RefaitTousLesMorceaux_LeJourPasseNeBougePas()
    {
        await _game.GenerateAsync(Today.AddDays(-3));
        var past = await _game.App.TracksOfAsync(Today.AddDays(-3));
        await _game.GenerateAsync();
        var before = await _game.App.TracksOfAsync(Today);

        var response = await PostAsync("regenerate");

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var after = await _game.App.TracksOfAsync(Today);
        Assert.Equal(5, after.Count);
        Assert.Empty(after.Intersect(before));
        Assert.Equal(past, await _game.App.TracksOfAsync(Today.AddDays(-3)));
        Assert.Equal(2L, await _game.App.ChallengeCountAsync());
    }

    [Fact]
    public async Task Regenerer_RefigeLesReglesDuMoment_AvantPersonneNAJoue()
    {
        await _game.GenerateAsync();
        await _game.SetSettingAsync("Daily:HintsPerChallenge", "4");
        await _game.SetSettingAsync("Daily:RetryScorePercent", "50");

        var response = await PostAsync("regenerate");

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal("4|50", await _game.Api.ScalarAsync<string>("SELECT hints_per_challenge || '|' || retry_score_percent FROM daily.challenges"));
    }

    [Fact]
    public async Task Regenerer_ApresUneBaisseDeTracksPerChallenge_LeDefiSuitLeNouveauNombre()
    {
        await _game.GenerateAsync();
        await _game.SetSettingAsync("Daily:TracksPerChallenge", "3");

        var response = await PostAsync("regenerate");

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal(3, (await _game.App.TracksOfAsync(Today)).Count);
        Assert.Equal(3L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM daily.challenge_tracks"));
    }

    [Fact]
    public async Task Regenerer_UnePartieCommencee_409_MemeAbandonnee()
    {
        await _game.GenerateAsync();
        var player = await _game.NewPlayerAsync("Alice");
        await _game.AddSessionAsync(player.Id, Today, 2);
        var before = await _game.App.TracksOfAsync(Today);

        var response = await PostAsync("regenerate");

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal("daily.repair_sessions_started", await CodeAsync(response));
        Assert.Equal(before, await _game.App.TracksOfAsync(Today));
        var state = await StateAsync();
        Assert.Equal("sessions_started", state.RegenerateBlocked);
        Assert.Equal(1, state.StartedSessions);
    }

    [Fact]
    public async Task Regenerer_SansDefi_404()
    {
        var response = await PostAsync("regenerate");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal("daily.challenge_missing", await CodeAsync(response));
    }

    [Fact]
    public async Task Regenerer_PoolInsuffisantHorCooldown_409_LeDefiResteTelQuel()
    {
        // 8 morceaux : les 5 du défi du jour sont en cooldown pour le tirage, il n'en reste que 3 pour 5 demandés.
        await using var small = await GameApi.CreateAsync(await postgres.CreateDatabaseAsync(), tracks: 8);
        await small.GenerateAsync();
        var before = await small.App.TracksOfAsync(Today);

        var response = await small.App.Admin().PostAsync($"{Base}/regenerate", null, Ct);

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal("daily.pool_insufficient", await CodeAsync(response));
        Assert.Equal(before, await small.App.TracksOfAsync(Today));
    }
}
