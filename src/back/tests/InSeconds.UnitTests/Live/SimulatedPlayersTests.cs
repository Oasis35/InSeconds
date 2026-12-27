using InSeconds.Api.Modules.Gameplay.Contracts;
using InSeconds.Api.Modules.Live.Domain;

namespace InSeconds.UnitTests.Live;

public class SimulatedPlayersTests
{
    private static IReadOnlyList<SimulatedPlayer> Draw(int count, int percent, int seed = 1, int trackSeconds = 60) =>
        SimulatedPlayers.Draw(count, percent, DurationScale.AllowedSeconds, new DurationScoringPolicy(DurationScale.Scores, 0), TimeSpan.FromSeconds(trackSeconds), new Random(seed));

    [Theory]
    [InlineData(1)]
    [InlineData(6)]
    public void LeNombreDemande_AvecDesNomsDistincts_MarquesBot(int count)
    {
        var names = Draw(count, 50).Select(p => p.Pseudo).ToList();

        Assert.Equal(count, names.Distinct().Count());
        Assert.All(names, name => Assert.EndsWith(" (bot)", name, StringComparison.Ordinal));
    }

    [Theory]
    [InlineData(0, false)]
    [InlineData(100, true)]
    public void LeNiveau_AuxExtremes_NeTrouveRienOuTout(int percent, bool found)
    {
        for (var seed = 0; seed < 50; seed++)
            Assert.All(Draw(6, percent, seed), p =>
                Assert.Equal((found, found, found ? DurationScale.Scores.Single(s => s.Seconds == p.ListenedSeconds).Score : 0), (p.ArtistCorrect, p.TitleCorrect, p.Score)));
    }

    [Fact]
    public void LaReponse_VientApresLEcoute_EtAvantLaFinDuTemps_MemeAuPlusCourt()
    {
        for (var seed = 0; seed < 50; seed++)
        {
            Assert.All(Draw(6, 50, seed, trackSeconds: 20), p =>
            {
                Assert.Contains(p.ListenedSeconds, DurationScale.AllowedSeconds);
                Assert.InRange(p.AnswerTime.TotalSeconds, (double)p.ListenedSeconds, 18);
            });
        }
    }
}
