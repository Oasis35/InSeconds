using InSeconds.Api.Modules.Daily.Domain;

namespace InSeconds.Api.Modules.Daily.Application;

/// <summary>L'état du défi du jour pour un joueur (ou personne), lu sans rien écrire.</summary>
/// <param name="SessionStatus">Vide : le joueur n'a pas de partie sur ce défi.</param>
/// <param name="AnswerCount">Morceaux déjà répondus (0 sans partie).</param>
public sealed record TodayRow(int ChallengeId, int TracksCount, SessionStatus? SessionStatus, int AnswerCount, StreakRow? Streak);

/// <summary>Les colonnes de la série, pour calculer la série effective sans charger l'entité.</summary>
public sealed record StreakRow(int CurrentStreak, DateOnly? LastPlayedDate, int Freezes);

/// <summary>Lectures du module Daily, en projections directes.</summary>
/// <summary>La série de ce joueur, telle qu'elle est stockée.</summary>
public sealed record PlayerStreakRow(Guid PlayerId, int CurrentStreak, DateOnly? LastPlayedDate, int Freezes);

public interface IDailyQueries
{
    /// <summary>Parmi ces joueurs, où en est la partie de ceux qui ont commencé ce défi.</summary>
    Task<IReadOnlyDictionary<Guid, SessionStatus>> GetSessionStatusesAsync(int challengeId, IReadOnlyCollection<Guid> playerIds, CancellationToken ct);

    /// <summary>Les séries de ces joueurs (absent : aucune).</summary>
    Task<IReadOnlyList<PlayerStreakRow>> ListStreaksAsync(IReadOnlyCollection<Guid> playerIds, CancellationToken ct);

    /// <summary>Les parties terminées de ces joueurs sur les défis de ces jours (bornes comprises, date du défi : piège 18).</summary>
    Task<IReadOnlyList<FinishedGame>> ListFinishedGamesAsync(IReadOnlyCollection<Guid> playerIds, DateOnly first, DateOnly last, CancellationToken ct);

    /// <summary>Le défi de ce jour et, si un joueur est donné, sa partie et sa série ; rien s'il n'y a pas de défi.</summary>
    Task<TodayRow?> GetTodayAsync(DateOnly day, Guid? playerId, CancellationToken ct);

    /// <summary>
    /// Les règles figées du défi de ce jour : <c>null</c> sans défi, ou pour un défi d'avant leur ajout (les réglages en vigueur s'appliquent alors).
    /// </summary>
    Task<ChallengeRulesSnapshot?> GetRulesOfDayAsync(DateOnly day, CancellationToken ct);

    /// <summary>Ce que les autres joueurs ont répondu sur ce morceau du défi (toutes les parties, quel que soit leur état).</summary>
    Task<PriorAnswerStats> GetPriorAnswerStatsAsync(int challengeId, int position, CancellationToken ct);
}
