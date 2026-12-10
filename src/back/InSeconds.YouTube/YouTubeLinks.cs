using System.Text.RegularExpressions;

namespace InSeconds.YouTube;

/// <summary>
/// Analyse d'un lien de vidéo YouTube collé par un admin. Liste fermée d'hôtes comparés exactement (jamais un « se termine par »,
/// qui laisserait passer <c>youtube.com.evil.com</c>), schéma http ou https, aucun identifiant d'utilisateur dans l'adresse.
/// Une adresse de playlist ou de chaîne n'est pas une vidéo : refusée.
/// </summary>
public static partial class YouTubeLinks
{
    private static readonly HashSet<string> WatchHosts = new(StringComparer.OrdinalIgnoreCase)
    {
        "youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com",
    };

    private static readonly HashSet<string> EmbedHosts = new(StringComparer.OrdinalIgnoreCase)
    {
        "youtube-nocookie.com", "www.youtube-nocookie.com",
    };

    private static readonly string[] PathPrefixes = ["shorts", "embed", "live"];

    /// <summary>
    /// Lit l'identifiant (11 caractères) d'une vidéo dans un lien YouTube, ou accepte un identifiant seul.
    /// Retourne <c>false</c> et un identifiant vide pour tout le reste.
    /// </summary>
    public static bool TryParseVideoId(string? input, out string videoId)
    {
        videoId = "";
        var text = input?.Trim();
        if (string.IsNullOrEmpty(text))
            return false;

        if (VideoIdPattern().IsMatch(text))
        {
            videoId = text;
            return true;
        }

        if (!Uri.TryCreate(text, UriKind.Absolute, out var uri)
            || (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps)
            || uri.UserInfo.Length > 0)
            return false;

        var candidate = FromPath(uri);
        if (candidate is null || !VideoIdPattern().IsMatch(candidate))
            return false;

        videoId = candidate;
        return true;
    }

    private static string? FromPath(Uri uri)
    {
        var host = uri.Host;
        var segments = uri.AbsolutePath.Split('/', StringSplitOptions.RemoveEmptyEntries);

        if (host.Equals("youtu.be", StringComparison.OrdinalIgnoreCase))
            return segments.Length == 1 ? segments[0] : null;

        if (WatchHosts.Contains(host))
        {
            if (segments.Length == 1 && segments[0].Equals("watch", StringComparison.OrdinalIgnoreCase))
                return QueryValue(uri.Query, "v");
            return PrefixedId(segments);
        }

        return EmbedHosts.Contains(host) ? PrefixedId(segments) : null;
    }

    private static string? PrefixedId(string[] segments) =>
        segments.Length == 2 && PathPrefixes.Contains(segments[0], StringComparer.OrdinalIgnoreCase) ? segments[1] : null;

    private static string? QueryValue(string query, string key)
    {
        foreach (var pair in query.TrimStart('?').Split('&', StringSplitOptions.RemoveEmptyEntries))
        {
            var separator = pair.IndexOf('=');
            if (separator > 0 && pair[..separator] == key)
                return Uri.UnescapeDataString(pair[(separator + 1)..]);
        }

        return null;
    }

    [GeneratedRegex(@"^[A-Za-z0-9_-]{11}\z")]
    private static partial Regex VideoIdPattern();
}
