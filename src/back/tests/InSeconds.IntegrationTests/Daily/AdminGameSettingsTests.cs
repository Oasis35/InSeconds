using System.Net;
using System.Net.Http.Json;
using InSeconds.Api.Modules.Daily.Application;
using static InSeconds.IntegrationTests.Daily.DailyApi;

namespace InSeconds.IntegrationTests.Daily;

/// <summary>
/// Les réglages du jeu modifiables depuis la page Système : liste fermée, bornes et cohérence contrôlées **avant** l'écriture (une valeur
/// que le démarrage refuserait n'est jamais enregistrée), prise en compte à chaud, réservé à un admin.
/// </summary>
public class AdminGameSettingsTests(PostgresFixture postgres) : IAsyncLifetime
{
    private const string Route = "/api/admin/daily/game-settings";

    private GameApi _game = null!;

    public async ValueTask InitializeAsync() => _game = await GameApi.CreateAsync(await postgres.CreateDatabaseAsync(), tracks: 100);

    public ValueTask DisposeAsync() => _game.DisposeAsync();

    private Task<HttpResponseMessage> PutAsync(string name, int value) =>
        _game.App.Admin().PutAsJsonAsync($"{Route}/{name}", new UpdateGameSetting(value), Ct);

    private async Task<GameSettingResponse> GetOneAsync(string name) =>
        (await _game.App.Admin().GetFromJsonAsync<GameSettingsResponse>(Route, Ct))!.Settings.Single(s => s.Key == $"Daily:{name}");

    private Task<long> RowsAsync() => _game.Api.ScalarAsync<long>("SELECT count(*) FROM infra.settings");

    [Fact]
    public async Task Liste_ValeursParDefautEtBornes()
    {
        var all = (await _game.App.Admin().GetFromJsonAsync<GameSettingsResponse>(Route, Ct))!.Settings;

        Assert.Equal(
            [
                "Daily:TracksPerChallenge", "Daily:TrackCooldownPoolPercent", "Daily:RetryScorePercent", "Daily:StreakFreezeEveryDays", "Daily:StreakFreezeMax",
                "Daily:HintsPerChallenge", "Daily:HintLevel1Seconds", "Daily:HintLevel2Seconds", "Daily:HintLevel3Seconds", "Daily:HintLevel4Seconds",
            ],
            all.Select(s => s.Key));
        Assert.Equal([2, 1, 3, 5, 10], all.Skip(5).Select(s => s.Value));
        Assert.Equal(new GameSettingResponse("Daily:TracksPerChallenge", 5, 5, 1, 20), all[0]);
        // La valeur en vigueur d'une seconde tentative n'est pas testée ici : le harnais la règle à 0.
        Assert.Equal((70, 0, 100), (all[2].Default, all[2].Min, all[2].Max));
    }

    [Fact]
    public async Task Changer_Enregistre_EtSApplique_ARechaud()
    {
        var response = await PutAsync("RetryScorePercent", 40);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(new GameSettingResponse("Daily:RetryScorePercent", 40, 70, 0, 100), await response.Content.ReadFromJsonAsync<GameSettingResponse>(Ct));
        Assert.Equal("40", await _game.Api.ScalarAsync<string>("SELECT value::text FROM infra.settings WHERE key = 'Daily:RetryScorePercent'"));
        Assert.Equal(40, (await GetOneAsync("RetryScorePercent")).Value);
    }

    [Fact]
    public async Task Indices_LePlafondDuDefi_SeRegleEtSApplique()
    {
        var response = await PutAsync("HintsPerChallenge", 4);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(4, (await GetOneAsync("HintsPerChallenge")).Value);
        Assert.Equal(HttpStatusCode.BadRequest, (await PutAsync("HintsPerChallenge", 6)).StatusCode);
    }

    [Fact]
    public async Task Indices_UnSeuil_ReecritLaListeEntiere_EtSApplique()
    {
        // Le plus haut d'abord : 10 devient 15, sinon une liste qui ne croît plus serait refusée.
        var response = await PutAsync("HintLevel4Seconds", 15);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("[1, 3, 5, 15]", await _game.Api.ScalarAsync<string>("SELECT value::text FROM infra.settings WHERE key = 'Daily:HintUnlockDurationsSeconds'"));
        Assert.Equal([1, 3, 5, 15], (await _game.App.Admin().GetFromJsonAsync<GameSettingsResponse>(Route, Ct))!.Settings.Skip(6).Select(s => s.Value));
        var publicSettings = (await _game.Api.CreateClient().GetFromJsonAsync<DailySettingsResponse>("/api/daily/settings", Ct))!;
        Assert.Equal([1m, 3m, 5m, 15m], publicSettings.HintUnlockSeconds);
    }

    [Fact]
    public async Task Indices_UnSeuilQuiCasseLOrdre_EstRefuse_SansRienEcrire()
    {
        // Le niveau 1 à 4 s passerait devant le niveau 2 (3 s) : la liste doit croître strictement.
        var response = await PutAsync("HintLevel1Seconds", 4);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("admin.setting_invalid", await response.Content.ReadAsStringAsync(Ct));
        Assert.Equal(0L, await RowsAsync());
    }

    [Fact]
    public async Task Changer_ParDeuxFois_MetAJourLaMemeLigne()
    {
        await PutAsync("StreakFreezeMax", 3);
        await PutAsync("StreakFreezeMax", 4);

        Assert.Equal(1L, await RowsAsync());
        Assert.Equal(4, (await GetOneAsync("StreakFreezeMax")).Value);
    }

