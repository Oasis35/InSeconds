using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using InSeconds.Api.Modules.Daily.Application;
using InSeconds.Api.Modules.Players.Application;
using InSeconds.IntegrationTests.Players;
using static InSeconds.IntegrationTests.Daily.DailyApi;

namespace InSeconds.IntegrationTests.Daily;

/// <summary>
/// Les indices du défi du jour : un stock pour tout le défi (<c>Daily:HintsPerChallenge</c>), un niveau déduit de l'écoute que le serveur a vue et figé à la
/// prise, un contenu qui ne se cumule pas (sauf le dernier niveau). Aucun point en moins, et le second essai reste permanent (piège 55).
/// </summary>
public class HintTests(PostgresFixture postgres) : IAsyncLifetime
{
    private GameApi _game = null!;
    private Gamer _alice = null!;
    private int _session;
    private int _trackId;

    public async ValueTask InitializeAsync()
    {
        _game = await GameApi.CreateAsync(
            await postgres.CreateDatabaseAsync(), settings: new Dictionary<string, string> { ["Daily:RetryScorePercent"] = "70" });
        _alice = await _game.NewPlayerAsync();
        await _game.GenerateAsync();
        _session = (await _alice.StartAsync()).SessionId;
        _trackId = await _game.TrackAtAsync(Today, 1);
        await _game.Api.ExecuteAsync($"UPDATE catalogue.tracks SET release_year = 1994 WHERE id = {_trackId}");
    }

    public ValueTask DisposeAsync() => _game.DisposeAsync();

    [Theory]
    [InlineData(1, 1, "decade:1990")]
    [InlineData(2, 1, "decade:1990")]
    [InlineData(3, 2, "artist_initials:A. {id}.")]
    [InlineData(5, 3, "title_initials:T. {id}.")]
    [InlineData(10, 4, "decade:1990|artist_initials:A. {id}.|title_initials:T. {id}.")]
    public async Task Piege55_LeNiveau_SuitLEcouteVueParLeServeur_ChaqueNiveauRevelleAutreChose(int listened, int expectedLevel, string expectedFacts)
    {
        await _alice.ListenAsync(_session, 1, listened);

        var hint = await ReadAsync(await _alice.HintAsync(_session, 1));

        Assert.Equal(expectedLevel, hint.Level);
        Assert.Equal(
            expectedFacts.Replace("{id}", _trackId.ToString(System.Globalization.CultureInfo.InvariantCulture), StringComparison.Ordinal),
            string.Join('|', hint.Facts.Select(f => $"{f.Kind}:{f.Value}")));
    }

    [Fact]
    public async Task Piege55_LIndiceEstFigeAvecLaPrise_ProlongerLEcouteNeChangeRien_NiLeStock()
    {
        await _alice.ListenAsync(_session, 1, 1);
        var first = await ReadAsync(await _alice.HintAsync(_session, 1));

        await _alice.ListenAsync(_session, 1, 5);
        var again = await ReadAsync(await _alice.HintAsync(_session, 1));

        Assert.Equal(1, first.Level);
        Assert.Equal(1, first.HintsRemaining);
        Assert.Equal(1, again.Level);
        Assert.Equal("decade", again.Facts.Single().Kind);
        Assert.Equal(1, again.HintsRemaining);
    }

    [Fact]
    public async Task AuDeuxiemeNiveau_LePaysConnuAccompagneLesInitiales()
    {
        await _game.Api.ExecuteAsync($"UPDATE catalogue.tracks SET artist_country = 'SE' WHERE id = {_trackId}");
        await _alice.ListenAsync(_session, 1, 3);

        var hint = await ReadAsync(await _alice.HintAsync(_session, 1));

        Assert.Equal(["country", "artist_initials"], hint.Facts.Select(f => f.Kind));
        Assert.Equal("SE", hint.Facts[0].Value);
    }

