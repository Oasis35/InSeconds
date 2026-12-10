using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

namespace InSeconds.Api.Modules.Catalogue.Persistence.Spotify;

/// <summary>
/// Reconnaît un lien de playlist Spotify (<c>open.spotify.com/playlist/…</c>, avec ou sans <c>intl-xx</c>, <c>embed</c> ou <c>?si=…</c>, ou <c>spotify:playlist:…</c>) et en
/// tire l'identifiant (22 caractères). Rien d'autre n'est lu : le texte collé n'est jamais journalisé (piège 36).
/// </summary>
public static partial class SpotifyPlaylistLink
{
    private const string Host = "open.spotify.com";

    [GeneratedRegex("^[A-Za-z0-9]{22}$")]
    private static partial Regex IdPattern();

    /// <summary>Le texte désigne-t-il Spotify (un lien, même sans identifiant valide) ? Alors il ne va jamais chez Deezer.</summary>
    public static bool LooksLikeSpotify(string input)
    {
        var text = input.Trim();
        if (text.StartsWith("spotify:", StringComparison.OrdinalIgnoreCase))
            return true;
        return Uri.TryCreate(text, UriKind.Absolute, out var uri) && IsSpotifyHost(uri);
    }

    /// <summary>L'identifiant de la playlist, ou <c>null</c> si le texte n'est pas un lien de playlist Spotify.</summary>
    public static string? TryGetId(string input)
    {
        var text = input.Trim();
        if (text.StartsWith("spotify:playlist:", StringComparison.OrdinalIgnoreCase))
            return Valid(text["spotify:playlist:".Length..]);

        if (!Uri.TryCreate(text, UriKind.Absolute, out var uri) || !IsSpotifyHost(uri))
            return null;

        var segments = uri.AbsolutePath.Split('/', StringSplitOptions.RemoveEmptyEntries);
        var at = Array.FindIndex(segments, s => s.Equals("playlist", StringComparison.OrdinalIgnoreCase));
        return at >= 0 && at + 1 < segments.Length ? Valid(segments[at + 1]) : null;
    }

    /// <summary>Le lien canonique d'une playlist, que <see cref="TryGetId"/> relit : ce que le défi garde pour « Tirer 5 autres ».</summary>
    public static string CanonicalLink(string spotifyId) => $"https://{Host}/playlist/{spotifyId}";

    /// <summary>
    /// Un identifiant stable de type <c>long</c> (toujours négatif : jamais celui d'une playlist Deezer) tiré de l'identifiant Spotify, pour que l'historique « déjà tiré »
    /// d'un créateur se range comme celui d'une playlist Deezer.
    /// </summary>
    public static long StableId(string spotifyId)
    {
        var hash = SHA256.HashData(Encoding.ASCII.GetBytes(spotifyId));
        var value = BitConverter.ToUInt64(hash, 0) >> 1;
        return -(long)value - 1;
    }

    private static bool IsSpotifyHost(Uri uri) =>
        uri.Scheme is "https" or "http" && uri.Host.Equals(Host, StringComparison.OrdinalIgnoreCase);

    private static string? Valid(string candidate) => IdPattern().IsMatch(candidate) ? candidate : null;
}
