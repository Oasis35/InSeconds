using System.Collections.Concurrent;
using InSeconds.Api.Modules.Catalogue.Contracts;

namespace InSeconds.Api.Modules.Catalogue.Persistence.Conversion;

/// <summary>Où en sont les conversions qui courent, en mémoire (une seule instance de l'API) : un compte de morceaux par playlist, rien d'un joueur.</summary>
public sealed class ConversionProgressTracker
{
    private readonly ConcurrentDictionary<string, ConversionProgress> _running = new(StringComparer.Ordinal);

    public void Report(string reference, int done, int total) => _running[reference] = new ConversionProgress(done, total);

    public void Done(string reference) => _running.TryRemove(reference, out _);

    public ConversionProgress? Of(string reference) => _running.GetValueOrDefault(reference);
}

public sealed class PlaylistConversions(IEnumerable<IConvertedService> services, ConversionProgressTracker progress) : IPlaylistConversions
{
    public bool IsConvertible(string input) => services.Any(s => s.TryGetId(input) is not null);

    public bool IsOpen(PlaylistService service) => services.Any(s => s.Service == service && s.IsOpen);

    public PlaylistReading? RefusalInRequest(string input) =>
        services.FirstOrDefault(s => s.MustQueue && s.Recognizes(input)) is { } service ? service.RefusalOf(input) ?? new PlaylistReading.PreparationNeeded() : null;

    public async Task<ConversionPreview> PreviewAsync(string input, CancellationToken ct)
    {
        foreach (var service in services)
        {
            if (!service.Recognizes(input))
                continue;
            if (service.TryGetId(input) is not { } id || !service.IsOpen)
            {
                return service.RefusalOf(input) switch
                {
                    PlaylistReading.SourceClosed closed => new ConversionPreview.Closed(closed.Service),
                    PlaylistReading.PrivateLink link => new ConversionPreview.PrivateLink(link.Service),
                    _ => new ConversionPreview.NotConvertible(),
                };
            }

            return await service.ReadAsync(id, ct) switch
            {
                SourceLookup.Found found => new ConversionPreview.Found(service.CanonicalLink(id), found.Playlist.Title, found.Playlist.CoverUrl, found.Playlist.Tracks.Count),
                SourceLookup.NotFound => new ConversionPreview.NotFound(),
                SourceLookup.Unavailable => new ConversionPreview.Unavailable(service.Service),
                SourceLookup.Closed => new ConversionPreview.Closed(service.Service),
            };
        }

        return new ConversionPreview.NotConvertible();
    }

    public ConversionProgress? ProgressOf(string reference) => progress.Of(reference);
}
