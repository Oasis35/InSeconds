using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;

namespace InSeconds.Deezer;

/// <summary>
/// Cache de la recherche publique (autocomplétion du jeu) : une même saisie répétée par plusieurs joueurs
/// ne coûte qu'une requête à Deezer, dont le quota est partagé. Décorateur de <see cref="ITrackSearch"/> ;
/// la recherche admin passe par le port brut. Mémoire seulement : une saisie est un texte de joueur, qui n'est jamais écrit en base.
/// Durée : <see cref="DeezerOptions.EffectiveCache"/> (glissante, avec un plafond absolu).
/// </summary>
public sealed class CachedTrackSearch(ITrackSearch inner, IMemoryCache cache, IOptionsMonitor<DeezerOptions> options) : ITrackSearch
{
    public Task<SearchLookup> SearchAsync(string query, int limit, CancellationToken ct = default) => SearchAsync(query, limit, null, ct);

    /// <summary>La même recherche, avec <paramref name="beforeCall"/> attendu avant un appel à Deezer (jamais pour une réponse en mémoire) : le tour d'une lecture en masse.</summary>
    public async Task<SearchLookup> SearchAsync(string query, int limit, Func<CancellationToken, ValueTask>? beforeCall, CancellationToken ct)
    {
        var key = $"deezer:search:{limit}:{query.Trim().ToLowerInvariant()}";
        if (cache.TryGetValue(key, out SearchLookup.Found? cached) && cached is not null)
            return cached;

        if (beforeCall is not null)
            await beforeCall(ct);

        var lookup = await inner.SearchAsync(query, limit, ct);

        // Jamais un échec, ni une recherche sans résultat : un catalogue qui s'enrichit, ou un incident chez
        // Deezer qui renverrait une liste vide en 200, ne doit pas figer « aucun résultat » pendant des heures.
        if (lookup is SearchLookup.Found { Tracks.Count: > 0 } found)
        {
            var (sliding, max) = options.CurrentValue.EffectiveCache();
            cache.Set(key, found, new MemoryCacheEntryOptions { SlidingExpiration = sliding, AbsoluteExpirationRelativeToNow = max, Size = 1 });
        }

        return lookup;
    }
}
