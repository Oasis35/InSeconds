using System.Text.RegularExpressions;
using InSeconds.Api.Modules.Catalogue.Persistence.Conversion;

namespace InSeconds.Api.Modules.Catalogue.Persistence.AppleMusic;

/// <summary>
/// Reconnaît un lien de playlist Apple Music (<c>music.apple.com/&lt;pays&gt;/playlist/&lt;nom&gt;/pl.…</c>, avec ou sans pays ni nom, ou son lecteur intégré) et en tire
/// l'identifiant (<c>pl.…</c>, <c>pl.u-…</c> pour celle d'un utilisateur). Rien d'autre n'est lu : le texte collé n'est jamais journalisé (piège 36).
/// </summary>
public static partial class AppleMusicPlaylistLink
{
    private const string Host = "music.apple.com";

    /// <summary>Le site, son lecteur intégré, et l'adresse qui mène chacun au site de son pays.</summary>
    private static readonly string[] Hosts = [Host, "embed." + Host, "geo." + Host];

    [GeneratedRegex(@"^pl\.(?:[a-z]{1,4}-)?[A-Za-z0-9]{6,64}$")]
    private static partial Regex IdPattern();

    /// <summary>Le texte désigne-t-il Apple Music (un lien, même sans playlist valide) ? Alors il ne va jamais chez Deezer.</summary>
    public static bool LooksLikeAppleMusic(string input) => TryGetSegments(input) is not null;

    /// <summary>L'identifiant de la playlist, ou <c>null</c> si le texte n'est pas un lien de playlist publique Apple Music.</summary>
    public static string? TryGetId(string input)
    {
        if (TryGetSegments(input) is not { } segments)
            return null;
        var at = Array.FindIndex(segments, IsPlaylist);
        return at >= 0 && at + 1 < segments.Length && IdPattern().IsMatch(segments[^1]) ? segments[^1] : null;
    }

    /// <summary>Le lien d'une playlist de sa propre bibliothèque (<c>/library/playlist/p.…</c>) : personne d'autre ne peut l'ouvrir, il faut d'abord la partager.</summary>
    public static bool IsLibraryLink(string input) =>
        TryGetSegments(input) is { } segments && Array.Exists(segments, s => s.Equals("library", StringComparison.OrdinalIgnoreCase)) && Array.Exists(segments, IsPlaylist);

    /// <summary>
    /// Le lien canonique d'une playlist, que <see cref="TryGetId"/> relit : ce que le défi garde. Toujours la boutique française, qui montre aussi les playlists des autres pays.
    /// </summary>
    public static string CanonicalLink(string playlistId) => $"https://{Host}{PathOf(playlistId)}";

    /// <summary>Le chemin de la page d'une playlist.</summary>
    public static string PathOf(string playlistId) => $"/fr/playlist/{playlistId}";

    /// <summary>L'identifiant stable, toujours négatif, de cette playlist (<see cref="StablePlaylistId"/>), à part de ceux de Spotify.</summary>
    public static long StableId(string playlistId) => StablePlaylistId.Of("apple:" + playlistId);

    private static bool IsPlaylist(string segment) => segment.Equals("playlist", StringComparison.OrdinalIgnoreCase);

    private static string[]? TryGetSegments(string input) =>
        Uri.TryCreate(input.Trim(), UriKind.Absolute, out var uri) && uri.Scheme is "https" or "http" && Hosts.Contains(uri.Host, StringComparer.OrdinalIgnoreCase)
            ? uri.AbsolutePath.Split('/', StringSplitOptions.RemoveEmptyEntries)
            : null;
}
