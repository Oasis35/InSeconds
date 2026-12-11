using System.Collections.Concurrent;
using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using InSeconds.YouTube;

namespace InSeconds.Api.Testing.YouTube;

/// <summary>
/// L'état du faux YouTube, partagé par ses requêtes : ce qu'on lui a demandé, et un comportement que le test peut imposer
/// (<see cref="Intercept"/>). Vidé par <c>POST /api/e2e/reset</c>.
/// </summary>
public sealed class FakeYouTubeState
{
    private readonly ConcurrentQueue<string> _requests = new();
    private readonly ConcurrentDictionary<string, string> _titles = new(StringComparer.Ordinal);

    /// <summary>Chemin et requête de chaque appel reçu, dans l'ordre. La clé d'API y est masquée (jamais gardée en clair).</summary>
    public IReadOnlyCollection<string> Requests => _requests;

    /// <summary>Répond à la place du comportement par défaut ; une réponse <c>null</c> laisse le comportement par défaut.</summary>
    public Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage?>>? Intercept { get; set; }

    /// <summary>Le titre d'une vidéo rendue par une recherche « E2E Track N » : le texte cherché, que le vrai choix du clip reconnaît comme le morceau.</summary>
    internal string? TitleOf(string videoId) => _titles.GetValueOrDefault(videoId);

    internal void Remember(string videoId, string title) => _titles[videoId] = title;

    internal void Record(HttpRequestMessage request) =>
        _requests.Enqueue(Regex.Replace(request.RequestUri?.PathAndQuery ?? string.Empty, "key=[^&]*", "key=***"));

    public void Reset()
    {
        _requests.Clear();
        _titles.Clear();
        Intercept = null;
    }
}

/// <summary>
/// Le faux YouTube de l'hôte de test (jamais dans l'image de prod) : le vrai client tourne sur ce transport truqué. Conventions par mot entier
/// de la recherche (<c>q</c>) :
/// <list type="bullet">
/// <item><description><c>ambiguous</c> : deux vidéos proches (même durée, vues voisines) ;</description></item>
/// <item><description><c>missing</c> : aucune vidéo ;</description></item>
/// <item><description><c>quota</c> : 403 <c>quotaExceeded</c> ;</description></item>
/// <item><description><c>down</c> : 503 ;</description></item>
/// <item><description>une recherche « E2E Track N » (le morceau du faux Deezer, lu par la recherche automatique des clips) : N de 6 100 000 à 6 199 999, deux vidéos
/// que le choix du clip ne sait pas départager (ambigu) ; de 6 200 000 à 6 299 999, aucune (introuvable) ; sinon une seule, que le choix reconnaît (trouvé). Les
/// vidéos portent alors le texte cherché pour titre, avec un identifiant propre au morceau ;</description></item>
/// <item><description>toute autre : une seule vidéo.</description></item>
/// </list>
/// Les identifiants de vidéo sont <see cref="VideoIdOf"/> : le détail (<c>/videos</c>) d'un identifiant est déduit de lui.
/// </summary>
public sealed class FakeYouTubeHandler(FakeYouTubeState state) : HttpMessageHandler
{
    private const string QuotaBody = """{"error":{"code":403,"errors":[{"reason":"quotaExceeded"}]}}""";

    /// <summary>Un identifiant de vidéo bien formé (11 caractères) pour la <paramref name="n"/>e vidéo de la recherche.</summary>
    public static string VideoIdOf(string tag, int n) => $"{tag}{n}".PadRight(11, 'x')[..11];

    /// <summary>Le mot entier, sans la casse : « Countdown » ou « Breakdown » ne contiennent pas <c>down</c>.</summary>
    internal static bool HasWord(string text, string word) =>
        Regex.IsMatch(text, $@"\b{word}\b", RegexOptions.IgnoreCase);

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        state.Record(request);

        if (state.Intercept is { } intercept && await intercept(request, cancellationToken) is { } custom)
            return custom;

        var path = request.RequestUri?.AbsolutePath ?? string.Empty;
        var query = ParseQuery(request.RequestUri?.Query ?? string.Empty);

