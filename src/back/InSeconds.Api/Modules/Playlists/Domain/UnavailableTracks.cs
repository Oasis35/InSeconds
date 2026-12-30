using InSeconds.Api.Modules.Catalogue.Contracts;

namespace InSeconds.Api.Modules.Playlists.Domain;

/// <summary>Un titre d'une playlist qui ne sortira pas dans le jeu : ni extrait, ni version jouable, ni équivalent retrouvé.</summary>
/// <param name="CanFind">Perdu à la conversion d'une playlist (Spotify) : son créateur peut encore le retrouver à la main chez Deezer.</param>
/// <param name="DeezerTrackId">Pour le diagnostic d'un signalement seulement, jamais rendu par l'API ; <c>null</c> : perdu à la conversion, Deezer ne le connaît pas.</param>
public sealed record UnavailableTrack(string Artist, string Title, bool CanFind = false, long? DeezerTrackId = null);

/// <summary>Un morceau du pool stocké chez nous, vu de cette liste. <paramref name="SourceKey"/> : l'empreinte du morceau perdu qu'il remplace (<see cref="PoolAddition.KeyOf"/>).</summary>
public sealed record PooledTrack(long DeezerTrackId, string Artist, string Title, bool Silent, string SourceKey);

/// <summary>
/// Les titres indisponibles d'une playlist, calculés **une seule fois** pour le « i » de « Tes playlists » (<c>GET /api/playlists/{code}/unavailable</c>) et pour la fiche de l'admin :
/// les deux montrent la même liste. Fonction pure : rien n'est lu chez Deezer ni Spotify.
/// </summary>
public static class UnavailableTracks
{
    /// <summary>
    /// Deezer : les titres que la liste en cache donne sans extrait. Convertie (Spotify) : les morceaux perdus que le créateur n'a pas retrouvés, puis les muets de son pool. Faite à la main : les
    /// muets de son pool. Un titre qui a une version jouable n'y est jamais : c'est elle qui sort, et la montrer donnerait une réponse à venir (piège 31). Rien en cache pour une playlist
    /// lue chez un service : <c>null</c>, jamais une conclusion (piège 16).
    /// </summary>
    /// <param name="kind">Voir <see cref="PlaylistKind"/>.</param>
    /// <param name="content">Ce que le cache garde de la liste, remplacements déjà appliqués (<see cref="IPlaylistSource.PeekAsync"/>).</param>
    /// <param name="pool">Le pool du créateur sur cette playlist.</param>
    /// <param name="applied">Les versions jouables des muets du pool.</param>
    public static IReadOnlyList<UnavailableTrack>? Of(
        string kind, PlaylistContent? content, IReadOnlyCollection<PooledTrack> pool, IReadOnlyDictionary<long, SubstitutionInfo> applied)
    {
        ArgumentNullException.ThrowIfNull(pool);
        ArgumentNullException.ThrowIfNull(applied);
        var pooled = pool.Where(p => p.Silent && !applied.ContainsKey(p.DeezerTrackId)).Select(p => new UnavailableTrack(p.Artist, p.Title, DeezerTrackId: p.DeezerTrackId));
        return kind switch
        {
            PlaylistKind.Hand => [.. pooled],
            PlaylistKind.Deezer => content?.Silent is { } silent ? [.. silent.Select(t => new UnavailableTrack(t.Artist, t.Title, DeezerTrackId: t.DeezerTrackId))] : null,
            _ => content?.LostTracks is { } lost
                ? [.. PoolAddition.StillLost(lost, pool.Select(p => p.SourceKey)).Select(l => new UnavailableTrack(l.Artist, l.Title, CanFind: true)), .. pooled]
                : null,
        };
    }
}
