using InSeconds.Api.Modules.Daily.Domain;
using InSeconds.Api.Modules.Gameplay.Contracts;
using Microsoft.Extensions.Options;

namespace InSeconds.Api.Modules.Daily.Application;

/// <summary>
/// Les règles du défi du jour, lues **à chaque appel** dans les réglages (relus à chaud) : paliers, barème, gels.
/// <para>
/// **La seconde tentative et les indices ne se lisent pas ici pour un défi** : <see cref="RetryScorePercent"/>, <see cref="HintsPerChallenge"/>,
/// <see cref="HintUnlockSeconds"/>, <see cref="HintLevelAt"/>, <see cref="RetryEnabled"/> et <see cref="Scoring"/> rendent les réglages en vigueur
/// (<see cref="IRoundRules"/> les exige, le Blind test maison les lit ainsi). Le défi les a figés à sa génération : tout code du Daily passe par
/// <see cref="For(DailyChallenge)"/>, sinon un réglage changé en cours de journée toucherait les parties commencées.
/// </para>
/// </summary>
public sealed class DailyRules(IOptionsMonitor<DailyOptions> options, ILogger<DailyRules> logger) : IRoundRules
{
    // Le dernier réglage incohérent signalé, par problème : une même valeur n'est journalisée qu'une fois (les règles sont lues plusieurs
    // fois par requête), et de nouveau si elle change ou revient après avoir été corrigée.
    private string? _reportedInvalidRetryPercent;

    public DailyOptions Options => options.CurrentValue;

    public IReadOnlyList<decimal> AllowedDurations => Options.EffectiveAllowedDurationsSeconds;

    public IReadOnlyList<DurationScore> DurationScores => Options.EffectiveDurationScores;

    /// <summary>Un palier d'écoute que le joueur peut annoncer (0, le morceau sans extrait, se vérifie à part).</summary>
    public bool IsAllowedDuration(decimal seconds) => RoundRuleChecks.IsAllowedDuration(this, seconds);

    public StreakRules Streak => Options.StreakRules;

    public IScoringPolicy Scoring =>
        new DurationScoringPolicy(Options.EffectiveDurationScores, RetryScorePercent);

    /// <summary>
    /// Le score de la seconde tentative en pourcentage de la première (0 : pas de seconde tentative). Un réglage hors de 0 à 100, changé à chaud,
    /// retombe sur le défaut avec une erreur au journal (le contrôle du démarrage le refuse).
    /// </summary>
    public int RetryScorePercent
    {
        get
        {
            var configured = Options.RetryScorePercent;
            var valid = DailyOptions.IsValidRetryScorePercent(configured);
            if (ReportOnce(ref _reportedInvalidRetryPercent, valid ? null : configured.ToString(System.Globalization.CultureInfo.InvariantCulture)))
                DailyLog.InvalidRetryScorePercent(logger, configured);
            return valid ? configured : DailyOptions.DefaultRetryScorePercent;
        }
    }

    /// <summary>Les indices du défi (0 : aucun). Un réglage hors bornes retombe sur le défaut (le contrôle du démarrage le refuse).</summary>
    public int HintsPerChallenge => Options.EffectiveHintsPerChallenge;

    public IReadOnlyList<decimal> HintUnlockSeconds => Options.EffectiveHintUnlockDurationsSeconds;

    /// <summary>
    /// Le niveau d'indice que cette écoute ouvre : le plus haut dont le seuil est atteint, 0 si aucun (avant le premier seuil, pas d'indice).
    /// <paramref name="listenedSeconds"/> est ce que le serveur a vu, jamais ce que le client annonce (piège 35).
    /// </summary>
    public int HintLevelAt(decimal listenedSeconds) => RoundRuleChecks.HintLevelAt(HintUnlockSeconds, listenedSeconds);

    /// <summary>Le joueur a-t-il droit à une seconde tentative après une réponse non complète ?</summary>
    public bool RetryEnabled => RetryScorePercent > 0;

    /// <summary>Les règles en vigueur, à figer dans le défi qu'on génère.</summary>
    public ChallengeRulesSnapshot Snapshot() => new(RetryScorePercent, HintsPerChallenge, HintUnlockSeconds);

