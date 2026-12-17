namespace InSeconds.Api.Modules.Playlists.Application;

/// <summary>Où se place une partie terminée parmi celles du même lien : sa place (les égalités partagent la meilleure) et le nombre de parties terminées. Des nombres seulement, jamais un joueur.</summary>
public sealed record LinkStanding(int Rank, int Total);

/// <summary>
/// Les lectures du jeu par le lien, sans rien charger à modifier. Calculées à chaque appel sur <c>play_sessions</c> : rien n'est stocké, et un joueur effacé
/// disparaît du classement. La place est celle du moment de la lecture : deux parties qui se terminent en même temps ne se voient pas encore, c'est un repère.
/// </summary>
public interface IPlaylistPlayQueries
{
    /// <summary>
    /// La place d'un score parmi les parties **terminées** de ce lien (les autres parties que <paramref name="sessionId"/>, la partie comptée avec son score) :
    /// classement anonyme, sans identifiant de joueur. Une partie abandonnée ne compte pas.
    /// </summary>
    Task<LinkStanding> StandingAsync(int challengeId, int sessionId, int score, CancellationToken ct);

    /// <summary>Le score que le créateur a fait sur son propre lien (sa partie terminée), ou <c>null</c> : le « score à battre » d'un ami.</summary>
    Task<int?> CreatorScoreAsync(int challengeId, Guid creatorId, CancellationToken ct);

    /// <summary>Le score des parties **terminées** de ces joueurs sur ce lien (une partie par joueur) ; un joueur sans partie terminée n'y figure pas. Avec <paramref name="until"/> (la fin d'un défi de groupe), seules les parties terminées jusque-là comptent : le classement d'un défi terminé ne bouge plus.</summary>
    Task<IReadOnlyDictionary<Guid, int>> FinishedScoresAsync(int challengeId, IReadOnlyCollection<Guid> playerIds, DateTimeOffset? until, CancellationToken ct);
}
