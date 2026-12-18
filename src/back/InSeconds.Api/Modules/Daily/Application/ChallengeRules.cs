using InSeconds.Api.Modules.Daily.Domain;
using InSeconds.Api.Modules.Gameplay.Contracts;

namespace InSeconds.Api.Modules.Daily.Application;

/// <summary>
/// Les règles qui s'appliquent à **un défi** : celles qu'il a figées à sa génération (seconde tentative, indices), ou, pour un défi d'avant leur ajout,
/// les réglages en vigueur. Le barème et les paliers restent ceux des réglages (ils ne se changent pas à chaud).
/// </summary>
public sealed class ChallengeRules(DailyRules live, ChallengeRulesSnapshot? snapshot)
{
    /// <summary>Le score de la seconde tentative en pourcentage de la première (0 : pas de seconde tentative).</summary>
    public int RetryScorePercent => snapshot?.RetryScorePercent ?? live.RetryScorePercent;

    /// <summary>Le joueur a-t-il droit à une seconde tentative après une réponse non complète ?</summary>
    public bool RetryEnabled => RetryScorePercent > 0;

    /// <summary>Les indices du défi (0 : aucun).</summary>
    public int HintsPerChallenge => snapshot?.HintsPerChallenge ?? live.HintsPerChallenge;

    public IReadOnlyList<decimal> HintUnlockSeconds => snapshot?.HintUnlockSeconds ?? live.HintUnlockSeconds;

    /// <summary>Le niveau d'indice que cette écoute ouvre (0 : aucun), d'après les seuils de ce défi. <paramref name="listenedSeconds"/> : ce que le serveur a vu (piège 35).</summary>
    public int HintLevelAt(decimal listenedSeconds) => RoundRuleChecks.HintLevelAt(HintUnlockSeconds, listenedSeconds);

    public IScoringPolicy Scoring => new DurationScoringPolicy(live.Options.EffectiveDurationScores, RetryScorePercent);
}
