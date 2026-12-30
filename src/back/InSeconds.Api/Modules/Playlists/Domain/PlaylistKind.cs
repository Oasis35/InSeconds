using InSeconds.Api.Modules.Catalogue.Contracts;

namespace InSeconds.Api.Modules.Playlists.Domain;

/// <summary>
/// La famille d'une playlist telle que l'API la dit (<c>kind</c>) : le service d'où elle vient, ou « faite à la main ». Un seul endroit la déduit et dit ce qu'elle change ;
/// ces textes sont lus par le front, ne pas les renommer.
/// </summary>
public static class PlaylistKind
{
    public const string Deezer = "deezer";
    public const string Spotify = "spotify";
    public const string AppleMusic = "apple_music";
    public const string Hand = "hand";

    /// <summary>La famille d'un défi : faite à la main, sinon le service de son origine gardée (<c>null</c> pour Deezer).</summary>
    public static string Of(bool handMade, string? originReference) => handMade ? Hand : Of(PlaylistServices.Of(originReference));

    public static string Of(PlaylistService service) => service switch
    {
        PlaylistService.Spotify => Spotify,
        PlaylistService.AppleMusic => AppleMusic,
        _ => Deezer,
    };

    /// <summary>Lue chez un service (elle a une ligne <see cref="PlaylistSource"/>, vérifiée), et non composée chez nous.</summary>
    public static bool HasSource(string kind) => kind != Hand;

    /// <summary>Convertie en morceaux Deezer : elle peut avoir des morceaux perdus, et d'autres que son créateur a retrouvés à la main.</summary>
    public static bool IsConverted(string kind) => kind is Spotify or AppleMusic;

    /// <summary>Son créateur peut avoir des morceaux stockés chez nous (<see cref="PoolAddition"/>).</summary>
    public static bool HasPool(string kind) => kind != Deezer;

    /// <summary>Le nom du service, tel qu'on l'écrit ; <c>null</c> pour une playlist faite à la main.</summary>
    public static string? ServiceNameOf(string kind) => kind switch { Deezer => "Deezer", Spotify => "Spotify", AppleMusic => "Apple Music", _ => null };

    /// <summary>L'origine d'une demande de version jouable pour un titre muet de cette playlist.</summary>
    public static SubstitutionOrigin SubstitutionOriginOf(string kind) => kind switch
    {
        Hand => SubstitutionOrigin.HandMade,
        Spotify => SubstitutionOrigin.SpotifyPlaylist,
        AppleMusic => SubstitutionOrigin.AppleMusicPlaylist,
        _ => SubstitutionOrigin.DeezerPlaylist,
    };
}
