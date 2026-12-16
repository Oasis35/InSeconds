using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Catalogue.Persistence.Spotify;

namespace InSeconds.Api.Modules.Catalogue.Persistence;

/// <summary>
/// Aiguille la lecture d'une playlist : un lien Spotify (<see cref="SpotifyPlaylistLink"/>) est lu chez Spotify puis converti en morceaux Deezer
/// (<see cref="SpotifyPlaylistSource"/>), tout le reste est une playlist Deezer (<see cref="DeezerPlaylistSource"/>). Les adresses d'extrait sont toujours celles de Deezer.
/// </summary>
public sealed class PlaylistSourceRouter(DeezerPlaylistSource deezer, SpotifyPlaylistSource spotify) : IPlaylistSource
{
    public async Task<PlaylistReading> ReadAsync(string input, int maxTracks, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(input);
        ArgumentOutOfRangeException.ThrowIfLessThanOrEqual(maxTracks, 0);

        if (!SpotifyPlaylistLink.LooksLikeSpotify(input))
            return await deezer.ReadAsync(input, maxTracks, ct);

        return SpotifyPlaylistLink.TryGetId(input) is { } id ? await spotify.ReadAsync(id, maxTracks, ct) : new PlaylistReading.NotAPlaylist();
    }

    public async Task<PlaylistReading> ReadCachedAsync(string input, int maxTracks, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(input);
        ArgumentOutOfRangeException.ThrowIfLessThanOrEqual(maxTracks, 0);

        // Spotify n'a pas de cache de lecture : il se relit comme d'habitude.
        return SpotifyPlaylistLink.LooksLikeSpotify(input) ? await ReadAsync(input, maxTracks, ct) : await deezer.ReadCachedAsync(input, maxTracks, ct);
    }

    public Task<bool> RefreshAsync(long deezerPlaylistId, int maxTracks, bool force, CancellationToken ct) => deezer.RefreshAsync(deezerPlaylistId, maxTracks, force, ct);

    public Task<PlaylistPreviews> GetPreviewUrlsAsync(IReadOnlyCollection<long> deezerTrackIds, CancellationToken ct) =>
        deezer.GetPreviewUrlsAsync(deezerTrackIds, ct);

    public Task<PlaylistSearch> SearchTracksAsync(string query, int limit, CancellationToken ct) => deezer.SearchTracksAsync(query, limit, ct);

    public Task<PlaylistTrackLookup> GetTrackAsync(long deezerTrackId, CancellationToken ct) => deezer.GetTrackAsync(deezerTrackId, ct);

    public Task<PlaylistCheck> CheckAsync(long deezerPlaylistId, CancellationToken ct) => deezer.CheckAsync(deezerPlaylistId, ct);

    public Task ForgetAsync(long deezerPlaylistId, int maxTracks, CancellationToken ct) => deezer.ForgetAsync(deezerPlaylistId, maxTracks, ct);
}
