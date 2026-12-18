using InSeconds.Api.Modules.Daily.Application;
using InSeconds.Api.Modules.Daily.Domain;
using InSeconds.UnitTests.Support;
using Microsoft.Extensions.Logging.Abstractions;

namespace InSeconds.UnitTests.Daily;

/// <summary>
/// Les règles d'un défi : celles qu'il a figées à sa génération (seconde tentative, indices), ou, pour un défi d'avant leur ajout, les réglages en vigueur.
/// Un réglage changé après la génération ne touche donc jamais un défi qui a ses règles.
/// </summary>
public class ChallengeRulesTests
{
    private static DailyRules Live(DailyOptions options) => new(new FixedOptionsMonitor<DailyOptions>(options), NullLogger<DailyRules>.Instance);

    [Fact]
    public void UnDefiAvecSesReglesFigees_NeSuitPasLesReglagesChangesEnsuite()
    {
        var challenge = DailyChallenge.Create(new DateOnly(2026, 12, 18), ChallengeOrigin.Nightly, [1, 2, 3], new ChallengeRulesSnapshot(70, 2, [1m, 3m, 5m, 10m]));
        var live = Live(new DailyOptions { RetryScorePercent = 0, HintsPerChallenge = 5, HintUnlockDurationsSeconds = [8m, 9m, 10m, 11m] });

        var round = live.For(challenge);

        Assert.Equal((70, true, 2), (round.RetryScorePercent, round.RetryEnabled, round.HintsPerChallenge));
        Assert.Equal([1m, 3m, 5m, 10m], round.HintUnlockSeconds);
        Assert.Equal((0, 1, 3), (round.HintLevelAt(0.5m), round.HintLevelAt(1m), round.HintLevelAt(5.5m)));
        // Les réglages en vigueur, eux, ont changé.
        Assert.Equal((0, 5), (live.RetryScorePercent, live.HintsPerChallenge));
    }

    [Fact]
    public void UnDefiSansReglesFigees_SuitLesReglagesEnVigueur()
    {
        var challenge = DailyChallenge.Create(new DateOnly(2026, 12, 18), ChallengeOrigin.Nightly, [1, 2, 3]);
        var live = Live(new DailyOptions { RetryScorePercent = 40, HintsPerChallenge = 4, HintUnlockDurationsSeconds = [2m, 4m] });

        var round = live.For(challenge);

        Assert.Null(challenge.Rules);
        Assert.Equal((40, true, 4), (round.RetryScorePercent, round.RetryEnabled, round.HintsPerChallenge));
        Assert.Equal([2m, 4m], round.HintUnlockSeconds);
    }

    [Fact]
    public void LeDefiGenere_FigeLesReglagesDuMoment()
    {
        var live = Live(new DailyOptions { RetryScorePercent = 55, HintsPerChallenge = 3 });

        var snapshot = live.Snapshot();

        Assert.Equal((55, 3), (snapshot.RetryScorePercent, snapshot.HintsPerChallenge));
        Assert.Equal(DailyOptions.DefaultHintUnlockDurationsSeconds, snapshot.HintUnlockSeconds);
    }

    [Fact]
    public void LeScoreDeLaSecondeTentative_SuitLeDefi_PasLesReglages()
    {
        var challenge = DailyChallenge.Create(new DateOnly(2026, 12, 18), ChallengeOrigin.Nightly, [1], new ChallengeRulesSnapshot(50, 2, [1m, 3m, 5m, 10m]));
        var live = Live(new DailyOptions { RetryScorePercent = 100 });
        var outcome = new InSeconds.Api.Modules.Gameplay.Contracts.RoundOutcome(true, true, 1m);

        Assert.Equal(425, live.For(challenge).Scoring.Score(outcome, isRetry: true));
        Assert.Equal(850, live.Scoring.Score(outcome, isRetry: true));
    }
}
