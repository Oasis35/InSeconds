using InSeconds.Api.Infrastructure.Security;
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
/// Piège 58 : un réglage écrit en base (<c>SettingsStore.SetAsync</c>, comme le fait l'admin) est vu **tout de suite** par les services qui vivent
/// toute la durée de l'API (singletons), sans redémarrage. Un cas par module : si l'un d'eux copiait sa valeur au démarrage, il échouerait ici.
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
    public async Task Piege58_Deezer_LaDureeDuCacheSuitLeReglage()
    {
        var options = _api.Services.GetRequiredService<IOptionsMonitor<DeezerOptions>>();
        Assert.Equal(TimeSpan.FromHours(DeezerOptions.DefaultCacheSlidingHours), options.CurrentValue.EffectiveCache().Sliding);

        await SetAsync("Deezer:CacheSlidingHours", 20);

        Assert.Equal(TimeSpan.FromHours(20), options.CurrentValue.EffectiveCache().Sliding);
    }

    [Fact]
    public async Task Piege58_Catalogue_LePlafondDuVoteSuitLeReglage()
    {
        var options = _api.Services.GetRequiredService<IOptionsMonitor<VoteOptions>>();
        Assert.Equal(VoteOptions.DefaultMaxOpen, options.CurrentValue.EffectiveMaxOpen);

        await SetAsync("Catalogue:Votes:MaxOpen", 12);

        Assert.Equal(12, options.CurrentValue.EffectiveMaxOpen);
    }

    [Fact]
    public async Task Piege58_Securite_LeModeDeLaVerificationDOrigineSuitLeReglage()
    {
        var options = _api.Services.GetRequiredService<IOptionsMonitor<OriginCheckOptions>>();
        Assert.Equal(OriginCheckMode.Observe, options.CurrentValue.EffectiveMode);

        await SetAsync("Security:OriginCheck:Mode", "Enforce");

        Assert.Equal(OriginCheckMode.Enforce, options.CurrentValue.EffectiveMode);
    }

    private async Task SetAsync<T>(string key, T value)
    {
        await using var scope = _api.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<SettingsStore>().SetAsync(key, value, TestContext.Current.CancellationToken);
    }
}
