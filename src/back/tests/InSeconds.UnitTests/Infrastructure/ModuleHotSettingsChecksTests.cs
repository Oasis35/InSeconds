using InSeconds.Api.Infrastructure.Settings;
using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Deezer;

namespace InSeconds.UnitTests.Infrastructure;

/// <summary>Les contrôles de cohérence que l'écran Réglages applique aux options de Catalogue et de Deezer, avant d'écrire.</summary>
public class ModuleHotSettingsChecksTests
{
    private readonly SuggestionHotSettingsCheck _suggestions = new();
    private readonly DeezerHotSettingsCheck _deezer = new();

    [Fact]
    public void PartsVisees_Vides_SontValides_ParDefaut() =>
        Assert.Empty(_suggestions.Problems(new SuggestionOptions()));

    [Theory]
    [InlineData(new[] { 15, 25, 30, 20, 10 }, true)]
    [InlineData(new[] { 20, 20, 20, 20, 20 }, true)]
    [InlineData(new[] { 10, 10, 10, 10 }, false)]
    [InlineData(new[] { 30, 30, 30, 30, -20 }, false)]
    [InlineData(new[] { 10, 10, 10, 10, 10 }, false)]
    public void PartsVisees_UneParTranche_Positives_QuiFontCent(int[] targets, bool valid) =>
        Assert.Equal(valid, _suggestions.Problems(new SuggestionOptions { YearTargetPercents = [.. targets] }).Count == 0);

    [Fact]
    public void Deezer_ParDefaut_EstCoherent() =>
        Assert.Empty(_deezer.Problems(new DeezerOptions()));

    [Fact]
    public void Deezer_PlafondDuCache_SousLaDureeGlissante_EstRefuse()
    {
        Assert.Single(_deezer.Problems(new DeezerOptions { CacheSlidingHours = 48, CacheMaxHours = 24 }));
        Assert.Empty(_deezer.Problems(new DeezerOptions { CacheSlidingHours = 24, CacheMaxHours = 24 }));
    }

    [Theory]
    [InlineData(35, 5, true)]
    [InlineData(50, 5, true)]
    [InlineData(51, 5, false)]
    [InlineData(200, 5, false)]
    [InlineData(120, 12, true)]
    [InlineData(121, 12, false)]
    public void Deezer_BudgetDAppels_NeDepassePasLePlafondDeDeezer(int calls, int windowSeconds, bool valid) =>
        Assert.Equal(valid, _deezer.Problems(new DeezerOptions { RequestsPerWindow = calls, RequestWindowSeconds = windowSeconds }).Count == 0);

    [Fact]
    public void UnProblemDejaPresent_NEstPasUnProblemNeuf_ParLeMoteur()
    {
        // Le moteur ne retient que ce que la valeur ajoute : un budget déjà trop haut en base n'empêche pas de régler le cache.
        var before = new DeezerOptions { RequestsPerWindow = 200 };
        var after = new DeezerOptions { RequestsPerWindow = 200, CacheSlidingHours = 20 };

        Assert.Equal(_deezer.Problems(before), _deezer.Problems(after));
    }
}
