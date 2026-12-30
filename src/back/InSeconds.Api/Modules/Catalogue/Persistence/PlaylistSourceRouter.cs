using InSeconds.Api.Modules.Catalogue.Contracts;

namespace InSeconds.Api.Modules.Catalogue.Persistence;

/// <summary>
/// Le registre des adaptateurs de source (<see cref="IPlaylistSourceAdapter"/>) : une lecture ou une vérification va à l'adaptateur qui reconnaît le texte collé ou l'origine
/// gardée (Spotify), sinon à celui de repli (Deezer). Les adresses d'extrait, la recherche et la lecture d'un morceau sont toujours celles de Deezer.
/// </summary>
public sealed class PlaylistSourceRouter(IEnumerable<IPlaylistSourceAdapter> adapters, DeezerPlaylistSource deezer) : IPlaylistSource
{
    private readonly IReadOnlyList<IPlaylistSourceAdapter> _adapters = [.. adapters];

    private IPlaylistSourceAdapter ForInput(string input) => _adapters.FirstOrDefault(a => !a.IsFallback && a.Handles(input)) ?? deezer;

    private IPlaylistSourceAdapter ForOrigin(string? originReference) => _adapters.FirstOrDefault(a => !a.IsFallback && a.HandlesOrigin(originReference)) ?? deezer;

    public Task<PlaylistReading> ReadAsync(string input, int maxTracks, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(input);
        ArgumentOutOfRangeException.ThrowIfLessThanOrEqual(maxTracks, 0);
        return ForInput(input).ReadInputAsync(input, maxTracks, ct);
    }

    public Task<PlaylistReading> ReadQueuedAsync(string input, int maxTracks, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(input);
        ArgumentOutOfRangeException.ThrowIfLessThanOrEqual(maxTracks, 0);
        return ForInput(input).ReadInputQueuedAsync(input, maxTracks, ct);
    }

    public Task<PlaylistReading> ReadCachedAsync(string input, int maxTracks, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(input);
        ArgumentOutOfRangeException.ThrowIfLessThanOrEqual(maxTracks, 0);
        return ForInput(input).ReadInputCachedAsync(input, maxTracks, ct);
    }

    public Task<PlaylistContent?> PeekAsync(long playlistId, string? originReference, int maxTracks, CancellationToken ct)
    {
        ArgumentOutOfRangeException.ThrowIfLessThanOrEqual(maxTracks, 0);
        return ForOrigin(originReference).PeekAsync(playlistId, originReference, maxTracks, ct);
    }

    public Task<bool> RefreshAsync(long deezerPlaylistId, int maxTracks, bool force, CancellationToken ct) => deezer.RefreshAsync(deezerPlaylistId, maxTracks, force, ct);

    public Task<PlaylistPreviews> GetPreviewUrlsAsync(IReadOnlyCollection<long> deezerTrackIds, CancellationToken ct) =>
        deezer.GetPreviewUrlsAsync(deezerTrackIds, ct);

    public Task<PlaylistSearch> SearchTracksAsync(string query, int limit, CancellationToken ct) => deezer.SearchTracksAsync(query, limit, ct);

    public Task<PlaylistTrackLookup> GetTrackAsync(long deezerTrackId, CancellationToken ct) => deezer.GetTrackAsync(deezerTrackId, ct);

    public Task<PlaylistCheck> CheckAsync(long playlistId, string? originReference, CancellationToken ct) =>
        ForOrigin(originReference).CheckAsync(playlistId, originReference, ct);

    public Task ForgetAsync(long deezerPlaylistId, int maxTracks, CancellationToken ct) => deezer.ForgetAsync(deezerPlaylistId, maxTracks, ct);
}
