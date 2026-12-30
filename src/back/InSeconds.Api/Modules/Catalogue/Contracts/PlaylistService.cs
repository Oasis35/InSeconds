namespace InSeconds.Api.Modules.Catalogue.Contracts;

/// <summary>Le service d'où vient une playlist lue par <see cref="IPlaylistSource"/>. Les valeurs sont gardées en base (<c>playlist_sources.service</c>) : ne jamais les renuméroter.</summary>
public enum PlaylistService
{
    /// <summary>Le service de base : ses morceaux se jouent tels quels.</summary>
    Deezer = 1,

    /// <summary>Une playlist convertie : chaque morceau est cherché chez Deezer.</summary>
    Spotify = 2,

    /// <summary>Une playlist convertie, comme <see cref="Spotify"/>.</summary>
    AppleMusic = 3,
}

/// <summary>Ce qui distingue les services aux yeux des modes, sans qu'ils lisent un lien : le service d'une origine gardée, et combien de morceaux il rend au plus.</summary>
public static class PlaylistServices
{
    private const string SpotifyHost = "open.spotify.com";

    private const string AppleMusicHost = "music.apple.com";

    /// <summary>Le service de l'origine gardée par un défi (<see cref="PlaylistOrigin.Reference"/>) ; <c>null</c> : une playlist Deezer.</summary>
    public static PlaylistService Of(string? originReference) => originReference switch
    {
        null => PlaylistService.Deezer,
        _ when Uri.TryCreate(originReference, UriKind.Absolute, out var uri) && uri.Host.Equals(AppleMusicHost, StringComparison.OrdinalIgnoreCase) => PlaylistService.AppleMusic,
        _ => PlaylistService.Spotify,
    };

    /// <summary>L'adresse publique d'une playlist convertie (https, chez son service, sans paramètre), à montrer ; <c>null</c> pour une playlist Deezer ou un lien d'ailleurs.</summary>
    public static string? PublicUrlOf(string? originReference) =>
        Uri.TryCreate(originReference, UriKind.Absolute, out var uri) && uri.Scheme == Uri.UriSchemeHttps && uri.Host is SpotifyHost or AppleMusicHost ? uri.GetLeftPart(UriPartial.Path) : null;

    /// <summary>
    /// Le nombre de morceaux qu'un service à convertir rend au plus pour une playlist : une playlist qui en rend autant en a sans doute davantage, qu'on ne peut pas lire.
    /// <c>null</c> pour Deezer, dont la limite de lecture est un réglage du mode.
    /// </summary>
    public static int? TrackLimit(this PlaylistService service) => service switch
    {
        PlaylistService.Spotify => 100,
        PlaylistService.AppleMusic => 300,
        _ => null,
    };
}
