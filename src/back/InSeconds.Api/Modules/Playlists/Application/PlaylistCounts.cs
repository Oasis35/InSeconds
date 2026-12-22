using InSeconds.Api.Modules.Playlists.Domain;

namespace InSeconds.Api.Modules.Playlists.Application;

/// <summary>
/// Les chiffres d'une playlist (annoncés, jouables, muets sans solution), calculés **une seule fois** pour « Tes playlists » et pour l'écran Playlists de l'admin :
/// les deux montrent les mêmes nombres.
/// </summary>
public static class PlaylistCounts
{
    /// <param name="kind"><c>deezer</c>, <c>spotify</c> ou <c>hand</c>.</param>
    /// <param name="info">La fiche de la source (Deezer, Spotify) ; <c>null</c> pour une playlist faite à la main ou jamais lue.</param>
    /// <param name="pooled">Le pool stocké du créateur, **déjà ajusté des remplacements** ; <c>null</c> sans pool.</param>
    public static (int? Announced, int? Playable, int? Silent) Resolve(string kind, PlaylistSourceInfo? info, PoolCounts? pooled)
    {
        var announced = info?.AnnouncedTracks ?? (pooled is null ? null : pooled.Playable + pooled.Silent);
        // Une playlist convertie : les morceaux que ce créateur a retrouvés à la main s'ajoutent aux jouables et ne sont plus « perdus » (comme au tirage).
        var playable = kind == "spotify" ? info?.PlayableTracks + (pooled?.Playable ?? 0) : info?.PlayableTracks ?? pooled?.Playable;
        var silent = kind == "spotify"
            ? (info?.SilentTracks is { } lost ? Math.Max(0, lost - (pooled?.Playable + pooled?.Silent ?? 0)) + (pooled?.Silent ?? 0) : null)
            : info?.SilentTracks ?? pooled?.Silent;
        return (announced, playable, silent);
    }
}
