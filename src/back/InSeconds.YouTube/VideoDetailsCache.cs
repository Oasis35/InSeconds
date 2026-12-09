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
/// Instance de cache dédiée, bornée (piège 24) : une entrée pèse 1. Aucun verrou par clé : deux lectures simultanées d'un même
/// identifiant manquant font chacune leur appel et la dernière écriture l'emporte (valeurs immuables, donc sans corruption possible).
/// </summary>
public sealed class VideoDetailsCache(IVideoDetailsSource source, TimeProvider time) : IDisposable
{
    public const int SizeLimit = 2000;

    public static readonly TimeSpan Freshness = TimeSpan.FromHours(24);

    public static readonly TimeSpan MaxStaleAge = TimeSpan.FromDays(7);

    private readonly MemoryCache _memory = new(new MemoryCacheOptions { SizeLimit = SizeLimit });

    private sealed record Entry(VideoDetails Details, DateTimeOffset ReadAt);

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

    public void Dispose() => _memory.Dispose();
}
