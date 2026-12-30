using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Catalogue.Persistence.Conversion;

namespace InSeconds.Api.Modules.Catalogue.Persistence.Spotify;

/// <summary>Spotify, tel que la conversion le voit : ses liens (<see cref="SpotifyPlaylistLink"/>) et sa page publique (<see cref="ISpotifyPlaylists"/>).</summary>
public sealed class SpotifyService(ISpotifyPlaylists playlists) : IConvertedService
{
    public PlaylistService Service => PlaylistService.Spotify;

    public bool Recognizes(string input) => SpotifyPlaylistLink.LooksLikeSpotify(input);

    public string? TryGetId(string input) => SpotifyPlaylistLink.TryGetId(input);

    public string CanonicalLink(string id) => SpotifyPlaylistLink.CanonicalLink(id);

    public long StableId(string id) => SpotifyPlaylistLink.StableId(id);

    public Task<SourceLookup> ReadAsync(string id, CancellationToken ct) => playlists.ReadAsync(id, ct);

    public Task<SourceLookup> ReadFreshAsync(string id, CancellationToken ct) => playlists.ReadFreshAsync(id, ct);
}
