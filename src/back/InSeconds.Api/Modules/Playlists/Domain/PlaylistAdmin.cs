using InSeconds.Api.Modules.Catalogue.Contracts;

namespace InSeconds.Api.Modules.Playlists.Domain;

/// <summary>
/// Une playlist déposée par un joueur, vue par l'admin : un créateur et une playlist (un même identifiant Deezer peut avoir plusieurs créateurs, chacun avec son pool).
/// Décrite par son défi le plus récent ; <see cref="ChallengeId"/> en est l'identifiant dans l'écran (n'importe quel défi de la playlist y mène).
/// </summary>
/// <param name="Kind"><c>deezer</c>, <c>spotify</c> ou <c>hand</c>, comme « Tes playlists ».</param>
/// <param name="LastActivityAt">La dernière partie sur un défi de la playlist, sinon la création de son défi le plus récent (comme « Tes playlists »).</param>
/// <param name="Sessions">Les parties démarrées sur tous les défis de la playlist, quel que soit leur état.</param>
/// <param name="Replaced">Les morceaux du défi le plus récent qui sont la version jouable d'un titre muet.</param>
/// <param name="SentSilent">Les morceaux du défi le plus récent que Deezer a dits sans extrait (l'alerte du créateur).</param>
public sealed record AdminPlaylistRow(
    int ChallengeId, Guid CreatorId, long PlaylistId, string Title, string Kind, DateTimeOffset CreatedAt, DateTimeOffset? LastPlayedAt, DateTimeOffset LastActivityAt, int Challenges, int Sessions,
    int Finished, int Abandoned, int? PlayableAtDraw, int? AnnouncedAtDraw, int Replaced, int SentSilent);

/// <summary>Un morceau figé dans le défi le plus récent de la playlist.</summary>
public sealed record AdminChallengeTrack(
    int Position, long DeezerTrackId, string Artist, string Title, SubstitutionKind? Substitution, long? SubstitutedFromTrackId, DateTimeOffset? SilentNotedAt);

/// <summary>Un morceau du pool stocké chez nous (playlist faite à la main, ou morceaux retrouvés d'une playlist Spotify).</summary>
/// <param name="SourceKey">L'empreinte du morceau perdu qu'il remplace (<see cref="PoolAddition.KeyOf"/>) ; celle du morceau lui-même pour une playlist faite à la main.</param>
public sealed record AdminPoolTrack(long DeezerTrackId, string Artist, string Title, PreviewState State, DateTimeOffset AddedAt, DateTimeOffset? CheckedAt, string SourceKey);

public sealed record AdminPlaylistDetail(AdminPlaylistRow Row, IReadOnlyList<AdminChallengeTrack> Tracks, IReadOnlyList<AdminPoolTrack> Pool);

/// <summary>Le pool d'un créateur sur une playlist : ses morceaux jouables et muets, et la dernière vérification de leurs extraits.</summary>
public sealed record AdminPoolSnapshot(PoolMembers Members, DateTimeOffset? LastCheckedAt);

/// <summary>Une playlist d'un créateur, par l'identifiant qui mène à sa fiche (son défi le plus récent) et son titre.</summary>
public sealed record AdminPlaylistRef(int ChallengeId, string Title);

/// <summary>Les lectures de l'écran Playlists de l'admin. Lecture seule : rien n'est écrit.</summary>
public interface IPlaylistAdminQueries
{
    /// <summary>
    /// Pour ces titres d'origine, les playlists qui les utilisent : celles dont le pool les garde muets, ou dont un défi tiré les a remplacés. Une ligne par créateur et playlist. Un titre sans playlist est absent.
    /// </summary>
    Task<IReadOnlyDictionary<long, IReadOnlyList<AdminPlaylistRef>>> UsedByAsync(IReadOnlyCollection<long> originals, CancellationToken ct);

    /// <summary>Une ligne par créateur et playlist, la plus récemment active d'abord, au plus <paramref name="max"/>.</summary>
    Task<IReadOnlyList<AdminPlaylistRow>> ListAsync(int max, CancellationToken ct);

    /// <summary>La playlist de ce défi (n'importe lequel de ses défis), avec les morceaux de son défi le plus récent et son pool ; <c>null</c> si le défi n'existe pas.</summary>
    Task<AdminPlaylistDetail?> FindAsync(int challengeId, CancellationToken ct);

    /// <summary>L'identifiant Deezer de la playlist de ce défi ; <c>null</c> si le défi n'existe pas.</summary>
    Task<long?> PlaylistIdOfAsync(int challengeId, CancellationToken ct);

    /// <summary>Le journal de cette playlist, la vérification la plus récente d'abord, au plus <paramref name="max"/>.</summary>
    Task<IReadOnlyList<RefreshRunRow>> ListRunsAsync(long playlistId, int max, CancellationToken ct);

    /// <summary>Une ligne du journal de cette playlist et ses morceaux changés ; <c>null</c> si elle n'existe pas (ou est d'une autre playlist).</summary>
    Task<(RefreshRunRow Run, IReadOnlyList<RefreshChangeEntry> Changes)?> FindRunAsync(long playlistId, long runId, CancellationToken ct);

    /// <summary>Les pools stockés de tous les créateurs, par (créateur, playlist).</summary>
    Task<IReadOnlyDictionary<(Guid CreatorId, long PlaylistId), AdminPoolSnapshot>> ListPoolsAsync(CancellationToken ct);
}
