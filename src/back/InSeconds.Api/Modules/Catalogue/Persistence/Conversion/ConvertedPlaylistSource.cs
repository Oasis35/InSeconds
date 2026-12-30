using InSeconds.Api.Modules.Catalogue.Contracts;

namespace InSeconds.Api.Modules.Catalogue.Persistence.Conversion;

/// <summary>
/// L'adaptateur de source d'un service à convertir (<see cref="IConvertedService"/>) : il lit la page de la playlist et la confie à <see cref="PlaylistConverter"/>. Le même pour
/// tous les services : chacun n'ajoute que ses liens et sa page.
/// </summary>
public sealed class ConvertedPlaylistSource(IConvertedService service, PlaylistConverter converter) : IPlaylistSourceAdapter
{
    public bool IsFallback => false;

    public bool Handles(string input) => service.Recognizes(input);

    public bool HandlesOrigin(string? originReference) => originReference is not null && service.TryGetId(originReference) is not null;

    /// <summary>
    /// Une requête attend la réponse : un service qui ne se convertit qu'en file (<see cref="IConvertedService.MustQueue"/>) y rend sa dernière conversion, ou
    /// <see cref="PlaylistReading.PreparationNeeded"/>, sans lire sa page.
    /// </summary>
    public async Task<PlaylistReading> ReadInputAsync(string input, int maxTracks, CancellationToken ct)
    {
        if (!service.MustQueue)
            return await ReadAsync(input, maxTracks, ConversionPatience.InRequest, ct);
        if (service.RefusalOf(input) is { } refusal)
            return refusal;
        return await converter.LastAsync(service, service.TryGetId(input)!, LimitOf(maxTracks), ct) is { } last ? new PlaylistReading.Found(last) : new PlaylistReading.PreparationNeeded();
    }

    public Task<PlaylistReading> ReadInputQueuedAsync(string input, int maxTracks, CancellationToken ct) => ReadAsync(input, maxTracks, ConversionPatience.InQueue, ct);

    /// <summary>
    /// La dernière conversion connue, **même périmée**, sans appeler ni le service ni Deezer : le ▶ d'une playlist déjà lue part tout de suite ; la vérification en file la remet à
    /// jour à côté quand la page a changé. Sans rien de gardé, la lecture ordinaire, ou <see cref="PlaylistReading.PreparationNeeded"/> pour un service qui ne se convertit qu'en file.
    /// </summary>
    public async Task<PlaylistReading> ReadInputCachedAsync(string input, int maxTracks, CancellationToken ct)
    {
        if (service.TryGetId(input) is not { } id)
            return service.RefusalOf(input) ?? new PlaylistReading.NotAPlaylist();
        // Avant l'interrupteur : une playlist déjà lue se retire encore, service fermé.
        if (await converter.KeptAsync(service, id, LimitOf(maxTracks), ct) is { } kept)
            return new PlaylistReading.Found(kept);
        return await ReadInputAsync(input, maxTracks, ct);
    }

    /// <summary>La dernière conversion connue, même périmée, avec ses remplacements **lus sans toucher leur date** : aucune page lue, aucune recherche, aucune conversion.</summary>
    public async Task<PlaylistContent?> PeekAsync(long playlistId, string? originReference, int maxTracks, CancellationToken ct) =>
        originReference is not null && service.TryGetId(originReference) is { } id ? await converter.PeekAsync(service, id, LimitOf(maxTracks), ct) : null;

    /// <summary>
    /// L'état d'aujourd'hui de la playlist par **une seule lecture de page** (jamais les recherches chez Deezer de la conversion) : le nombre de morceaux lus (au plus
    /// <see cref="PlaylistServices.TrackLimit"/> : le service ne rend rien au-delà) et une empreinte de leurs artistes et titres, qui change quand un morceau est ajouté, retiré ou
    /// remplacé. Une page illisible ne conclut rien (piège 16).
    /// </summary>
    public async Task<PlaylistCheck> CheckAsync(long playlistId, string? originReference, CancellationToken ct)
    {
        if (originReference is null || service.TryGetId(originReference) is not { } id)
            return new PlaylistCheck.Unavailable();
        return await service.ReadFreshAsync(id, ct) switch
        {
            SourceLookup.Found found => new PlaylistCheck.Found(found.Playlist.Tracks.Count, PlaylistConverter.Fingerprint(found.Playlist)),
            SourceLookup.NotFound => new PlaylistCheck.NotFound(),
            SourceLookup.Unavailable => new PlaylistCheck.Unavailable(),
            SourceLookup.Closed => new PlaylistCheck.Closed(),
        };
    }

    private async Task<PlaylistReading> ReadAsync(string input, int maxTracks, ConversionPatience patience, CancellationToken ct)
    {
        if (service.TryGetId(input) is not { } id)
            return service.RefusalOf(input) ?? new PlaylistReading.NotAPlaylist();
        return await service.ReadAsync(id, ct) switch
        {
            SourceLookup.Found found => await converter.ConvertAsync(service, found.Playlist, LimitOf(maxTracks), patience, ct),
            SourceLookup.NotFound => new PlaylistReading.NotFound(),
            SourceLookup.Unavailable => new PlaylistReading.SourceUnavailable(service.Service),
            SourceLookup.Closed => new PlaylistReading.SourceClosed(service.Service),
        };
    }

    private int LimitOf(int maxTracks) => Math.Min(maxTracks, service.Service.TrackLimit() ?? maxTracks);
}
