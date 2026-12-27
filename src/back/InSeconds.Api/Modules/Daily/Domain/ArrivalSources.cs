using System.Text.RegularExpressions;

namespace InSeconds.Api.Modules.Daily.Domain;

/// <summary>
/// Le groupe d'une source d'arrivée, pour la page Audience : les adresses d'un même site n'en font qu'un (<c>l.instagram.com</c> et
/// <c>instagram</c>), les moteurs de recherche tiennent sur une ligne, un site inconnu va dans <see cref="Other"/>. La source notée au
/// joueur ne change pas : le regroupement se fait à la lecture.
/// </summary>
public static partial class ArrivalSources
{
    public const string Instagram = "instagram";
    public const string TikTok = "tiktok";
    public const string Share = "share";

    /// <summary>Le lien collé dans une story, après « Partager en story ».</summary>
    public const string Story = "story";
    public const string Direct = "direct";
    public const string Search = "search";
    public const string Other = "other";

    /// <summary>Aucune source notée (arrivé avant qu'on la note, ou par un lien de connexion).</summary>
    public const string Unknown = "unknown";

    public static string GroupOf(string? source) => source switch
    {
        null => Unknown,
        // « ig » : la valeur qu'Instagram ajoute lui-même aux liens de ses pages.
        Instagram or "ig" => Instagram,
        TikTok or Share or Story or Direct => source,
        // Un utm_source sans domaine, et l'appli Google d'Android (son référent est un nom d'application).
        "google" or "bing" or "com.google.android.googlequicksearchbox" => Search,
        _ when IsSite(source, "instagram.com") => Instagram,
        _ when IsSite(source, "tiktok.com") => TikTok,
        _ when SearchEngine().IsMatch(source) => Search,
        _ => Other,
    };

    /// <summary>« Autres sites » puis « sans source » ferment la liste, quel que soit leur nombre : ils ne disent pas où chercher.</summary>
    public static int Rank(string group) => group switch { Other => 1, Unknown => 2, _ => 0 };

    private static bool IsSite(string source, string domain) =>
        source == domain || source.EndsWith("." + domain, StringComparison.Ordinal);

    [GeneratedRegex(@"^(www\.)?(google\.[a-z]{2,3}(\.[a-z]{2})?|bing\.com|duckduckgo\.com|qwant\.com|ecosia\.org|yandex\.[a-z]{2,3}|([a-z]{2}\.)?search\.(yahoo|brave)\.com)$", RegexOptions.CultureInvariant)]
    private static partial Regex SearchEngine();
}