    [Fact]
    public async Task ZeroEstUneValeurPermise_QuandLeReglageLAccepte()
    {
        Assert.Equal(HttpStatusCode.OK, (await PutAsync("RetryScorePercent", 0)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await PutAsync("StreakFreezeEveryDays", 0)).StatusCode);
    }

    [Theory]
    [InlineData("TracksPerChallenge", 0)]
    [InlineData("TracksPerChallenge", 21)]
    [InlineData("TrackCooldownPoolPercent", 9)]
    [InlineData("TrackCooldownPoolPercent", 91)]
    [InlineData("RetryScorePercent", -1)]
    [InlineData("RetryScorePercent", 101)]
    [InlineData("StreakFreezeEveryDays", -1)]
    [InlineData("StreakFreezeMax", 11)]
    public async Task ValeurHorsBornes_400AvecSonCode_RienNEstEcrit(string name, int value)
    {
        var response = await PutAsync(name, value);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("admin.setting_invalid", await response.Content.ReadAsStringAsync(Ct));
        Assert.Equal(0L, await RowsAsync());
    }

    [Fact]
    public async Task DefiPlusGrandQueLePoolTirable_400_RienNEstEcrit()
    {
        // 100 morceaux jouables, 90 % en cooldown : 10 tirables hors cooldown.
        Assert.Equal(HttpStatusCode.OK, (await PutAsync("TrackCooldownPoolPercent", 90)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await PutAsync("TracksPerChallenge", 10)).StatusCode);

        var response = await PutAsync("TracksPerChallenge", 11);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("admin.setting_invalid", await response.Content.ReadAsStringAsync(Ct));
        Assert.Equal(10, (await GetOneAsync("TracksPerChallenge")).Value);
    }

    [Fact]
    public void UnProblemDejaEnVigueur_NeBloquePasUnAutreReglage_UnProblemNeuf_Bloque()
    {
        var cooldown = GameSettingDefinitions.Find(nameof(DailyOptions.TrackCooldownPoolPercent))!;
        var freeze = GameSettingDefinitions.Find(nameof(DailyOptions.StreakFreezeMax))!;
        var broken = new DailyOptions { StreakLostNudgeMinDays = -1 };

        Assert.Null(GameSettingDefinitions.Problem(cooldown, 50, broken));
        Assert.Null(GameSettingDefinitions.Problem(freeze, 3, broken));
        Assert.NotNull(GameSettingDefinitions.Problem(freeze, 11, broken));
    }

    [Theory]
    [InlineData(5, 100, 75, true)]
    [InlineData(26, 100, 75, false)]
    [InlineData(25, 100, 75, true)]
    [InlineData(1, 0, 75, false)]
    public void PoolProblem_ExigeAssezDeMorceauxHorsCooldown(int tracks, int playable, int percent, bool fits) =>
        Assert.Equal(fits, GameSettingDefinitions.PoolProblem(tracks, playable, percent) is null);

    [Fact]
    public async Task CorpsSansValeur_400_RienNEstEcrit_JamaisUnZeroParDefaut()
    {
        using var content = new StringContent("{}", System.Text.Encoding.UTF8, "application/json");

        var response = await _game.App.Admin().PutAsync($"{Route}/RetryScorePercent", content, Ct);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(0L, await RowsAsync());
    }

    [Fact]
    public async Task ReglageHorsListe_404_RienNEstEcrit()
    {
        foreach (var name in new[] { "GuessTimerSeconds", "AllowedDurationsSeconds", "Inconnu" })
        {
            var response = await PutAsync(name, 5);

            Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
            Assert.Contains("admin.setting_unknown", await response.Content.ReadAsStringAsync(Ct));
        }

        Assert.Equal(0L, await RowsAsync());
    }

    [Fact]
    public void ChaqueBorneDeLaListe_PasseLesRegles_DuDemarrage()
    {
        foreach (var d in GameSettingDefinitions.All)
        {
            Assert.Null(GameSettingDefinitions.Problem(d, d.Default));
            // Un seuil d'indice doit rester au-dessus du précédent : ses bornes seules ne suffisent pas, la liste entière est contrôlée (testé à part).
            if (d.Name.StartsWith("HintLevel", StringComparison.Ordinal))
                continue;
            Assert.Null(GameSettingDefinitions.Problem(d, d.Min));
            Assert.Null(GameSettingDefinitions.Problem(d, d.Max));
        }
    }

    [Fact]
    public async Task UneValeurAberranteEnBase_MontreCeQuiSAppliqueVraiment()
    {
        await _game.SetSettingAsync("Daily:RetryScorePercent", "250");

        Assert.Equal(70, (await GetOneAsync("RetryScorePercent")).Value);
    }

    [Fact]
    public async Task ReserveAUnAdmin_401Et403()
    {
        foreach (var (method, route) in new[] { (HttpMethod.Get, Route), (HttpMethod.Put, $"{Route}/RetryScorePercent") })
        {
            using var anonymous = new HttpRequestMessage(method, route) { Content = Body(method) };
            Assert.Equal(HttpStatusCode.Unauthorized, (await _game.Api.CreateClient().SendAsync(anonymous, Ct)).StatusCode);

            using var player = new HttpRequestMessage(method, route) { Content = Body(method) };
            Assert.Equal(HttpStatusCode.Forbidden, (await _game.Api.CreateClient(TestUser.Player).SendAsync(player, Ct)).StatusCode);
        }

        Assert.Equal(0L, await RowsAsync());

        static JsonContent? Body(HttpMethod method) => method == HttpMethod.Put ? JsonContent.Create(new UpdateGameSetting(50)) : null;
    }

    private static CancellationToken Ct => TestContext.Current.CancellationToken;
}
