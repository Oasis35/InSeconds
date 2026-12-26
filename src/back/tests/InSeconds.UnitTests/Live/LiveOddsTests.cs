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
    public void LOrdre_GardeTousLesMorceaux_EtMetLeMalNoteMoinsSouventEnTete()
    {
        var random = new Random(1);
        var feedback = new Dictionary<int, TrackFeedback> { [1] = new(0, 50) };
        var first = 0;
        for (var i = 0; i < 2000; i++)
        {
            var order = LiveOdds.Order([1, 2, 3, 4], feedback, random);
            Assert.Equal([1, 2, 3, 4], order.Order());
            first += order[0] == 1 ? 1 : 0;
        }

        // Un quart des tirages sans vote ; environ 7 % ici (0,23 / 3,23).
        Assert.InRange(first, 80, 220);
    }
}
