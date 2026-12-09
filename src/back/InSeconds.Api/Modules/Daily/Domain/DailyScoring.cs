using InSeconds.Api.Modules.Gameplay.Contracts;

namespace InSeconds.Api.Modules.Daily.Domain;

/// <summary>
/// Les statistiques d'un morceau, ce que la révélation montre juste après la réponse :
/// la moyenne d'écoute de ceux qui l'ont trouvé, le nombre de ceux qui ne l'ont pas trouvé, et « en combien de temps les autres ont trouvé ».
/// </summary>
public static class TrackAnswerStats
{
    public static AnswerStats Build(PriorAnswerStats prior, RoundOutcome outcome, IEnumerable<decimal> allowedDurations)
    {
        ArgumentNullException.ThrowIfNull(prior);
        ArgumentNullException.ThrowIfNull(outcome);
        var found = outcome.FoundAny;
        var foundCount = prior.FoundCount + (found ? 1 : 0);
        var foundSum = prior.FoundSeconds + (found ? outcome.ListenedSeconds : 0);
        var notFound = prior.NotFoundCount + (found ? 0 : 1);

        var counts = new Dictionary<decimal, int>(prior.FoundCountByDuration);
        if (found)
            counts[outcome.ListenedSeconds] = counts.GetValueOrDefault(outcome.ListenedSeconds) + 1;

        // Un palier par durée autorisée, comptes à 0 compris, dans l'ordre croissant.
        var distribution = allowedDurations.Distinct().OrderBy(d => d)
            .Select(d => new DurationBucket(d, counts.GetValueOrDefault(d)))
            .ToList();

        return new AnswerStats(
            foundCount == 0 ? null : (double)(foundSum / foundCount),
            distribution,
            notFound);
    }
}

/// <summary>Ce que les autres joueurs ont déjà donné sur ce morceau, avant la réponse en cours.</summary>
/// <param name="Total">Réponses déjà enregistrées.</param>
/// <param name="FoundCount">Dont celles où l'artiste ou le titre est trouvé.</param>
/// <param name="FoundSeconds">Somme des durées écoutées de ces réponses.</param>
/// <param name="NotFoundCount">Dont celles où rien n'est trouvé.</param>
/// <param name="FoundCountByDuration">Réponses trouvées, par palier d'écoute.</param>
public sealed record PriorAnswerStats(
    int Total, int FoundCount, decimal FoundSeconds, int NotFoundCount, IReadOnlyDictionary<decimal, int> FoundCountByDuration)
{
    public static PriorAnswerStats None { get; } = new(0, 0, 0, 0, new Dictionary<decimal, int>());
}

/// <summary>Une barre de l'histogramme : le palier d'écoute et le nombre de joueurs qui ont trouvé à ce palier.</summary>
public sealed record DurationBucket(decimal Seconds, int Count);

public sealed record AnswerStats(
    double? AverageSecondsWhenFound, IReadOnlyList<DurationBucket> GuessTimeDistribution, int NotFoundCount);
