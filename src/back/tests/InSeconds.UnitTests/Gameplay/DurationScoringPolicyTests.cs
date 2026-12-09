using InSeconds.Api.Modules.Gameplay.Contracts;

namespace InSeconds.UnitTests.Gameplay;

/// <summary>Le barème par palier d'écoute, partagé par les modes (le défi du jour en lit les valeurs dans ses réglages).</summary>
public class DurationScoringPolicyTests
{
    private static readonly DurationScore[] Scores = [new(0.5m, 1000), new(1m, 800)];

    private static DurationScoringPolicy Policy(int retryPercent = 70) => new(Scores, retryPercent);

    [Fact]
    public void Score_ArtisteEtTitre_LeBaremeDuPalier() =>
        Assert.Equal(800, Policy().Score(new RoundOutcome(true, true, 1m)));

    [Fact]
    public void Score_UnSeulDesDeux_LaMoitie() =>
        Assert.Equal(500, Policy().Score(new RoundOutcome(true, false, 0.5m)));

    [Fact]
    public void Score_PalierInconnuOuRienDeTrouve_Zero()
    {
        Assert.Equal(0, Policy().Score(new RoundOutcome(true, true, 3m)));
        Assert.Equal(0, Policy().Score(new RoundOutcome(false, false, 0.5m)));
    }

    [Fact]
    public void Score_SecondeTentative_ReduitDuPourcentage() =>
        Assert.Equal(700, Policy(70).Score(new RoundOutcome(true, true, 0.5m), isRetry: true));
}
