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
            InfoKey(playlistId), size: 1,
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
            TracksKey(playlistId, limit), TracksWeight(limit),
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
        cache.Remove(InfoKey(playlistId));
        cache.Remove(TracksKey(playlistId, limit));
        if (store is not null)
            await store.RemoveByPrefixAsync($"deezer:playlist:{playlistId}:", ct);
    }

    /// <summary>
    /// Ce que le cache sait de cette playlist, **sans jamais appeler Deezer** : le titre et les morceaux valides (mémoire, puis base) ou, à défaut, ceux de
    /// la dernière lecture même périmée (au plus <see cref="DeezerOptions.EffectiveCacheStale"/> après leur plafond) ; <c>null</c> sans rien. Sert un « Jouer » qui ne
    /// doit pas attendre Deezer : la liste se rafraîchit à côté (<see cref="RefreshPlaylistAsync"/>).
    /// </summary>
    public async Task<CachedPlaylist?> GetCachedPlaylistAsync(long playlistId, int limit, CancellationToken ct = default)
    {
        var infoKey = InfoKey(playlistId);
        var tracksKey = TracksKey(playlistId, limit);
        var info = await TryReadFreshAsync<DeezerPlaylistInfo>(infoKey, 1, ct);
        var tracks = await TryReadFreshAsync<List<DeezerTrack>>(tracksKey, TracksWeight(limit), ct);
        if (info is not null && tracks is not null)
            return new CachedPlaylist(info, tracks, Stale: false);

        var o = options.CurrentValue;
        var (_, max) = o.EffectiveCache();
        var keep = o.EffectiveCacheStale;
        if (store is null || keep <= TimeSpan.Zero)
            return null;

        info ??= await ReadStaleAsync<DeezerPlaylistInfo>(infoKey, max, keep, ct);
        tracks ??= await ReadStaleAsync<List<DeezerTrack>>(tracksKey, max, keep, ct);
        return info is not null && tracks is not null ? new CachedPlaylist(info, tracks, Stale: true) : null;
    }

    /// <summary>
    /// Comme <see cref="GetCachedPlaylistAsync"/>, mais **sans rien écrire** : ni la date de dernière lecture de la ligne en base, ni une remise en mémoire. Pour un écran qui
    /// regarde la playlist sans la jouer : la consulter ne la garde pas plus longtemps en cache.
    /// </summary>
    public async Task<CachedPlaylist?> PeekPlaylistAsync(long playlistId, int limit, CancellationToken ct = default)
    {
        var (info, staleInfo) = await PeekAsync<DeezerPlaylistInfo>(InfoKey(playlistId), ct);
        if (info is null)
            return null;
        var (tracks, staleTracks) = await PeekAsync<List<DeezerTrack>>(TracksKey(playlistId, limit), ct);
        return tracks is null ? null : new CachedPlaylist(info, tracks, staleInfo || staleTracks);
    }

    /// <summary>
    /// Relit la playlist chez Deezer **et remplace** ce que le cache en garde (sans le vider d'abord : l'ancienne liste reste servie pendant la lecture).
    /// <paramref name="force"/> faux : rien à faire si le cache est valide. Un échec de Deezer ne change rien (piège 16) ; une playlist que Deezer ne connaît plus est
    /// oubliée. Jamais d'adresse d'extrait gardée (piège 14).
    /// </summary>
    public async Task<bool> RefreshPlaylistAsync(long playlistId, int limit, bool force, CancellationToken ct = default)
    {
        if (!force
            && await TryReadFreshAsync<DeezerPlaylistInfo>(InfoKey(playlistId), 1, ct) is not null
            && await TryReadFreshAsync<List<DeezerTrack>>(TracksKey(playlistId, limit), TracksWeight(limit), ct) is not null)
            return true;

        var info = await inner.GetPlaylistInfoAsync(playlistId, ct);
        if (info is not PlaylistInfoLookup.Found foundInfo)
        {
            if (info is PlaylistInfoLookup.NotFound)
                await ForgetPlaylistAsync(playlistId, limit, ct);
            return info is PlaylistInfoLookup.NotFound;
        }

        var tracks = await inner.GetPlaylistTracksAsync(playlistId, limit, ct);
        if (tracks is not TrackListLookup.Found foundTracks)
        {
            if (tracks is TrackListLookup.NotFound)
                await ForgetPlaylistAsync(playlistId, limit, ct);
            return tracks is TrackListLookup.NotFound;
        }

        await WriteAsync(InfoKey(playlistId), foundInfo.Playlist, 1, ct);
        await WriteAsync(
            TracksKey(playlistId, limit), foundTracks.Tracks.Select(t => string.IsNullOrEmpty(t.PreviewUrl) ? t : t with { PreviewUrl = PreviewNotKept }).ToList(),
            TracksWeight(limit), ct);
        return true;
    }

    /// <summary>Le palmarès change tout le temps et ne sert qu'aux suggestions : jamais mis en cache.</summary>
    public Task<TrackListLookup> GetChartTracksAsync(int limit, CancellationToken ct = default) =>
        inner.GetChartTracksAsync(limit, ct);

    /// <summary>Mémoire, puis base, puis la source ; ce qui vient de la source est gardé (sans adresse d'extrait) aux deux niveaux. <c>null</c> : rien de gardable.</summary>
    private async Task<T?> ReadThroughAsync<T>(string key, int size, Func<Task<T?>> load, Func<T, T> keep, CancellationToken ct)
        where T : class
    {
        if (await TryReadFreshAsync<T>(key, size, ct) is { } fresh)
            return fresh;

        if (await load() is not { } loaded)
            return null;

        await WriteAsync(key, keep(loaded), size, ct);
        return loaded;
    }

    /// <summary>La valeur valide du cache (mémoire, puis base, remise en mémoire pour ce qui lui reste à vivre), sans appeler la source.</summary>
    private async Task<T?> TryReadFreshAsync<T>(string key, int size, CancellationToken ct)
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

        return null;
    }

    /// <summary>La valeur du cache, valide ou périmée, lue sans rien écrire (la lecture périmée de la base ne touche pas la ligne et rend aussi une valeur encore valide).</summary>
    private async Task<(T? Value, bool Stale)> PeekAsync<T>(string key, CancellationToken ct)
        where T : class
    {
        if (cache.TryGetValue(key, out T? cached) && cached is not null)
            return (cached, false);

        var o = options.CurrentValue;
        var (_, max) = o.EffectiveCache();
        return store is not null && await store.GetStaleAsync(key, max, o.EffectiveCacheStale, ct) is { } stored
            ? (Deserialize<T>(stored.Json), stored.Age > max)
            : (null, false);
    }

    /// <summary>La valeur périmée de la base (jamais mise en mémoire : elle y serait prise pour valide).</summary>
    private async Task<T?> ReadStaleAsync<T>(string key, TimeSpan max, TimeSpan keep, CancellationToken ct)
        where T : class =>
        store is not null && await store.GetStaleAsync(key, max, keep, ct) is { } stored ? Deserialize<T>(stored.Json) : null;

    /// <summary>Garde la valeur, sans adresse d'extrait, aux deux niveaux (la base la garde aussi périmée, selon <see cref="DeezerOptions.EffectiveCacheStale"/>).</summary>
    private async Task WriteAsync<T>(string key, T kept, int size, CancellationToken ct)
        where T : class
    {
        var o = options.CurrentValue;
        var (sliding, max) = o.EffectiveCache();
        Remember(key, kept, size, sliding, max);
        if (store is not null)
            await store.SetAsync(key, JsonSerializer.Serialize(kept), sliding, max, o.EffectiveCacheStale, ct);
    }

    private static string InfoKey(long playlistId) => $"deezer:playlist:{playlistId}:info";

    private static string TracksKey(long playlistId, int limit) => $"deezer:playlist:{playlistId}:tracks:{limit}";

    private static int TracksWeight(int limit) => TracksSize * Math.Max(1, (limit + 499) / 500);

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

/// <summary>Ce que le cache sait d'une playlist : son titre, ses morceaux, et si c'est la dernière lecture <paramref name="Stale">périmée</paramref> (servie faute de mieux).</summary>
public sealed record CachedPlaylist(DeezerPlaylistInfo Info, IReadOnlyList<DeezerTrack> Tracks, bool Stale);
