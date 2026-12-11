using System.Text.Json;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;

namespace InSeconds.Deezer;

/// <summary>
/// Cache de la lecture d'une playlist (titre, taille et morceaux) : un défi sur une playlist relit la même liste à chaque
/// création, chargement ou partie, et le quota de Deezer est partagé. Décorateur de <see cref="ITrackListSource"/> pour la
/// lecture des modes ; les suggestions et l'admin passent par le port brut (ils veulent l'état du moment).
/// <para>
/// Deux niveaux : la mémoire (<see cref="DeezerCache"/>), puis, quand une <see cref="IPlaylistCacheStore"/> est branchée, une table qui
/// survit aux déploiements. Durée : <see cref="DeezerOptions.EffectiveCache"/> (glissante, avec un plafond absolu) : une playlist
/// supprimée ou rendue privée reste lisible jusqu'à ce plafond. Jamais un échec (<c>Unavailable</c>, piège 16), jamais un
/// « introuvable » (un incident ne doit pas figer l'absence).
/// </para>
/// <para>
/// Une lecture servie par la mémoire ne touche pas la base : la date de dernière lecture d'une ligne n'avance que quand la mémoire est vide. Une playlist lue sans
/// cesse depuis la mémoire peut donc voir sa ligne expirer côté base ; elle y est réécrite à la prochaine lecture chez Deezer.
/// </para>
/// <para>
/// Les adresses d'extrait des morceaux sont signées pour 15 min (piège 14) : elles ne sont jamais gardées, ni en mémoire ni en base. Un morceau
/// qui a un extrait porte <see cref="PreviewNotKept"/> à la place ; celui qui joue redemande une adresse fraîche par <see cref="IPreviewProvider"/>.
/// </para>
/// </summary>
public sealed class CachedTrackListSource(
    ITrackListSource inner, IMemoryCache cache, IOptionsMonitor<DeezerOptions> options, IPlaylistCacheStore? store = null) : ITrackListSource
{
    /// <summary>Ce que porte <see cref="DeezerTrack.PreviewUrl"/> d'un morceau relu du cache : Deezer a un extrait, mais son adresse signée n'est pas gardée.</summary>
    public const string PreviewNotKept = "cache:preview-not-kept";

    /// <summary>Poids d'une liste de 500 morceaux au plus dans le cache (une entrée de recherche pèse 1) ; une liste plus longue pèse ce poids par tranche de 500.</summary>
    internal const int TracksSize = 20;

    public async Task<PlaylistInfoLookup> GetPlaylistInfoAsync(long playlistId, CancellationToken ct = default)
    {
        PlaylistInfoLookup? raw = null;
        var info = await ReadThroughAsync<DeezerPlaylistInfo>(
            $"deezer:playlist:{playlistId}:info", size: 1,
            async () =>
            {
                raw = await inner.GetPlaylistInfoAsync(playlistId, ct);
                return raw is PlaylistInfoLookup.Found found ? found.Playlist : null;
            },
            keep: playlist => playlist, ct);

        // Un échec ou un « introuvable » n'est jamais gardé : on rend la réponse du port brut, déjà obtenue.
        return raw is not null && info is null ? raw : new PlaylistInfoLookup.Found(info!);
    }

    public async Task<TrackListLookup> GetPlaylistTracksAsync(long playlistId, int limit, CancellationToken ct = default)
    {
        TrackListLookup? raw = null;
        var tracks = await ReadThroughAsync<List<DeezerTrack>>(
            $"deezer:playlist:{playlistId}:tracks:{limit}", TracksSize * Math.Max(1, (limit + 499) / 500),
            async () =>
            {
                raw = await inner.GetPlaylistTracksAsync(playlistId, limit, ct);
                return raw is TrackListLookup.Found found ? [.. found.Tracks] : null;
            },
            keep: list => [.. list.Select(t => string.IsNullOrEmpty(t.PreviewUrl) ? t : t with { PreviewUrl = PreviewNotKept })], ct);

        // Un échec ou un « introuvable » n'est jamais gardé : on rend la réponse du port brut, déjà obtenue.
        return raw is not null && tracks is null ? raw : new TrackListLookup.Found(tracks!);
    }

    /// <summary>
    /// Oublie ce que le cache sait de cette playlist (titre, taille et morceaux, aux deux niveaux) : sa prochaine lecture se fait chez Deezer. Appelé quand on
    /// sait qu'elle a changé. <paramref name="limit"/> est celui de la lecture (la clé des morceaux le porte) ; une entrée d'une autre limite expire d'elle-même.
    /// </summary>
    public async Task ForgetPlaylistAsync(long playlistId, int limit, CancellationToken ct = default)
    {
        cache.Remove($"deezer:playlist:{playlistId}:info");
        cache.Remove($"deezer:playlist:{playlistId}:tracks:{limit}");
        if (store is not null)
            await store.RemoveByPrefixAsync($"deezer:playlist:{playlistId}:", ct);
    }

    /// <summary>Le palmarès change tout le temps et ne sert qu'aux suggestions : jamais mis en cache.</summary>
    public Task<TrackListLookup> GetChartTracksAsync(int limit, CancellationToken ct = default) =>
        inner.GetChartTracksAsync(limit, ct);

    /// <summary>Mémoire, puis base, puis la source ; ce qui vient de la source est gardé (sans adresse d'extrait) aux deux niveaux. <c>null</c> : rien de gardable.</summary>
    private async Task<T?> ReadThroughAsync<T>(string key, int size, Func<Task<T?>> load, Func<T, T> keep, CancellationToken ct)
        where T : class
    {
        if (cache.TryGetValue(key, out T? cached) && cached is not null)
            return cached;

        var (sliding, max) = options.CurrentValue.EffectiveCache();

        if (store is not null && await store.GetAsync(key, sliding, max, ct) is { } stored && Deserialize<T>(stored.Json) is { } restored)
        {
            Remember(key, restored, size, sliding, max - stored.Age);
            return restored;
        }

        if (await load() is not { } loaded)
            return null;

        var kept = keep(loaded);
        Remember(key, kept, size, sliding, max);
        if (store is not null)
            await store.SetAsync(key, JsonSerializer.Serialize(kept), sliding, max, ct);

        return loaded;
    }

    private void Remember<T>(string key, T value, int size, TimeSpan sliding, TimeSpan remaining)
        where T : class
    {
        if (remaining <= TimeSpan.Zero)
            return;
        cache.Set(key, value, new MemoryCacheEntryOptions
        {
            SlidingExpiration = sliding < remaining ? sliding : remaining,
            AbsoluteExpirationRelativeToNow = remaining,
            Size = size,
        });
    }

    private static T? Deserialize<T>(string json)
        where T : class
    {
        try
        {
            return JsonSerializer.Deserialize<T>(json);
        }
        catch (JsonException)
        {
            // Une ligne illisible (format changé entre deux versions) est un « absent » : elle sera réécrite.
            return null;
        }
    }
}