    /// <summary>Les règles d'un défi : ses règles figées, ou les réglages en vigueur pour un défi d'avant leur ajout.</summary>
    public ChallengeRules For(DailyChallenge challenge) => new(this, challenge.Rules);

    /// <summary>Les règles d'un défi dont on ne connaît que les règles figées (vides : les réglages en vigueur).</summary>
    public ChallengeRules For(ChallengeRulesSnapshot? snapshot) => new(this, snapshot);

    /// <summary>
    /// Vrai si ce problème (vide : aucun) est nouveau et doit être journalisé. Un problème réglé efface la mémoire : s'il revient, il est
    /// de nouveau signalé.
    /// </summary>
    private static bool ReportOnce(ref string? reported, string? problem) =>
        Interlocked.Exchange(ref reported, problem) != problem && problem is not null;
}

/// <summary>Les règles de cohérence des réglages, partagées par le contrôle du démarrage et les tests.</summary>
public static class DailyOptionsChecks
{
    /// <summary>Ce qui est faux dans ces réglages (vide si tout va bien).</summary>
    public static IReadOnlyList<string> Problems(DailyOptions options)
    {
        var problems = new List<string>();
        // La colonne est numeric(4,2) : au plus deux décimales, moins de 100 s, sinon le palier relu ne serait plus celui annoncé.
        if (options.AllowedDurationsSeconds is { } durations && !durations.All(DailyOptions.IsStorableDuration))
            problems.Add("Daily:AllowedDurationsSeconds : des paliers positifs, de moins de 100 s, avec au plus deux décimales.");
        if (options.DurationScores is { } scores && scores.Any(s => s.Seconds <= 0 || s.Score < 0))
            problems.Add("Daily:DurationScores : chaque palier doit être positif, avec des points qui ne le sont pas moins.");
        if (!DailyOptions.IsValidTrackCooldownPoolPercent(options.TrackCooldownPoolPercent))
        {
            problems.Add(
                $"Daily:TrackCooldownPoolPercent : de {DailyOptions.MinTrackCooldownPoolPercent} à {DailyOptions.MaxTrackCooldownPoolPercent} % du pool en cooldown.");
        }

        if (!DailyOptions.IsValidRetryScorePercent(options.RetryScorePercent))
            problems.Add("Daily:RetryScorePercent : un pourcentage de 0 (pas de seconde tentative) à 100.");

        if (!DailyOptions.IsValidHintsPerChallenge(options.HintsPerChallenge))
            problems.Add($"Daily:HintsPerChallenge : de 0 (pas d'indice) à {DailyOptions.MaxHintsPerChallenge}.");
        if (options.HintUnlockDurationsSeconds is { } unlocks && !DailyOptions.IsValidHintUnlockDurations(unlocks))
        {
            problems.Add(
                $"Daily:HintUnlockDurationsSeconds : de 1 à {TrackHints.LevelCount} durées positives et strictement croissantes, de moins de 100 s, avec au plus deux décimales.");
        }

        if (options.StreakFreezeEveryDays < 0 || options.StreakFreezeMax < 0 || options.StreakLostNudgeMinDays < 0)
            problems.Add("Daily:StreakFreeze* et StreakLostNudgeMinDays ne peuvent pas être négatifs.");
        return problems;
    }
}

/// <summary>
/// Refuse de démarrer avec des réglages incohérents : mieux vaut une API qui ne démarre pas qu'un barème faux. Le contrôle ne s'applique qu'au démarrage : un réglage changé ensuite, à chaud, ne fait pas tomber les parties en cours. Lancé après le rechargement des réglages (<c>StartAsync</c> suit tous les <c>StartingAsync</c>).
/// </summary>
public sealed class DailyOptionsStartupCheck(DailyRules rules) : IHostedService
{
    public Task StartAsync(CancellationToken cancellationToken)
    {
        var problems = DailyOptionsChecks.Problems(rules.Options);
        return problems.Count == 0
            ? Task.CompletedTask
            : throw new OptionsValidationException(DailyOptions.Section, typeof(DailyOptions), problems);
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}
