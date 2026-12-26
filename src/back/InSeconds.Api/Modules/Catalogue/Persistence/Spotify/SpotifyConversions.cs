using System.Collections.Concurrent;
using InSeconds.Api.Modules.Catalogue.Contracts;

namespace InSeconds.Api.Modules.Catalogue.Persistence.Spotify;

/// <summary>Où en sont les conversions qui courent, en mémoire (une seule instance de l'API) : un compte de morceaux par playlist, rien d'un joueur.</summary>
public sealed class ConversionProgressTracker
{
    private readonly ConcurrentDictionary<string, ConversionProgress> _running = new(StringComparer.Ordinal);

    public void Report(string reference, int done, int total) => _running[reference] = new ConversionProgress(done, total);

    public void Done(string reference) => _running.TryRemove(reference, out _);

    public ConversionProgress? Of(string reference) => _running.GetValueOrDefault(reference);
}

public sealed class SpotifyConversions(ISpotifyPlaylists spotify, ConversionProgressTracker progress) : IPlaylistConversions
{
    public bool IsConvertible(string input) => SpotifyPlaylistLink.TryGetId(input) is not null;

    public async Task<ConversionPreview> PreviewAsync(string input, CancellationToken ct)
    {
        if (SpotifyPlaylistLink.TryGetId(input) is not { } id)
            return new ConversionPreview.NotConvertible();
        return await spotify.ReadAsync(id, ct) switch
        {
            SpotifyLookup.Found found => new ConversionPreview.Found(
                SpotifyPlaylistLink.CanonicalLink(id), found.Playlist.Title, found.Playlist.CoverUrl, found.Playlist.Tracks.Count),
            SpotifyLookup.NotFound => new ConversionPreview.NotFound(),
            _ => new ConversionPreview.Unavailable(),
        };
    }

    public ConversionProgress? ProgressOf(string reference) => progress.Of(reference);
}
