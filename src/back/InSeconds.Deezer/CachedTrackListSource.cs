using Microsoft.Extensions.Caching.Memory;

namespace InSeconds.Deezer;

/// <summary>
/// Cache de la lecture d'une playlist (titre, taille et morceaux) : un défi sur une playlist relit la même liste à chaque
/// création, chargement ou partie, et le quota de Deezer est partagé. Décorateur de <see cref="ITrackListSource"/> pour la
/// lecture des modes ; les suggestions et l'admin passent par le port brut (ils veulent l'état du moment).
/// Gardé <see cref="DeezerCache.Ttl"/> : une playlist supprimée ou rendue privée reste lisible jusqu'à ce délai. Jamais un
/// échec (<c>Unavailable</c>, piège 16), jamais un « introuvable » (un incident ne doit pas figer l'absence).
/// Les adresses d'extrait des morceaux sont signées pour 15 min (piège 14) : elles ne servent ici qu'à savoir si Deezer a
/// un extrait ; celui qui joue redemande une adresse fraîche par <see cref="IPreviewProvider"/>, jamais mise en cache.
/// </summary>
public sealed class CachedTrackListSource(ITrackListSource inner, IMemoryCache cache) : ITrackListSource
{
    /// <summary>Poids d'une liste de morceaux dans le cache (une entrée de recherche pèse 1) : jusqu'à 500 morceaux.</summary>
    internal const int TracksSize = 20;

    public async Task<PlaylistInfoLookup> GetPlaylistInfoAsync(long playlistId, CancellationToken ct = default)
    {
        var key = $"deezer:playlist:{playlistId}:info";
        if (cache.TryGetValue(key, out PlaylistInfoLookup.Found? cached) && cached is not null)
            return cached;

        var lookup = await inner.GetPlaylistInfoAsync(playlistId, ct);
        if (lookup is PlaylistInfoLookup.Found found)
            cache.Set(key, found, new MemoryCacheEntryOptions { AbsoluteExpirationRelativeToNow = DeezerCache.Ttl, Size = 1 });

        return lookup;
    }

    public async Task<TrackListLookup> GetPlaylistTracksAsync(long playlistId, int limit, CancellationToken ct = default)
    {
        var key = $"deezer:playlist:{playlistId}:tracks:{limit}";
        if (cache.TryGetValue(key, out TrackListLookup.Found? cached) && cached is not null)
            return cached;

        var lookup = await inner.GetPlaylistTracksAsync(playlistId, limit, ct);
        if (lookup is TrackListLookup.Found found)
            cache.Set(key, found, new MemoryCacheEntryOptions { AbsoluteExpirationRelativeToNow = DeezerCache.Ttl, Size = TracksSize });

        return lookup;
    }

    /// <summary>Le palmarès change tout le temps et ne sert qu'aux suggestions : jamais mis en cache.</summary>
    public Task<TrackListLookup> GetChartTracksAsync(int limit, CancellationToken ct = default) =>
        inner.GetChartTracksAsync(limit, ct);
}
