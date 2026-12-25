namespace InSeconds.Api.Modules.Daily.Domain;

/// <summary>
/// Écritures du module Daily, et les lectures qui les précèdent. Rien n'est enregistré ici : dans un handler Wolverine,
/// la transaction est appliquée par Wolverine (<c>AutoApplyTransactions</c>).
/// </summary>
public interface IDailyStore
{
    /// <summary>
    /// Réserve la génération du défi de ce jour jusqu'à la fin de la transaction : une génération simultanée attend
    /// la fin de la première, puis voit son défi. Sans cela, deux générations qui se croisent calculeraient chacune
    /// un tirage, et la seconde échouerait sur l'index unique de la date.
    /// </summary>
    Task LockGenerationAsync(DateOnly day, CancellationToken ct);

    /// <summary>Le défi de ce jour, s'il existe.</summary>
    Task<DailyChallenge?> FindChallengeAsync(DateOnly day, CancellationToken ct);

    /// <summary>Le défi de cet identifiant, s'il existe.</summary>
    Task<DailyChallenge?> FindChallengeAsync(int challengeId, CancellationToken ct);

    ValueTask AddAsync(DailyChallenge challenge, CancellationToken ct);

    /// <summary>Les morceaux que l'admin impose au défi de ce jour (par identifiant, sans ordre).</summary>
    Task<IReadOnlyList<int>> GetForcedTrackIdsAsync(DateOnly day, CancellationToken ct);

    /// <summary>Remplace les morceaux imposés de ce jour par cette liste (vide : plus aucun).</summary>
    Task ReplaceForcedTracksAsync(DateOnly day, IReadOnlyCollection<int> trackIds, CancellationToken ct);

    /// <summary>Oublie les morceaux imposés des jours avant celui-ci (la génération du jour s'en charge).</summary>
    Task PurgeForcedTracksBeforeAsync(DateOnly day, CancellationToken ct);

    /// <summary>
    /// Gèle les écritures sur les parties jusqu'à la fin de la transaction (verrou de table en lecture seule) : une partie qui démarre ou une réponse
    /// qui arrive attend. Prise par la réparation du défi du jour **avant** de lire <see cref="GetChallengeUsageAsync"/>, pour que l'éligibilité
    /// lue soit celle de l'écriture qui suit.
    /// </summary>
    Task LockSessionWritesAsync(CancellationToken ct);

    /// <summary>Ce que les parties ont pris de ce défi (nombre de parties, en cours, positions touchées), tout statut, sans rien suivre.</summary>
    Task<ChallengeUsage> GetChallengeUsageAsync(int challengeId, CancellationToken ct);

    /// <summary>
    /// Réserve le démarrage d'une partie de ce joueur jusqu'à la fin de la transaction : deux démarrages simultanés (double clic, deux onglets)
    /// se suivent, le second voit la partie du premier et la reprend, au lieu d'échouer sur l'index unique <c>(joueur, défi)</c>.
    /// </summary>
    Task LockPlayerStartAsync(Guid playerId, CancellationToken ct);

    /// <summary>
    /// Passe en <see cref="SessionStatus.Expired"/> les parties de ce joueur restées en cours sur un défi d'un jour **avant** <paramref name="today"/>
    /// (expiration paresseuse : le joueur est parti sans terminer ni abandonner).
    /// </summary>
    Task ExpireStaleSessionsAsync(Guid playerId, DateOnly today, DateTimeOffset now, CancellationToken ct);

    /// <summary>
    /// Passe en <see cref="SessionStatus.Expired"/> les parties **de tous les joueurs** restées en cours sur un défi d'un jour avant
    /// <paramref name="before"/> (la tâche de nuit), et rend leur nombre.
    /// </summary>
    Task<int> ExpireAllStaleSessionsAsync(DateOnly before, DateTimeOffset now, CancellationToken ct);

    /// <summary>Parmi ces joueurs, ceux qui ont une partie sur ce défi, quel que soit son état.</summary>
    Task<IReadOnlyCollection<Guid>> ListPlayersWithSessionAsync(int challengeId, IReadOnlyCollection<Guid> playerIds, CancellationToken ct);

    /// <summary>Parmi ces joueurs, ceux dont la partie sur ce défi est terminée ou abandonnée.</summary>
    Task<IReadOnlyCollection<Guid>> ListPlayersWithFinishedSessionAsync(int challengeId, IReadOnlyCollection<Guid> playerIds, CancellationToken ct);

    /// <summary>
    /// Parmi ces joueurs, la série de ceux dont le dernier défi terminé est celui de <paramref name="lastPlayed"/>, d'au moins
    /// <paramref name="minStreak"/> jours et sans aucun gel.
    /// </summary>
    Task<IReadOnlyDictionary<Guid, int>> ListStreaksWithoutFreezeAsync(
        IReadOnlyCollection<Guid> playerIds, DateOnly lastPlayed, int minStreak, CancellationToken ct);

    /// <summary>La partie de ce joueur sur ce défi, avec ses réponses, suivie pour être modifiée.</summary>
    Task<DailySession?> FindSessionAsync(Guid playerId, int challengeId, CancellationToken ct);

    /// <summary>
    /// La partie de cet identifiant **si elle est à ce joueur** (la ligne d'un autre n'est jamais verrouillée), avec ses réponses, **verrouillée** jusqu'à la fin de la transaction : deux requêtes simultanées sur la
    /// même partie (deux envois de la même réponse, une réponse et un abandon) se suivent au lieu de se croiser.
    /// </summary>
    Task<DailySession?> FindSessionForUpdateAsync(int sessionId, Guid playerId, CancellationToken ct);

    /// <summary>Ajoute la partie et lui attribue tout de suite son identifiant (la réponse de démarrage le porte).</summary>
    ValueTask AddAsync(DailySession session, CancellationToken ct);

    /// <summary>
    /// Réserve la série de ce joueur jusqu'à la fin de la transaction : la complétion d'une partie et le gel offert à la création d'un compte
    /// lisent puis écrivent la même ligne (créée au premier besoin) ; sans cela, deux qui se croisent la créent toutes les deux, et la seconde échoue
    /// sur la clé primaire. À prendre **avant** <see cref="FindStreakAsync"/>.
    /// </summary>
    Task LockStreakAsync(Guid playerId, CancellationToken ct);

    /// <summary>La série de ce joueur, suivie pour être modifiée ; rien s'il n'en a pas encore.</summary>
    Task<DailyStreak?> FindStreakAsync(Guid playerId, CancellationToken ct);

    void Add(DailyStreak streak);

    /// <summary>
    /// Réserve la photo figée de ce défi jusqu'à la fin de la transaction : la tâche de minuit et un recalcul de l'admin qui se croisent se suivent, au
    /// lieu d'insérer deux fois la même ligne.
    /// </summary>
    Task LockDayStatsAsync(int challengeId, CancellationToken ct);

    /// <summary>La photo figée de ce défi, suivie pour être remplacée ; rien si le jour n'est pas figé.</summary>
    Task<DayStatsSnapshot?> FindDayStatsAsync(int challengeId, CancellationToken ct);

    void Add(DayStatsSnapshot snapshot);
}
