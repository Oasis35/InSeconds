using System.Net;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Logging;

namespace InSeconds.Deezer;

/// <summary>
/// Suit les redirections d'un lien court de partage Deezer (<c>https://link.deezer.com/s/…</c>) jusqu'à l'adresse de la playlist, et n'en garde que
/// l'identifiant. Le lien vient d'un texte collé : l'hôte est exactement <c>link.deezer.com</c>, les redirections sont suivies à la main (4 au plus),
/// chacune revérifiée (https, hôte de Deezer), sans cookie, avec un délai court, et seul l'en-tête <c>Location</c> est lu (jamais le corps, jamais
/// un contenu renvoyé). Une adresse de lien ou de redirection n'est jamais journalisée.
/// </summary>
public sealed partial class ShortLinkResolver(HttpClient http, ILogger<ShortLinkResolver> logger) : IShortLinkResolver
{
    public const string ShortLinkHost = "link.deezer.com";

    /// <summary>Redirections suivies au plus (le lien réel en fait deux avant la page de la playlist).</summary>
    public const int MaxHops = 4;

    /// <summary>Durée totale permise pour toute la chaîne.</summary>
    public static readonly TimeSpan TotalTimeout = TimeSpan.FromSeconds(8);

    private static readonly string[] DeezerHosts = ["deezer.com", "www.deezer.com"];

    [GeneratedRegex(@"^/(?:[a-z]{2}(?:-[a-z]{2})?/)?playlist/(\d{1,18})/?$", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex PlaylistPath();

    [GeneratedRegex(@"^/s/[A-Za-z0-9]{6,40}/?$", RegexOptions.CultureInvariant)]
    private static partial Regex ShortPath();

    /// <summary>Le lien court collé : <c>https://link.deezer.com/s/&lt;code&gt;</c> (le schéma peut manquer ; ni <c>http</c>, ni port, ni identifiants dans l'adresse).</summary>
    public static bool TryParseShortLink(string? input, out Uri uri)
    {
        uri = null!;
        var text = input?.Trim();
        if (string.IsNullOrEmpty(text) || text.Length > 300)
            return false;
        if (text.StartsWith(ShortLinkHost, StringComparison.OrdinalIgnoreCase))
            text = "https://" + text;
        if (!Uri.TryCreate(text, UriKind.Absolute, out var parsed)
            || parsed.Scheme != Uri.UriSchemeHttps
            || !parsed.IsDefaultPort
            || parsed.UserInfo.Length > 0
            || !string.Equals(parsed.Host, ShortLinkHost, StringComparison.OrdinalIgnoreCase)
            || !ShortPath().IsMatch(parsed.AbsolutePath))
            return false;
        uri = parsed;
        return true;
    }

    public async Task<ShortLinkLookup> ResolvePlaylistAsync(string shortLink, CancellationToken ct = default)
    {
        if (!TryParseShortLink(shortLink, out var current))
            return new ShortLinkLookup.NotAPlaylist();

        using var total = CancellationTokenSource.CreateLinkedTokenSource(ct);
        total.CancelAfter(TotalTimeout);
        try
        {
            for (var hop = 0; hop <= MaxHops; hop++)
            {
                using var request = new HttpRequestMessage(HttpMethod.Get, current);
                using var response = await http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, total.Token);

                var status = (int)response.StatusCode;
                if (status is < 300 or >= 400)
                    return status is 404 or 410 or 200 ? new ShortLinkLookup.NotAPlaylist() : new ShortLinkLookup.Unavailable();

                if (response.Headers.Location is not { } location)
                    return new ShortLinkLookup.Unavailable();
                var next = location.IsAbsoluteUri ? location : new Uri(current, location);

                if (next.Scheme != Uri.UriSchemeHttps || !next.IsDefaultPort || next.UserInfo.Length > 0)
                    return new ShortLinkLookup.NotAPlaylist();

                if (DeezerHosts.Contains(next.Host, StringComparer.OrdinalIgnoreCase))
                {
                    // La page de destination : on lit l'identifiant dans son adresse, sans la charger.
                    return PlaylistPath().Match(next.AbsolutePath) is { Success: true } m && long.TryParse(m.Groups[1].Value, out var id) && id > 0
                        ? new ShortLinkLookup.Found(id)
                        : new ShortLinkLookup.NotAPlaylist();
                }

                if (!string.Equals(next.Host, ShortLinkHost, StringComparison.OrdinalIgnoreCase))
                    return new ShortLinkLookup.NotAPlaylist();
                current = next;
            }

            return new ShortLinkLookup.Unavailable();
        }
        // Seule l'annulation demandée par l'appelant est relancée (piège 13) : le délai interne est un échec.
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException or UriFormatException)
        {
            // Le type seulement : le message d'une exception HTTP peut citer l'adresse demandée.
            DeezerLog.ShortLinkRequestFailed(logger, ex.GetType().Name);
            return new ShortLinkLookup.Unavailable();
        }
    }
}
