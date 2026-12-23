using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using InSeconds.Api.Infrastructure.Settings;
using Microsoft.Extensions.DependencyInjection;
using InSeconds.Api.Modules.Daily.Application;
using static InSeconds.IntegrationTests.Daily.DailyApi;

namespace InSeconds.IntegrationTests.Daily;

/// <summary>
/// L'écran Réglages (<c>/api/admin/settings</c>) sur les réglages de Daily : tout ce qui est annoncé s'affiche, les bornes, le type et la
/// cohérence se contrôlent **avant** l'écriture, le garde du pool s'applique, et la valeur est prise en compte à chaud.
/// </summary>
public class AdminSettingsEngineTests(PostgresFixture postgres) : IAsyncLifetime
{
    private const string Route = "/api/admin/settings";

    private GameApi _game = null!;

    public async ValueTask InitializeAsync() => _game = await GameApi.CreateAsync(await postgres.CreateDatabaseAsync(), tracks: 100);

    public ValueTask DisposeAsync() => _game.DisposeAsync();

    private async Task<HttpResponseMessage> PutAsync(string key, string json)
    {
        using var content = new StringContent($$"""{"value":{{json}}}""", Encoding.UTF8, "application/json");
        return await _game.App.Admin().PutAsync($"{Route}/{key}", content, Ct);
    }

    private async Task<HotSettingResponse> GetOneAsync(string key) =>
        (await _game.App.Admin().GetFromJsonAsync<HotSettingsResponse>(Route, Ct))!.Settings.Single(s => s.Key == key);

    private Task<long> RowsAsync() => _game.Api.ScalarAsync<long>("SELECT count(*) FROM infra.settings");

    [Fact]
    public async Task Liste_LesReglagesAnnonces_AvecGenreDefautBornesEtCles()
    {
        var all = (await _game.App.Admin().GetFromJsonAsync<HotSettingsResponse>(Route, Ct))!.Settings.Where(s => s.Key.StartsWith("Daily:", StringComparison.Ordinal)).ToList();

        Assert.Equal(
            [
                "Daily:TracksPerChallenge", "Daily:TrackCooldownPoolPercent", "Daily:RetryScorePercent", "Daily:HintsPerChallenge",
                "Daily:HintUnlockDurationsSeconds", "Daily:StreakFreezeEveryDays", "Daily:StreakFreezeMax", "Daily:StreakLostNudgeMinDays",
            ],
            all.Select(s => s.Key));
        var tracks = all[0];
        Assert.Equal(("daily", "integer", false, 5, 5, 1d, 20d), (tracks.Group, tracks.Kind, tracks.IsList, tracks.Value.GetInt32(), tracks.Default.GetInt32(), tracks.Min, tracks.Max));
        Assert.Equal("settings.Daily.TracksPerChallenge.label", tracks.LabelKey);
        var hints = all.Single(s => s.Key == "Daily:HintUnlockDurationsSeconds");
        Assert.True(hints.IsList);
        Assert.Equal([1, 3, 5, 10], hints.Default.EnumerateArray().Select(e => e.GetInt32()));
    }

    [Fact]
    public async Task Liste_ToutesLesRubriquesDesModules_SansLesClesTechniques()
    {
        var all = (await _game.App.Admin().GetFromJsonAsync<HotSettingsResponse>(Route, Ct))!.Settings;

        Assert.Equal(
            ["clips", "contributions", "daily", "deezer", "hints", "live", "playlists", "refresh", "social", "streaks", "substitution", "suggestionIndex", "suggestions", "votes", "waveform"],
            all.Select(s => s.Group).Distinct().Order(StringComparer.Ordinal));
        var keys = all.Select(s => s.Key).ToList();
        Assert.Contains("Social:MaxMembersPerGroup", keys);
        Assert.Contains("Deezer:CacheSlidingHours", keys);
        Assert.Contains("Playlists:GroupChallengeDays", keys);
        Assert.Contains("Catalogue:Suggestions:YearTargetPercents", keys);
        // Adresses, clés, hôtes, listes SQL et contrôles de sécurité ne sont jamais à l'écran.
        Assert.All(
            new[] { "Deezer:BaseUrl", "Deezer:PreviewHostSuffix", "Deezer:ResilienceEnabled", "Catalogue:CoverUrlTemplate", "Catalogue:Spotify:Address", "Players:ReservedWords", "Security:OriginCheck:Mode", "App:PublicUrl" },
            key => Assert.DoesNotContain(key, keys));
    }

