namespace InSeconds.Api.Modules.Gameplay.Contracts;

/// <summary>
/// Les points d'une réponse : le calcul est partagé par les modes, la manche n'en donne pas. Moins on écoute, plus on
/// gagne.
/// </summary>
public interface IScoringPolicy
{
    /// <param name="outcome">Ce que la manche a donné.</param>
    /// <param name="isRetry">C'est la réponse de la seconde tentative (le score est réduit du pourcentage que le mode donne).</param>
    int Score(RoundOutcome outcome, bool isRetry = false);
}

/// <summary>Un palier d'écoute et ses points (les points de chaque mode, lus dans ses réglages).</summary>
public sealed record DurationScore(decimal Seconds, int Score);

/// <summary>
/// Le barème de départ, partagé par les modes : les paliers d'écoute et les points de chacun (0,5 s : 1000 points, 10 s : 100). Le Daily s'en sert comme
/// valeur par défaut de ses réglages ; les autres modes lisent les réglages en vigueur par <see cref="IRoundRules"/>.
/// </summary>
public static class DurationScale
{
    public static readonly IReadOnlyList<decimal> AllowedSeconds = [0.5m, 1m, 1.5m, 2m, 3m, 5m, 10m];

    public static readonly IReadOnlyList<DurationScore> Scores =
    [
        new(0.5m, 1000), new(1m, 850), new(1.5m, 700), new(2m, 550), new(3m, 400), new(5m, 250), new(10m, 100),
    ];
}

/// <summary>
/// Le barème : rien si ni l'artiste ni le titre n'est trouvé ; un palier inconnu
/// vaut 0 ; artiste et titre = le barème du palier, un seul des deux = la moitié ; à la seconde tentative, le pourcentage de réduction.
/// </summary>
/// <remarks>Le front affiche les points en jeu avec la même règle (<c>daily/domain/stake.ts</c>) : un changement de calcul ici s'y reporte.</remarks>
public sealed class DurationScoringPolicy : IScoringPolicy
{
    private readonly IReadOnlyDictionary<decimal, int> _baseScores;
    private readonly int _retryScorePercent;

    public DurationScoringPolicy(IEnumerable<DurationScore> durationScores, int retryScorePercent)
    {
        ArgumentNullException.ThrowIfNull(durationScores);
        // Un palier écrit deux fois dans les réglages : le dernier l'emporte, sans exception.
        _baseScores = durationScores.GroupBy(d => d.Seconds).ToDictionary(g => g.Key, g => g.Last().Score);
        _retryScorePercent = retryScorePercent;
    }

    public int Score(RoundOutcome outcome, bool isRetry = false)
    {
        ArgumentNullException.ThrowIfNull(outcome);
        if (!outcome.FoundAny || !_baseScores.TryGetValue(outcome.ListenedSeconds, out var baseScore))
            return 0;

        // Arrondi au pair le plus proche (celui de Math.Round), à garder pour que les scores restent comparables d'un jour à l'autre.
        var score = outcome.FoundBoth ? baseScore : (int)Math.Round(baseScore * 0.5);
        if (isRetry)
            score = (int)Math.Round(score * _retryScorePercent / 100m);
        return score;
    }
}
