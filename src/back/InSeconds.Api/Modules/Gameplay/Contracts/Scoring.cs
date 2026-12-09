namespace InSeconds.Api.Modules.Gameplay.Contracts;

/// <summary>
/// Les points d'une réponse : le calcul est partagé par les modes, la manche n'en donne pas. Moins on écoute, plus on
/// gagne.
/// </summary>
public interface IScoringPolicy
{
    /// <param name="outcome">Ce que la manche a donné.</param>
    /// <param name="isRetry">C'est la réponse de la seconde tentative (le score est réduit d'un pourcentage donné par le mode, <c>Daily:RetryScorePercent</c> pour le défi du jour).</param>
    int Score(RoundOutcome outcome, bool isRetry = false);
}

/// <summary>Un palier d'écoute et ses points (au défi du jour, <c>Daily:DurationScores</c>).</summary>
public sealed record DurationScore(decimal Seconds, int Score);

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