    [Fact]
    public async Task UnReglageDUnAutreModule_SEcritEtSApplique_ARechaud()
    {
        Assert.Equal(HttpStatusCode.OK, (await PutAsync("Social:MaxMembersPerGroup", "20")).StatusCode);

        Assert.Equal(20, (await GetOneAsync("Social:MaxMembersPerGroup")).Value.GetInt32());
        using var scope = _game.Api.Services.CreateScope();
        Assert.Equal(20, scope.ServiceProvider.GetRequiredService<InSeconds.Api.Modules.Social.Application.SocialRules>().MaxMembers);
        Assert.Equal(HttpStatusCode.BadRequest, (await PutAsync("Social:MaxMembersPerGroup", "101")).StatusCode);
    }

    [Theory]
    [InlineData("Catalogue:Suggestions:PerRun", "0")]
    [InlineData("Catalogue:Suggestions:PerRun", "101")]
    [InlineData("Catalogue:Contributions:MaxSasToTreat", "0")]
    [InlineData("Catalogue:Contributions:MaxSasToTreat", "501")]
    public async Task LesBornesDesReglagesDeSources_SontCellesDesAnciennesRoutes(string key, string json)
    {
        var response = await PutAsync(key, json);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(0L, await RowsAsync());
    }

    [Fact]
    public async Task LaPurgeDesDefisSurPlaylist_NeDescendPasSousTrenteJours()
    {
        var response = await PutAsync("Playlists:PurgeAfterDays", "29");

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(0L, await RowsAsync());
        Assert.Equal(HttpStatusCode.OK, (await PutAsync("Playlists:PurgeAfterDays", "30")).StatusCode);
    }

