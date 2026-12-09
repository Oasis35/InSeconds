using InSeconds.Api.Modules.Gameplay.Contracts;

namespace InSeconds.UnitTests.Gameplay;

/// <summary>Les règles de manche partagées par les modes (palier, indice, seconde tentative) : le même verdict pour tous.</summary>
public class RoundRuleChecksTests
{
    private static readonly decimal[] Unlocks = [1m, 3m, 5m, 10m];

    [Theory]
    [InlineData(0.5, 0)]
    [InlineData(1, 1)]
    [InlineData(2.9, 1)]
    [InlineData(3, 2)]
    [InlineData(10, 4)]
    [InlineData(30, 4)]
    public void HintLevelAt_LePlusHautSeuilAtteint(double listened, int expected) =>
        Assert.Equal(expected, RoundRuleChecks.HintLevelAt(Unlocks, (decimal)listened));

    [Fact]
    public void HintLevelAt_SansSeuil_AucunIndice() => Assert.Equal(0, RoundRuleChecks.HintLevelAt([], 10m));

    [Theory]
    [InlineData(true, 0, 1, false, false, true)]
    [InlineData(false, 0, 1, false, false, false)] // seconde tentative fermée
    [InlineData(true, 1, 1, false, false, false)] // déjà une tentative ratée
    [InlineData(true, 0, 0, false, false, false)] // morceau sans extrait
    [InlineData(true, 0, 1, true, false, false)] // réponse vide ou « passer »
    [InlineData(true, 0, 1, false, true, false)] // tout trouvé
    public void CanOfferRetry(bool enabled, int failed, double claimed, bool blank, bool foundBoth, bool expected) =>
        Assert.Equal(expected, RoundRuleChecks.CanOfferRetry(enabled, failed, (decimal)claimed, blank, foundBoth));

    [Theory]
    [InlineData(0, 0, 2, true)]
    [InlineData(0, 2, 2, false)] // stock épuisé
    [InlineData(2, 2, 2, true)] // l'indice déjà pris sur ce morceau est rendu tel quel
    [InlineData(0, 0, 0, false)] // aucun indice dans ce défi
    public void CanTakeHint(int levelOnTrack, int used, int stock, bool expected) =>
        Assert.Equal(expected, RoundRuleChecks.CanTakeHint(levelOnTrack, used, stock));
}
