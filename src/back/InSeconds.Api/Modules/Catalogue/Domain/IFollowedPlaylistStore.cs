namespace InSeconds.Api.Modules.Catalogue.Domain;

/// <summary>Les playlists Deezer suivies par les suggestions du sas.</summary>
public interface IFollowedPlaylistStore
{
    /// <summary>Les playlists suivies, dans l'ordre où elles ont été ajoutées.</summary>
    Task<IReadOnlyList<FollowedPlaylist>> ListAsync(CancellationToken ct);

    Task<bool> IsFollowedAsync(long deezerPlaylistId, CancellationToken ct);

    Task<int> CountAsync(CancellationToken ct);

    ValueTask AddAsync(FollowedPlaylist playlist, CancellationToken ct);

    /// <summary>Retire cette playlist ; une playlist inconnue est ignorée.</summary>
    Task RemoveAsync(long deezerPlaylistId, CancellationToken ct);

    /// <summary>
    /// Note ce qu'un passage a lu : une requête par playlist (jamais la transaction d'un handler, la tâche appelle Deezer plusieurs secondes).
    /// <paramref name="added"/> : playlist → morceaux déposés dans le sas.
    /// </summary>
    Task RecordRunAsync(IReadOnlyDictionary<long, int> added, DateTimeOffset at, CancellationToken ct);
}