        if (path.EndsWith("/search", StringComparison.OrdinalIgnoreCase))
        {
            var q = query.GetValueOrDefault("q", string.Empty);
            if (HasWord(q, "quota"))
                return Json(QuotaBody, HttpStatusCode.Forbidden);
            if (HasWord(q, "down"))
                return new HttpResponseMessage(HttpStatusCode.ServiceUnavailable);
            if (HasWord(q, "missing"))
                return Json("""{"items":[]}""");

            if (TrackNumberOf(q) is { } n)
                return SearchTrack(q, n);

            var ids = HasWord(q, "ambiguous")
                ? new[] { VideoIdOf("ambigA", 1), VideoIdOf("ambigB", 2) }
                : [VideoIdOf("found", 1)];
            return Json("{\"items\":[" + string.Join(",", ids.Select(id => "{\"id\":{\"videoId\":\"" + id + "\"}}")) + "]}");
        }

        if (path.EndsWith("/videos", StringComparison.OrdinalIgnoreCase))
        {
            var items = query.GetValueOrDefault("id", string.Empty).Split(',', StringSplitOptions.RemoveEmptyEntries)
                .Where(id => !id.StartsWith("gone", StringComparison.Ordinal))
                .Select(id => VideoJson(id, state.TitleOf(id) ?? $"E2E Clip {id}"));
            return Json($$"""{"items":[{{string.Join(",", items)}}]}""");
        }

        return new HttpResponseMessage(HttpStatusCode.NotFound);
    }

    private static readonly Regex TrackQuery = new(@"E2E Track (\d+)", RegexOptions.CultureInvariant);

    private static long? TrackNumberOf(string q) =>
        TrackQuery.Match(q) is { Success: true } m && long.TryParse(m.Groups[1].Value, out var n) ? n : null;

    private HttpResponseMessage SearchTrack(string q, long n)
    {
        var ids = n switch
        {
            >= 6_200_000 and < 6_300_000 => [],
            >= 6_100_000 and < 6_200_000 => new[] { VideoIdOf($"a{n}", 0), VideoIdOf($"b{n}", 0) },
            _ => [VideoIdOf($"f{n}", 0)],
        };
        foreach (var id in ids)
            state.Remember(id, q);
        return Json("{\"items\":[" + string.Join(",", ids.Select(id => "{\"id\":{\"videoId\":\"" + id + "\"}}")) + "]}");
    }

    /** Le JSON d'une vidéo, bâti par le sérialiseur : un titre (le texte d'une recherche) n'est jamais collé tel quel dans le JSON. */
    private static string VideoJson(string id, string title) => JsonSerializer.Serialize(new
    {
        id,
        snippet = new { title, channelTitle = "E2E Channel", publishedAt = "2020-01-01T00:00:00Z" },
        statistics = new { viewCount = "1000000" },
        contentDetails = new { duration = "PT3M33S" },
        status = new { embeddable = true },
    });

    private static Dictionary<string, string> ParseQuery(string query) =>
        query.TrimStart('?').Split('&', StringSplitOptions.RemoveEmptyEntries)
            .Select(pair => pair.Split('=', 2))
            .ToDictionary(p => p[0], p => Uri.UnescapeDataString((p.Length > 1 ? p[1] : string.Empty).Replace('+', ' ')), StringComparer.Ordinal);

    private static HttpResponseMessage Json(string body, HttpStatusCode status = HttpStatusCode.OK) =>
        new(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") };
}

public static class FakeYouTubeServiceCollectionExtensions
{
    /// <summary>Remplace le transport HTTP du client YouTube par <see cref="FakeYouTubeHandler"/>.</summary>
    public static IServiceCollection AddFakeYouTube(this IServiceCollection services)
    {
        services.AddSingleton<FakeYouTubeState>();
        services.ReplaceYouTubeHttpHandler(sp => new FakeYouTubeHandler(sp.GetRequiredService<FakeYouTubeState>()));
        return services;
    }
}
