using InSeconds.Api.Modules.Runs.Domain;

namespace InSeconds.Api.Modules.Runs.Application;

/// <summary>La partie d'un joueur sur un défi, telle que le lien et l'accueil la voient.</summary>
public sealed record RunSessionEntry(int SessionId, string ChallengeCode, RunSessionStatus Status);

/// <summary>Le défi d'ami à rappeler sur l'accueil : la playlist, son auteur et la fin de sa validité.</summary>
public sealed record RunReceivedEntry(int ChallengeId, string Code, Guid? AuthorId, DateTimeOffset ExpiresAt);

public interface IRunsQueries
{
    /// <summary>La partie en cours la plus récente de ce joueur, toutes playlists confondues.</summary>
    Task<RunSessionEntry?> FindPendingSessionAsync(Guid playerId, CancellationToken ct);

    /// <summary>Le défi d'ami reçu le plus récent de ce joueur qui reste à jouer : ni refusé, ni expiré, ni déjà joué.</summary>
    Task<RunReceivedEntry?> FindPendingReceivedChallengeAsync(Guid playerId, DateTimeOffset now, CancellationToken ct);

    /// <summary>La partie de ce joueur sur ce défi.</summary>
    Task<RunSessionEntry?> FindSessionAsync(int challengeId, Guid playerId, CancellationToken ct);

    Task<RunRecord?> FindRecordAsync(Guid playerId, CancellationToken ct);

    /// <summary>
    /// Ce que ce joueur a entendu dans ses <paramref name="maxGames"/> parties les plus récentes (toutes, abandonnées comprises), hors la playlist
    /// <paramref name="exceptChallengeId"/> : ses morceaux répondus (un morceau retiré sans extrait n'a pas été entendu) et les thèmes de ses manches,
    /// du plus récent au plus ancien. La mémoire de la diversité du tirage (<see cref="RunDiversity"/>) : lue dans ses parties, rien n'est stocké à part.
    /// </summary>
    Task<RunHeardHistory> GetHeardHistoryAsync(Guid playerId, int? exceptChallengeId, int maxGames, CancellationToken ct);

    /// <summary>Le niveau de ce joueur ; vide avant sa première partie finie.</summary>
    Task<RunLevel?> FindLevelAsync(Guid playerId, CancellationToken ct);

    /// <summary>
    /// Les points de chaque morceau de la partie finie (vies épuisées) de ce joueur sur ce défi, par position ; <c>null</c> s'il ne l'a pas finie
    /// (le fantôme d'un ami).
    /// </summary>
    Task<IReadOnlyDictionary<int, int>?> FindFinishedPointsAsync(int challengeId, Guid playerId, CancellationToken ct);

    /// <summary>Les parties terminées (vies épuisées) de ce défi, avec leurs réponses, en lecture seule : la comparaison.</summary>
    Task<IReadOnlyList<RunSession>> ListFinishedSessionsAsync(int challengeId, CancellationToken ct);
}
