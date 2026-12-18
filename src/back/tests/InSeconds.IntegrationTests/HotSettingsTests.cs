using System.Net;
using System.Net.Http.Json;
using InSeconds.Api.Infrastructure.Settings;
using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Modules.Daily.Application;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.Api.Modules.Social.Application;
using InSeconds.Deezer;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace InSeconds.IntegrationTests;

/// <summary>
/// Piège 58 : un réglage écrit en base (<c>SettingsStore.SetAsync</c>, comme le fait l'admin) est vu **tout de suite**, sans redémarrage.
/// Daily, Social, Playlists, Players, le budget d'appels Deezer et la vérification d'origine passent par leur **consommateur réel** (un service qui
/// vit toute la durée de l'API, ou une requête HTTP) : s'il copiait sa valeur au démarrage, il échouerait ici. Les durées du cache Deezer et le
/// plafond du vote ne sont lus que par le moniteur d'options (leurs consommateurs lisent <c>CurrentValue</c> à chaque appel : c'est
/// <c>HotSettingsTests</c> d'architecture qui le garantit), ce qui ne prouve que le mécanisme de configuration.
/// </summary>
public class HotSettingsTests(PostgresFixture postgres) : IAsyncLifetime
{
    private ApiFactory _api = null!;

    public async ValueTask InitializeAsync()
    {
        _api = new ApiFactory(await postgres.CreateDatabaseAsync());
        // Le démarrage de l'API applique les migrations.
        _ = _api.Services;
    }

    public ValueTask DisposeAsync() => _api.DisposeAsync();

    [Fact]
    public async Task Piege58_Daily_LesReglesDuDefiSuiventLeReglage()
    {
        var rules = _api.Services.GetRequiredService<DailyRules>();
        Assert.Equal(DailyOptions.DefaultRetryScorePercent, rules.RetryScorePercent);
        Assert.Equal(DailyOptions.DefaultHintsPerChallenge, rules.HintsPerChallenge);

        await SetAsync("Daily:RetryScorePercent", 40);
        await SetAsync("Daily:HintsPerChallenge", 4);

        Assert.Equal(40, rules.RetryScorePercent);
        Assert.Equal(4, rules.HintsPerChallenge);
    }

    [Fact]
    public async Task Piege58_Social_LesLimitesDesGroupesSuiventLeReglage()
    {
        var rules = _api.Services.GetRequiredService<SocialRules>();
        Assert.Equal(SocialOptions.DefaultMaxMembersPerGroup, rules.MaxMembers);

        await SetAsync("Social:MaxMembersPerGroup", 20);

        Assert.Equal(20, rules.MaxMembers);
    }

    [Fact]
    public async Task Piege58_Playlists_LeNombreDeMorceauxSuitLeReglage()
    {
        var rules = _api.Services.GetRequiredService<PlaylistsRules>();
        Assert.Equal(PlaylistsOptions.DefaultTracksPerChallenge, rules.TracksPerChallenge);

        await SetAsync("Playlists:TracksPerChallenge", 8);

        Assert.Equal(8, rules.TracksPerChallenge);
    }

    [Fact]
    public async Task Piege58_Players_LesNomsReservesSontReconstruitsAuChangement()
    {
        var reserved = _api.Services.GetRequiredService<IReservedNames>();
        Assert.False(reserved.IsReserved("zzzreserve"));

        await SetAsync("Players:ReservedExact", new[] { "zzzreserve" });

        Assert.True(reserved.IsReserved("zzzreserve"));
    }

    [Fact]
    public async Task Piege58_Deezer_LeMoniteurVoitLaDureeDuCache()
    {
        var options = _api.Services.GetRequiredService<IOptionsMonitor<DeezerOptions>>();
        Assert.Equal(TimeSpan.FromHours(DeezerOptions.DefaultCacheSlidingHours), options.CurrentValue.EffectiveCache().Sliding);

        await SetAsync("Deezer:CacheSlidingHours", 20);

        Assert.Equal(TimeSpan.FromHours(20), options.CurrentValue.EffectiveCache().Sliding);
    }

    [Fact]
    public async Task Piege58_Catalogue_LeMoniteurVoitLePlafondDuVote()
    {
        var options = _api.Services.GetRequiredService<IOptionsMonitor<VoteOptions>>();
        Assert.Equal(VoteOptions.DefaultMaxOpen, options.CurrentValue.EffectiveMaxOpen);

        await SetAsync("Catalogue:Votes:MaxOpen", 12);

        Assert.Equal(12, options.CurrentValue.EffectiveMaxOpen);
    }

    [Fact]
    public async Task Piege58_Securite_LaVerificationDOrigineChangeDeModeSansRedemarrer()
    {
        var client = _api.CreateClient();
        // Observe (défaut) : une origine inconnue passe ; Enforce : la même requête est refusée.
        Assert.Equal(HttpStatusCode.NoContent, (await PostFromForeignOriginAsync(client)).StatusCode);

        await SetAsync("Security:OriginCheck:Mode", "Enforce");

        Assert.Equal(HttpStatusCode.Forbidden, (await PostFromForeignOriginAsync(client)).StatusCode);
    }

    [Fact]
    public async Task Piege58_Deezer_LeBudgetDAppelsSeRemplaceAChaud()
    {
        // L'hôte de test coupe le budget : cette usine le rallume pour que le vrai limiteur serve.
        await using var api = new ApiFactory(
            await postgres.CreateDatabaseAsync(), null, new Dictionary<string, string> { ["Deezer:RequestBudgetEnabled"] = "true" });
        var budget = api.Services.GetRequiredService<DeezerRequestBudget>();
        var ct = TestContext.Current.CancellationToken;

        // Le plus petit budget et la plus petite file : les appels de la fenêtre passent, ceux de la file attendent, le suivant est refusé tout de suite.
        await SetAsync(api, "Deezer:MaxQueuedRequests", DeezerOptions.MinMaxQueuedRequests);
        await SetAsync(api, "Deezer:RequestsPerWindow", DeezerOptions.MinRequestsPerWindow);
        for (var i = 0; i < DeezerOptions.MinRequestsPerWindow; i++)
            Assert.True(await budget.TryAcquireAsync(ct));
        var queued = Enumerable.Range(0, DeezerOptions.MinMaxQueuedRequests).Select(_ => budget.TryAcquireAsync(ct).AsTask()).ToList();
        Assert.False(await budget.TryAcquireAsync(ct));

        // Un budget plus large remplace le limiteur épuisé, sans redémarrage ; ceux de la file passent quand l'ancien se libère.
        await SetAsync(api, "Deezer:RequestsPerWindow", DeezerOptions.MinRequestsPerWindow * 2);
        Assert.True(await budget.TryAcquireAsync(ct));
        Assert.All(await Task.WhenAll(queued).WaitAsync(TimeSpan.FromSeconds(30), ct), Assert.True);
    }

    private static Task<HttpResponseMessage> PostFromForeignOriginAsync(HttpClient client)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/api/client-errors") { Content = JsonContent.Create(new { source = "js", message = "boom" }) };
        request.Headers.Add("Origin", "https://autre-site.example");
        return client.SendAsync(request, TestContext.Current.CancellationToken);
    }

    private Task SetAsync<T>(string key, T value) => SetAsync(_api, key, value);

    private static async Task SetAsync<T>(ApiFactory api, string key, T value)
    {
        await using var scope = api.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<SettingsStore>().SetAsync(key, value, TestContext.Current.CancellationToken);
    }
}