    [Theory]
    [InlineData("Catalogue:Refresh:BatchDelay", "0.4", false)]
    [InlineData("Catalogue:Refresh:BatchDelay", "0.5", true)]
    [InlineData("Deezer:PreviewMinRemainingMinutes", "13", false)]
    [InlineData("Deezer:PreviewMinRemainingMinutes", "12", true)]
    [InlineData("Deezer:RequestsPerWindow", "4", false)]
    [InlineData("Deezer:RequestsPerWindow", "5", true)]
    [InlineData("Deezer:MaxQueuedRequests", "4", false)]
    [InlineData("Deezer:MaxQueuedRequests", "5", true)]
    public async Task LesBornesResserrees_DeLEcran_SontRefuseesEtAcceptees(string key, string json, bool accepted)
    {
        var response = await PutAsync(key, json);

        Assert.Equal(accepted ? HttpStatusCode.OK : HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Theory]
    [InlineData("Playlists:RefreshOnOpenAfterSeconds")]
    [InlineData("Playlists:RefreshOnOpenMax")]
    [InlineData("Playlists:RefreshQueueMax")]
    [InlineData("Playlists:WarmOnOpenMax")]
    [InlineData("Playlists:MaxPlaylistTracksRead")]
    [InlineData("Deezer:RequestBudgetEnabled")]
    [InlineData("Deezer:PreviewCacheEnabled")]
    [InlineData("Deezer:RequestWindowSeconds")]
    [InlineData("Playlists:RefreshSpacingMs")]
    [InlineData("Catalogue:Spotify:TimeoutSeconds")]
    public async Task LesReglagesTechniques_NeSontNiListesNiModifiablesParLEcran(string key)
    {
        var keys = (await _game.App.Admin().GetFromJsonAsync<HotSettingsResponse>(Route, Ct))!.Settings.Select(s => s.Key).ToList();

        Assert.DoesNotContain(key, keys);
        Assert.Equal(HttpStatusCode.NotFound, (await PutAsync(key, "1")).StatusCode);
    }

    [Fact]
    public async Task LeBudgetDAppelsDeezer_NePeutPasDepasserLePlafondDeDeezer()
    {
        var response = await PutAsync("Deezer:RequestsPerWindow", "200");

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("admin.setting_invalid", await response.Content.ReadAsStringAsync(Ct));
        Assert.Equal(0L, await RowsAsync());
        Assert.Equal(HttpStatusCode.OK, (await PutAsync("Deezer:RequestsPerWindow", "40")).StatusCode);
    }

    [Fact]
    public async Task LePlafondDuCacheDeezer_NePeutPasPasserSousLaDureeGlissante()
    {
        var response = await PutAsync("Deezer:CacheMaxHours", "10");

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("admin.setting_invalid", await response.Content.ReadAsStringAsync(Ct));
        Assert.Equal(0L, await RowsAsync());
        Assert.Equal(HttpStatusCode.OK, (await PutAsync("Deezer:CacheMaxHours", "72")).StatusCode);
    }

    [Theory]
    [InlineData("[10, 10, 10, 10]", false)]
    [InlineData("[15, 25, 30, 20, 10, 0]", false)]
    [InlineData("[30, 30, 30, 30, -20]", false)]
    [InlineData("[20, 20, 20, 20, 20]", true)]
    public async Task LesPartsVisees_SontDesPartsPlusieursTranches_QuiFontCent(string json, bool accepted)
    {
        var response = await PutAsync("Catalogue:Suggestions:YearTargetPercents", json);

        Assert.Equal(accepted ? HttpStatusCode.OK : HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task LesReglagesNonAnnonces_NeSontNiListesNiModifiables()
    {
        var keys = (await _game.App.Admin().GetFromJsonAsync<HotSettingsResponse>(Route, Ct))!.Settings.Select(s => s.Key).ToList();

        Assert.DoesNotContain("Daily:AllowedDurationsSeconds", keys);
        Assert.DoesNotContain("Daily:DurationScores", keys);
        Assert.Equal(HttpStatusCode.NotFound, (await PutAsync("Daily:AllowedDurationsSeconds", "[1, 2]")).StatusCode);
        Assert.Equal(0L, await RowsAsync());
    }

    [Fact]
    public async Task Changer_Enregistre_EtSApplique_ARechaud()
    {
        var response = await PutAsync("Daily:RetryScorePercent", "40");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(40, (await response.Content.ReadFromJsonAsync<HotSettingResponse>(Ct))!.Value.GetInt32());
        Assert.Equal("40", await _game.Api.ScalarAsync<string>("SELECT value::text FROM infra.settings WHERE key = 'Daily:RetryScorePercent'"));
        Assert.Equal(40, (await GetOneAsync("Daily:RetryScorePercent")).Value.GetInt32());
    }

    [Fact]
    public async Task UneListe_SEcritEnEntier_EtSApplique_ARechaud()
    {
        var response = await PutAsync("Daily:HintUnlockDurationsSeconds", "[1, 3, 5, 15]");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("[1, 3, 5, 15]", await _game.Api.ScalarAsync<string>("SELECT value::text FROM infra.settings WHERE key = 'Daily:HintUnlockDurationsSeconds'"));
        var publicSettings = (await _game.Api.CreateClient().GetFromJsonAsync<DailySettingsResponse>("/api/daily/settings", Ct))!;
        Assert.Equal([1m, 3m, 5m, 15m], publicSettings.HintUnlockSeconds);
    }

    [Fact]
    public async Task UneListeQuiNeCroitPlus_EstRefusee_SansRienEcrire()
    {
        var response = await PutAsync("Daily:HintUnlockDurationsSeconds", "[4, 3, 5, 10]");

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("admin.setting_invalid", await response.Content.ReadAsStringAsync(Ct));
        Assert.Equal(0L, await RowsAsync());
    }

    [Fact]
    public async Task Changer_ParDeuxFois_MetAJourLaMemeLigne()
    {
        await PutAsync("Daily:StreakFreezeMax", "3");
        await PutAsync("Daily:StreakFreezeMax", "4");

        Assert.Equal(1L, await RowsAsync());
        Assert.Equal(4, (await GetOneAsync("Daily:StreakFreezeMax")).Value.GetInt32());
    }

    [Theory]
    [InlineData("Daily:TracksPerChallenge", "0")]
    [InlineData("Daily:TracksPerChallenge", "21")]
    [InlineData("Daily:TracksPerChallenge", "5.5")]
    [InlineData("Daily:TracksPerChallenge", "\"5\"")]
    [InlineData("Daily:TrackCooldownPoolPercent", "9")]
    [InlineData("Daily:TrackCooldownPoolPercent", "91")]
    [InlineData("Daily:RetryScorePercent", "-1")]
    [InlineData("Daily:RetryScorePercent", "101")]
    [InlineData("Daily:RetryScorePercent", "true")]
    [InlineData("Daily:HintsPerChallenge", "6")]
    [InlineData("Daily:HintUnlockDurationsSeconds", "[]")]
    [InlineData("Daily:HintUnlockDurationsSeconds", "5")]
    [InlineData("Daily:HintUnlockDurationsSeconds", "[1, 3, 5, 10, 20]")]
    [InlineData("Daily:HintUnlockDurationsSeconds", "[1, 100]")]
    public async Task ValeurHorsBornesOuDeMauvaisType_400AvecSonCode_RienNEstEcrit(string key, string json)
    {
        var response = await PutAsync(key, json);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("admin.setting_invalid", await response.Content.ReadAsStringAsync(Ct));
        Assert.Equal(0L, await RowsAsync());
    }

    [Fact]
    public async Task ZeroEstUneValeurPermise_QuandLeReglageLAccepte()
    {
        Assert.Equal(HttpStatusCode.OK, (await PutAsync("Daily:RetryScorePercent", "0")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await PutAsync("Daily:StreakFreezeEveryDays", "0")).StatusCode);
    }

    [Fact]
    public async Task DefiPlusGrandQueLePoolTirable_LeGardeRefuse_RienNEstEcrit()
    {
        // 100 morceaux jouables, 90 % en cooldown : 10 tirables hors cooldown.
        Assert.Equal(HttpStatusCode.OK, (await PutAsync("Daily:TrackCooldownPoolPercent", "90")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await PutAsync("Daily:TracksPerChallenge", "10")).StatusCode);

        var response = await PutAsync("Daily:TracksPerChallenge", "11");

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("admin.setting_invalid", await response.Content.ReadAsStringAsync(Ct));
        Assert.Equal(10, (await GetOneAsync("Daily:TracksPerChallenge")).Value.GetInt32());
    }

    [Fact]
    public async Task UnCooldownQuiRendLePoolInsuffisant_LeGardeRefuse_RienNEstEcrit()
    {
        // 100 morceaux jouables, 5 par défi : 90 % en cooldown laisse 10 tirables (assez), mais 20 morceaux par défi n'en laisseraient pas assez à 90 %.
        Assert.Equal(HttpStatusCode.OK, (await PutAsync("Daily:TracksPerChallenge", "15")).StatusCode);

        var response = await PutAsync("Daily:TrackCooldownPoolPercent", "90");

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("admin.setting_invalid", await response.Content.ReadAsStringAsync(Ct));
        Assert.Equal(75, (await GetOneAsync("Daily:TrackCooldownPoolPercent")).Value.GetInt32());
    }

    [Theory]
    [InlineData(5, 100, 75, true)]
    [InlineData(26, 100, 75, false)]
    [InlineData(25, 100, 75, true)]
    [InlineData(1, 0, 75, false)]
    public void PoolProblem_ExigeAssezDeMorceauxHorsCooldown(int tracks, int playable, int percent, bool fits) =>
        Assert.Equal(fits, DailyPoolRules.PoolProblem(tracks, playable, percent) is null);

    [Fact]
    public async Task UneValeurAberranteEnBase_MontreCeQuiSAppliqueVraiment()
    {
        await _game.SetSettingAsync("Daily:RetryScorePercent", "250");

        Assert.Equal(70, (await GetOneAsync("Daily:RetryScorePercent")).Value.GetInt32());
    }

    [Fact]
    public async Task LeRappelDeSerieQuiSeRegleAussi()
    {
        Assert.Equal(HttpStatusCode.OK, (await PutAsync("Daily:StreakLostNudgeMinDays", "4")).StatusCode);
        Assert.Equal(4, (await GetOneAsync("Daily:StreakLostNudgeMinDays")).Value.GetInt32());
        Assert.Equal(HttpStatusCode.BadRequest, (await PutAsync("Daily:StreakLostNudgeMinDays", "366")).StatusCode);
    }

    [Fact]
    public async Task CorpsSansValeur_400_RienNEstEcrit_JamaisUnZeroParDefaut()
    {
        foreach (var body in new[] { "{}", """{"value":null}""" })
        {
            using var content = new StringContent(body, Encoding.UTF8, "application/json");

            var response = await _game.App.Admin().PutAsync($"{Route}/Daily:RetryScorePercent", content, Ct);

            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        }

        Assert.Equal(0L, await RowsAsync());
    }

    [Fact]
    public async Task CleInconnue_404_RienNEstEcrit()
    {
        foreach (var key in new[] { "Daily:Inconnu", "Inconnu", "Daily:GuessTimerSeconds" })
        {
            var response = await PutAsync(key, "5");

            Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
            Assert.Contains("admin.setting_unknown", await response.Content.ReadAsStringAsync(Ct));
        }

        Assert.Equal(0L, await RowsAsync());
    }

    [Fact]
    public async Task ReserveAUnAdmin_401Et403()
    {
        foreach (var method in new[] { HttpMethod.Get, HttpMethod.Put })
        {
            var route = method == HttpMethod.Get ? Route : $"{Route}/Daily:RetryScorePercent";
            using var anonymous = new HttpRequestMessage(method, route) { Content = Body(method) };
            Assert.Equal(HttpStatusCode.Unauthorized, (await _game.Api.CreateClient().SendAsync(anonymous, Ct)).StatusCode);

            using var player = new HttpRequestMessage(method, route) { Content = Body(method) };
            Assert.Equal(HttpStatusCode.Forbidden, (await _game.Api.CreateClient(TestUser.Player).SendAsync(player, Ct)).StatusCode);
        }

        Assert.Equal(0L, await RowsAsync());
    }

    private static StringContent? Body(HttpMethod method) =>
        method == HttpMethod.Put ? new StringContent("""{"value":40}""", Encoding.UTF8, "application/json") : null;
}
