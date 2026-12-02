using InSeconds.Api.Modules.Daily.Domain;

namespace InSeconds.Api.Modules.Daily.Application;

/// <summary>La partie d'un joueur sur un défi, avec ses réponses (celles qu'il voit en fin de partie).</summary>
public sealed record PlayerSessionRow(SessionStatus Status, int TotalScore, int FreezesUsed, bool FreezeEarned, IReadOnlyList<PlayerAnswerRow> Answers);

public sealed record PlayerAnswerRow(int Position, bool ArtistCorrect, bool TitleCorrect, decimal ListenedSeconds, int Score);

/// <summary>Un défi dont la photo n'est pas encore figée.</summary>
public sealed record UnfrozenChallenge(int ChallengeId, DateOnly Date);

/// <summary>Un défi récent et, s'il est figé, sa photo (contenu JSON et date de calcul).</summary>
public sealed record RecentChallenge(int Id, DateOnly Date, string? SnapshotJson, DateTimeOffset? ComputedAt);

/// <summary>Un défi et ses morceaux, pour l'historique de l'admin.</summary>
public sealed record ChallengeListRow(int Id, DateOnly Date, IReadOnlyList<ChallengeTrackRef> Tracks);

/// <summary>Une partie d'un joueur, pour son historique dans l'admin.</summary>
public sealed record PlayerHistoryRow(DateOnly Date, SessionStatus Status, int TotalScore, int FreezesUsed, bool FreezeEarned);

/// <summary>Les parties d'un jour de défi pour les pages Audience et Jeu de l'admin : par statut, et les joueurs du jour (toute partie, tout statut) dont la toute première.</summary>
public sealed record DaySessionCounts(DateOnly Date, int Completed, int Abandoned, int Expired, int Players, int FirstTimePlayers);

/// <summary>Le score d'une partie terminée et le jour de son défi : de quoi sortir une médiane par jour et une médiane de la période.</summary>
public sealed record DayScore(DateOnly Date, int Score);

/// <summary>Les réponses d'une période : totaux, et le nombre de réponses par palier écouté.</summary>
public sealed record AnswerTotals(int Total, int ArtistFound, int TitleFound, IReadOnlyDictionary<decimal, int> ByListened);

/// <summary>
/// Lectures des statistiques, en agrégats. **Les joueurs effacés n'y figurent pas** : l'effacement (<c>AccountErasure</c>) supprime leurs
/// parties.
/// </summary>
public interface IDailyStatsQueries
{
    Task<IReadOnlyList<ChallengeTrackRef>> GetChallengeTracksAsync(int challengeId, CancellationToken ct);

    /// <summary>La partie de ce joueur sur ce défi ; ses réponses seulement si elle est terminée.</summary>
    Task<PlayerSessionRow?> GetPlayerSessionAsync(int challengeId, Guid playerId, CancellationToken ct);

    /// <summary>Les parties du défi, de tous les joueurs non supprimés.</summary>
    Task<IReadOnlyList<DaySessionRow>> GetSessionsAsync(int challengeId, CancellationToken ct);

    /// <summary>Les scores des parties **terminées** du défi (les joueurs non supprimés) : tout ce qu'il faut à `stats/today`, sans une ligne par partie de tout statut.</summary>
    Task<IReadOnlyList<int>> GetCompletedScoresAsync(int challengeId, CancellationToken ct);

    /// <summary>Les réponses du défi agrégées par morceau, par position ; seulement celles des parties terminées si <paramref name="completedOnly"/>.</summary>
    Task<IReadOnlyDictionary<int, TrackAggregate>> GetTrackAggregatesAsync(int challengeId, bool completedOnly, CancellationToken ct);

    /// <summary>Les défis du jour <paramref name="upTo"/> et avant dont la photo n'est pas figée, du plus ancien au plus récent.</summary>
    Task<IReadOnlyList<UnfrozenChallenge>> ListUnfrozenChallengesAsync(DateOnly upTo, CancellationToken ct);

    /// <summary>Les <paramref name="take"/> défis les plus récents, du plus récent au plus ancien, avec leur photo figée s'ils en ont une.</summary>
    Task<IReadOnlyList<RecentChallenge>> ListRecentChallengesAsync(int take, CancellationToken ct);

    /// <summary>Les défis du <paramref name="from"/> au <paramref name="to"/> compris, du plus récent au plus ancien, avec leur photo figée s'ils en ont une.</summary>
    Task<IReadOnlyList<RecentChallenge>> ListChallengesBetweenAsync(DateOnly from, DateOnly to, CancellationToken ct);

    /// <summary>Tous les défis avec leurs morceaux, du plus récent au plus ancien (l'historique de l'admin).</summary>
    Task<IReadOnlyList<ChallengeListRow>> ListChallengesAsync(CancellationToken ct);

    /// <summary>Les dates de tous les défis, de la plus récente à la plus ancienne.</summary>
    Task<IReadOnlyList<DateOnly>> ListChallengeDatesAsync(CancellationToken ct);

