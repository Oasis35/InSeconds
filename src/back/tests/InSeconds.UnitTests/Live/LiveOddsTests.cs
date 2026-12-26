using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Live.Domain;

namespace InSeconds.UnitTests.Live;

/// <summary>Le poids du vote dans le tirage du live : moins souvent, jamais plus du tout.</summary>
public class LiveOddsTests
{
    [Theory]
    [InlineData(0, 0, 1.0)]
    [InlineData(4, 0, 1.0)]
    [InlineData(3, 3, 1.0)]
    [InlineData(0, 1, 0.73)]
    [InlineData(0, 5, 0.43)]
    [InlineData(2, 5, 0.73)]
    public void LePoids_BaisseAvecLesMoinsSouvent_QueLesEncoreCompensent(int more, int less, double expected) =>
        Assert.Equal(expected, LiveOdds.Weight(new TrackFeedback(more, less)), 2);

    [Fact]
    public void TresMalNote_IlGardeSaPartDeChances() => Assert.InRange(LiveOdds.Weight(new TrackFeedback(0, 1_000_000)), LiveOdds.Floor, LiveOdds.Floor + 0.001);

    [Fact]
    public void TresMalNote_IlSauteLaPlupartDesTours_JamaisTous_EtUnMorceauAimeAucun()
    {
        var random = new Random(1);
        var feedback = new Dictionary<int, TrackFeedback> { [1] = new(0, 50), [2] = new(3, 1) };
        var rounds = Enumerable.Range(0, 2000).Select(_ => LiveOdds.SkippingRound(feedback, random)).ToList();

        Assert.All(rounds, skipping => Assert.DoesNotContain(2, skipping));
        // Il passe environ 23 % des tours (le plancher de 20 %, et les votes neutres).
        Assert.InRange(rounds.Count(skipping => skipping.Count == 0), 380, 540);
    }
}
