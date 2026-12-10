using Microsoft.Extensions.Caching.Memory;

namespace InSeconds.YouTube;

/// <summary>Une lecture gardée : les détails, la date de lecture chez YouTube, et si la valeur servie a dépassé sa durée de fraîcheur.</summary>
public sealed record CachedVideo(VideoDetails Details, DateTimeOffset ReadAt, bool Stale);

/// <summary>Ce qu'a donné une lecture : les vidéos connues, et pourquoi YouTube n'a pas répondu pour les autres.</summary>
public sealed record VideoReadResult(IReadOnlyDictionary<string, CachedVideo> Videos, bool QuotaExceeded, bool Unavailable);

/// <summary>
/// Le cache des lectures de vidéos (durée, vues, disponibilité) : 24 h de fraîcheur ; une valeur plus ancienne ne sert que si YouTube
/// ne peut pas répondre (quota atteint ou panne), et au plus 7 jours, marquée <see cref="CachedVideo.Stale"/>. Une vidéo absente de la
/// réponse (supprimée, privée) est absente du résultat et retirée du cache. Mémoire seulement, rien n'est jamais écrit en base.
/// Le magasin est un singleton (<see cref="VideoDetailsStore"/>), ce cache est transitoire. Aucun verrou par clé : deux lectures simultanées d'un même
/// identifiant manquant font chacune leur appel et la dernière écriture l'emporte (valeurs immuables, donc sans corruption possible).
/// </summary>
public sealed class VideoDetailsCache(VideoDetailsStore store, IVideoDetailsSource source, TimeProvider time)
{

    public static readonly TimeSpan Freshness = TimeSpan.FromHours(24);

    public static readonly TimeSpan MaxStaleAge = TimeSpan.FromDays(7);

    private MemoryCache _memory => store.Memory;

    public async Task<VideoReadResult> GetAsync(IReadOnlyCollection<string> videoIds, CancellationToken ct)
    {
        var now = time.GetUtcNow();
        var videos = new Dictionary<string, CachedVideo>();
        var toFetch = new List<string>();
        var staleKept = new Dictionary<string, Entry>();

        foreach (var id in videoIds.Distinct())
        {
            if (_memory.TryGetValue(id, out Entry? entry) && entry is not null)
            {
                if (now - entry.ReadAt < Freshness)
                {
                    videos[id] = new CachedVideo(entry.Details, entry.ReadAt, Stale: false);
                    continue;
                }

                staleKept[id] = entry;
            }

            toFetch.Add(id);
        }

        if (toFetch.Count == 0)
        {
            return new VideoReadResult(videos, QuotaExceeded: false, Unavailable: false);
        }

        // Un seul appel groupé : le client découpe lui-même par lots de 50.
        var lookup = await source.GetVideosAsync(toFetch, ct);
        switch (lookup)
        {
            case VideoDetailsLookup.Found found:
                var returned = found.Videos.ToDictionary(v => v.VideoId);
                foreach (var id in toFetch)
                {
                    if (returned.TryGetValue(id, out var details))
                    {
                        Store(details, now);
                        videos[id] = new CachedVideo(details, now, Stale: false);
                    }
                    else
                    {
                        _memory.Remove(id);
                    }
                }

                return new VideoReadResult(videos, QuotaExceeded: false, Unavailable: false);

            default:
                foreach (var (id, entry) in staleKept)
                {
                    if (now - entry.ReadAt <= MaxStaleAge)
                    {
                        videos[id] = new CachedVideo(entry.Details, entry.ReadAt, Stale: true);
                    }
                }

                return new VideoReadResult(videos, lookup is VideoDetailsLookup.QuotaExceeded, lookup is VideoDetailsLookup.Unavailable);
        }
    }

    /// <summary>
    /// Relit ces vidéos chez YouTube sans regarder le cache (la recherche et la revérification hebdomadaire) : les présentes sont gardées, fraîches, les absentes
    /// (supprimées, privées) sont retirées du cache, pour que l'aperçu et la pose ne les acceptent plus. Une panne ou un quota épuisé ne change rien au cache
    /// et ne sert aucune valeur gardée : le résultat est vide avec son motif.
    /// </summary>
    public async Task<VideoReadResult> RefreshAsync(IReadOnlyCollection<string> videoIds, CancellationToken ct)
    {
        var ids = videoIds.Distinct().ToList();
        if (ids.Count == 0)
        {
            return new VideoReadResult(new Dictionary<string, CachedVideo>(), QuotaExceeded: false, Unavailable: false);
        }

        var lookup = await source.GetVideosAsync(ids, ct);
        if (lookup is not VideoDetailsLookup.Found found)
        {
            return new VideoReadResult(new Dictionary<string, CachedVideo>(), lookup is VideoDetailsLookup.QuotaExceeded, lookup is VideoDetailsLookup.Unavailable);
        }

        var now = time.GetUtcNow();
        var returned = found.Videos.GroupBy(v => v.VideoId).ToDictionary(g => g.Key, g => g.First());
        var videos = new Dictionary<string, CachedVideo>();
        foreach (var id in ids)
        {
            if (returned.TryGetValue(id, out var details))
            {
                Store(details, now);
                videos[id] = new CachedVideo(details, now, Stale: false);
            }
            else
            {
                _memory.Remove(id);
            }
        }

        return new VideoReadResult(videos, QuotaExceeded: false, Unavailable: false);
    }

    /// <summary>Garde des détails que l'appelant vient de lire (la recherche), pour que la lecture suivante n'ait pas à les redemander.</summary>
    public void Prime(IEnumerable<VideoDetails> details)
    {
        var now = time.GetUtcNow();
        foreach (var video in details)
        {
            Store(video, now);
        }
    }

    private void Store(VideoDetails details, DateTimeOffset readAt) =>
        _memory.Set(details.VideoId, new Entry(details, readAt), new MemoryCacheEntryOptions { Size = 1, AbsoluteExpirationRelativeToNow = MaxStaleAge });
}

/// <summary>Une entrée gardée par <see cref="VideoDetailsStore"/> : les détails et la date de lecture, rien d'autre.</summary>
internal sealed record Entry(VideoDetails Details, DateTimeOffset ReadAt);

/// <summary>
/// Le magasin mémoire des lectures, en singleton pour que les entrées survivent d'un appel à l'autre. Il est séparé de
/// <see cref="VideoDetailsCache"/> (transitoire) pour ne pas figer le client HTTP typé de YouTube pour toute la vie du processus
/// (rotation des gestionnaires et du DNS, état du coupe-circuit). Instance dédiée, bornée (piège 24) : une entrée pèse 1.
/// </summary>
public sealed class VideoDetailsStore : IDisposable
{
    public const int SizeLimit = 2000;

    internal MemoryCache Memory { get; } = new(new MemoryCacheOptions { SizeLimit = SizeLimit });

    /// <summary>Vide le magasin (remise à zéro de l'hôte de test E2E).</summary>
    public void Clear() => Memory.Clear();

    public void Dispose() => Memory.Dispose();
}