    /// <summary>La date de calcul de la photo figée de chaque jour qui en a une (le plan du site en fait la date de modification du jour).</summary>
    Task<IReadOnlyDictionary<DateOnly, DateTimeOffset>> GetSnapshotDatesAsync(CancellationToken ct);

    /// <summary>Le défi de ce jour et, s'il est figé, sa photo ; vide s'il n'y a pas de défi ce jour-là.</summary>
    Task<RecentChallenge?> FindChallengeWithSnapshotAsync(DateOnly day, CancellationToken ct);

    /// <summary>L'identifiant du défi de ce jour, vide s'il n'y en a pas.</summary>
    Task<int?> FindChallengeIdAsync(DateOnly day, CancellationToken ct);

    /// <summary>
    /// Les joueurs dont la partie de ce défi est la toute première (aucune partie sur un défi d'une date antérieure), quel que soit son statut :
    /// les nouveaux venus du jour.
    /// </summary>
    Task<int> CountFirstTimePlayersAsync(int challengeId, CancellationToken ct);

    /// <summary>Parmi les parties **terminées** de ce défi, celles qui sont la toute première partie du joueur (les autres sont des habitués).</summary>
    Task<int> CountFirstTimeFinishersAsync(int challengeId, CancellationToken ct);

    /// <summary>
    /// Les joueurs d'un jour (une partie, quel que soit son statut) sur les défis de <paramref name="first"/> à <paramref name="last"/>, et
    /// parmi eux ceux qui ont aussi une partie sur le défi du lendemain, cumulés sur toute la période.
    /// </summary>
    Task<NextDayReturn> GetNextDayReturnAsync(DateOnly first, DateOnly last, CancellationToken ct);

    /// <summary>Parties **terminées** par jour de défi, depuis <paramref name="since"/> (les jours sans partie sont absents).</summary>
    Task<IReadOnlyDictionary<DateOnly, int>> GetCompletedCountsByDayAsync(DateOnly since, CancellationToken ct);

    /// <summary>Les parties de chaque jour de défi depuis <paramref name="since"/> (les jours sans partie sont absents), pour les pages Audience et Jeu de l'admin.</summary>
    Task<IReadOnlyList<DaySessionCounts>> GetSessionCountsByDayAsync(DateOnly since, CancellationToken ct);

    /// <summary>Les scores des parties **terminées** des défis depuis <paramref name="since"/>, avec le jour de leur défi.</summary>
    Task<IReadOnlyList<DayScore>> GetCompletedScoresSinceAsync(DateOnly since, CancellationToken ct);

    /// <summary>Les joueurs différents qui ont une partie (tout statut) sur un défi depuis <paramref name="since"/> : les « actifs » d'une période.</summary>
    Task<int> CountPlayersSinceAsync(DateOnly since, CancellationToken ct);

    /// <summary>Les réponses des parties des défis depuis <paramref name="since"/>, tous statuts : trouvé et palier écouté.</summary>
    Task<AnswerTotals> GetAnswerTotalsSinceAsync(DateOnly since, CancellationToken ct);

    /// <summary>
    /// Les jours de défi joués (une partie, tout statut) par ces joueurs, du jour <paramref name="first"/> au jour <paramref name="last"/> compris ;
    /// un joueur sans partie sur la période n'y figure pas.
    /// </summary>
    Task<IReadOnlyDictionary<Guid, IReadOnlyList<DateOnly>>> GetPlayedDatesAsync(IReadOnlyCollection<Guid> playerIds, DateOnly first, DateOnly last, CancellationToken ct);

    /// <summary>Le meilleur score de ce joueur sur ses parties terminées, tous jours confondus ; vide sans partie terminée.</summary>
    Task<int?> GetBestScoreAsync(Guid playerId, CancellationToken ct);

    /// <summary>Parties terminées de ces joueurs ; un joueur sans partie terminée est absent.</summary>
    Task<IReadOnlyDictionary<Guid, int>> GetCompletedCountsByPlayerAsync(IReadOnlyCollection<Guid> playerIds, CancellationToken ct);

    /// <summary>La série stockée de ces joueurs ; un joueur sans ligne n'a pas de série.</summary>
    Task<IReadOnlyDictionary<Guid, StreakRow>> GetStreaksAsync(IReadOnlyCollection<Guid> playerIds, CancellationToken ct);

    /// <summary>
    /// Les réponses des parties **terminées** des défis de <paramref name="since"/> (compris) à <paramref name="before"/> (exclu), tous joueurs non
    /// supprimés confondus, agrégées par palier d'écoute : une requête de comptes, pas une ligne par réponse.
    /// </summary>
    Task<AnswerSpeedHistory> GetAnswerSpeedHistoryAsync(DateOnly since, DateOnly before, CancellationToken ct);

    /// <summary>Les parties de ce joueur sur les défis de ce jour et des suivants, de la plus récente à la plus ancienne.</summary>
    Task<IReadOnlyList<PlayerHistoryRow>> GetPlayerHistoryAsync(Guid playerId, DateOnly since, CancellationToken ct);
}

/// <summary>Joueurs d'un jour, et ceux qui sont revenus le lendemain, cumulés sur une période.</summary>
public sealed record NextDayReturn(int Players, int Returned);