    [Fact]
    public async Task AvantLePremierSeuil_PasDIndice_409()
    {
        await _alice.ListenAsync(_session, 1, 0.5m);

        var response = await _alice.HintAsync(_session, 1);

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal("daily.hint_locked", await CodeOfAsync(response));
        Assert.Equal(0L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM daily.sessions WHERE current_hint_level > 0"));
    }

    [Fact]
    public async Task SansEcouteVue_PasDIndice_409()
    {
        var response = await _alice.HintAsync(_session, 1);

        Assert.Equal("daily.hint_locked", await CodeOfAsync(response));
    }

    [Fact]
    public async Task Piege55_LePlafondEstCeluiDuDefiEntier_PasDuMorceau()
    {
        await TakeHintAndAnswerAsync(1);
        await TakeHintAndAnswerAsync(2);

        await _alice.ListenAsync(_session, 3, 3);
        var third = await _alice.HintAsync(_session, 3);

        Assert.Equal(HttpStatusCode.Conflict, third.StatusCode);
        Assert.Equal("daily.hint_limit_reached", await CodeOfAsync(third));
    }

    [Fact]
    public async Task LeStockDiminue_EtRevientAvecLaReprise()
    {
        await _alice.ListenAsync(_session, 1, 3);
        var hint = await ReadAsync(await _alice.HintAsync(_session, 1));

        var resumed = await _alice.StartAsync();

        Assert.Equal(1, hint.HintsRemaining);
        Assert.Equal(1, resumed.HintsRemaining);
        Assert.Equal(2, resumed.CurrentTrack!.Hint!.Level);
        Assert.Equal("artist_initials", resumed.CurrentTrack.Hint.Facts.Single().Kind);
    }

    [Fact]
    public async Task StockFigeSousCeQuiEstPris_LaRepriseNeRendJamaisUnStockNegatif()
    {
        await _alice.ListenAsync(_session, 1, 3);
        await _alice.HintAsync(_session, 1);
        await _game.Api.ExecuteAsync("UPDATE daily.challenges SET hints_per_challenge = 0");

        var resumed = await _alice.StartAsync();

        Assert.Equal(0, resumed.HintsRemaining);
        Assert.Equal(0, resumed.CurrentTrack!.Hint!.HintsRemaining);
    }

    [Fact]
    public async Task Piege31_AuDemarrage_RienNEstRevele_AvantLeClic()
    {
        await _alice.ListenAsync(_session, 1, 3);

        var resumed = await _alice.StartAsync();

        Assert.Null(resumed.CurrentTrack!.Hint);
        Assert.Equal(2, resumed.HintsRemaining);
    }

    [Fact]
    public async Task LIndiceEstGardeSurLaReponse_EtLeVerrouLeLibere()
    {
        await TakeHintAndAnswerAsync(1);

        Assert.Equal(1L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM daily.answers WHERE position = 1 AND hint_level = 1"));
        Assert.Equal(0L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM daily.sessions WHERE current_hint_level > 0"));
        Assert.Equal(1, (await _alice.StartAsync()).HintsRemaining);
    }

    [Fact]
    public async Task AucunPointEnMoins_AvecUnIndice()
    {
        await _alice.ListenAsync(_session, 1, 2);
        await _alice.HintAsync(_session, 1);

        var answer = await _alice.AnswerCorrectlyAsync(_session, 1, 2);

        Assert.Equal(550, answer.Score);
    }

    [Fact]
    public async Task LeSecondEssaiResteOffert_AvecUnIndice()
    {
        await _alice.ListenAsync(_session, 1, 2);
        await _alice.HintAsync(_session, 1);

        var retry = await ReadAnswerAsync(await _alice.AnswerAsync(_session, 1, 2, "Zzzz", "Yyyy"));
        var final = await ReadAnswerAsync(await _alice.AnswerAsync(_session, 1, 2, $"Artiste {_trackId}", $"Titre {_trackId}"));

        Assert.True(retry.Retry);
        Assert.False(final.Retry);
        Assert.Equal(385, final.Score); // 550 × 0,7 : le prix du second essai, l'indice ne coûte rien
    }

    [Fact]
    public async Task L_IndiceResteDisponible_ApresUnPremierEssaiRate()
    {
        await _alice.ListenAsync(_session, 1, 3);
        await _alice.AnswerAsync(_session, 1, 3, "Zzzz", "Yyyy");

        var hint = await ReadAsync(await _alice.HintAsync(_session, 1));

        Assert.Equal(2, hint.Level);
    }

    [Fact]
    public async Task UnAutreMorceauQueLeMorceauEnCours_409()
    {
        await _alice.ListenAsync(_session, 1, 3);

        var response = await _alice.HintAsync(_session, 2);

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal("daily.track_lock_not_released", await CodeOfAsync(response));
    }

    [Fact]
    public async Task LaPartieDUnAutreJoueur_RepondCommeUnePartieInconnue()
    {
        var bob = await _game.NewPlayerAsync();
        await _alice.ListenAsync(_session, 1, 3);

        var response = await bob.HintAsync(_session, 1);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal("daily.session_not_found", await CodeOfAsync(response));
    }

    [Fact]
    public async Task UnePartieAbandonnee_NeDonnePlusDIndice()
    {
        await _alice.ListenAsync(_session, 1, 3);
        await _alice.AbandonAsync(_session);

        var response = await _alice.HintAsync(_session, 1);

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal("daily.abandoned", await CodeOfAsync(response));
    }

    [Fact]
    public async Task Piege48_LeNiveauDIndiceSortDansLExport_SansLeContenuDeLIndice()
    {
        await _alice.ListenAsync(_session, 1, 3);
        await _alice.HintAsync(_session, 1);
        await _alice.AnswerCorrectlyAsync(_session, 1, 3);

        var export = (await _alice.Client.GetFromJsonAsync<PlayerDataExport>("/api/players/me/export", TestContext.Current.CancellationToken))!;

        var track = Assert.Single(Assert.Single(ExportReading.Daily(export).Games).Tracks);
        Assert.Equal(2, track.HintLevel);
    }

    [Fact]
    public async Task StockFigeAZero_AucunIndice()
    {
        await _game.Api.ExecuteAsync("UPDATE daily.challenges SET hints_per_challenge = 0");
        await _alice.ListenAsync(_session, 1, 3);

        var response = await _alice.HintAsync(_session, 1);

        Assert.Equal("daily.hint_limit_reached", await CodeOfAsync(response));
    }

    [Fact]
    public async Task UnReglageChange_NeTouchePasLeDefiDuJour_NiLesPartiesCommencees()
    {
        await _game.SetSettingAsync("Daily:HintsPerChallenge", "0");
        await _game.SetSettingAsync("Daily:HintUnlockDurationsSeconds", "[8, 9, 10, 11]");
        await _alice.ListenAsync(_session, 1, 3);

        var hint = await ReadAsync(await _alice.HintAsync(_session, 1));
        var settings = (await _game.Api.CreateClient().GetFromJsonAsync<DailySettingsResponse>("/api/daily/settings", TestContext.Current.CancellationToken))!;

        // Le défi a figé 2 indices et les seuils [1, 3, 5, 10] : le niveau 2 s'ouvre à 3 s, il reste un indice.
        Assert.Equal((2, 1), (hint.Level, hint.HintsRemaining));
        Assert.Equal(2, settings.HintsPerChallenge);
        Assert.Equal([1m, 3m, 5m, 10m], settings.HintUnlockSeconds);
    }

    [Fact]
    public async Task UnDefiSansReglesFigees_SuitLesReglagesEnVigueur()
    {
        await _game.Api.ExecuteAsync("UPDATE daily.challenges SET hints_per_challenge = NULL, retry_score_percent = NULL, hint_unlock_seconds = NULL");
        await _game.SetSettingAsync("Daily:HintsPerChallenge", "0");
        await _alice.ListenAsync(_session, 1, 3);

        var response = await _alice.HintAsync(_session, 1);

        Assert.Equal("daily.hint_limit_reached", await CodeOfAsync(response));
    }

    [Fact]
    public async Task LeDefiSuivant_PrendLesReglagesChanges_PasCeluiDuJour()
    {
        await _game.SetSettingAsync("Daily:HintsPerChallenge", "4");
        await _game.SetSettingAsync("Daily:RetryScorePercent", "50");
        await _game.SetSettingAsync("Daily:HintUnlockDurationsSeconds", "[2, 4, 6, 8]");

        await _game.GenerateAsync(Today.AddDays(1));

        Assert.Equal("4|50|{2.00,4.00,6.00,8.00}", await FrozenTextAsync(Today.AddDays(1)));
        Assert.Equal("2|70|{1.00,3.00,5.00,10.00}", await FrozenTextAsync(Today));
    }

    private Task<string?> FrozenTextAsync(DateOnly day) =>
        _game.Api.ScalarAsync<string>(
            $"SELECT hints_per_challenge || '|' || retry_score_percent || '|' || hint_unlock_seconds::text FROM daily.challenges WHERE date = '{day:yyyy-MM-dd}'");

    [Fact]
    public async Task LesReglagesPublics_LesExposent()
    {
        var settings = (await _game.Api.CreateClient().GetFromJsonAsync<DailySettingsResponse>("/api/daily/settings", TestContext.Current.CancellationToken))!;

        Assert.Equal(2, settings.HintsPerChallenge);
        Assert.Equal([1m, 3m, 5m, 10m], settings.HintUnlockSeconds);
    }

    private async Task TakeHintAndAnswerAsync(int position)
    {
        await _alice.ListenAsync(_session, position, 1);
        await ReadAsync(await _alice.HintAsync(_session, position));
        await _alice.AnswerCorrectlyAsync(_session, position, 1);
    }

    private static async Task<HintResponse> ReadAsync(HttpResponseMessage response)
    {
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));
        return (await response.Content.ReadFromJsonAsync<HintResponse>(TestContext.Current.CancellationToken))!;
    }

    private static async Task<SubmitAnswerResponse> ReadAnswerAsync(HttpResponseMessage response)
    {
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));
        return (await response.Content.ReadFromJsonAsync<SubmitAnswerResponse>(TestContext.Current.CancellationToken))!;
    }

    private static async Task<string?> CodeOfAsync(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<JsonElement>(TestContext.Current.CancellationToken)).GetProperty("code").GetString();
}
