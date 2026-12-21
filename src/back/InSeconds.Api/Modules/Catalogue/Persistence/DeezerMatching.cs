using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using InSeconds.Deezer;

namespace InSeconds.Api.Modules.Catalogue.Persistence;

/// <summary>
/// Retrouver chez Deezer un morceau lu chez un autre service (Spotify aujourd'hui, demain YouTube Music ou Tidal : le même apparieur) : on cherche « premier artiste + titre » et on garde le premier résultat jouable (avec un extrait) dont le titre et
/// l'artiste correspondent. Les deux services n'écrivent pas pareil (« Remastered », « Radio Edit », accents, artistes multiples) : on compare sans accents,
/// sans casse, sans ponctuation, sans parenthèses ni suffixe « - … ».
/// </summary>
public static partial class DeezerMatching
{
    [GeneratedRegex(@"[\(\[].*?[\)\]]")]
    private static partial Regex Brackets();

    [GeneratedRegex(@"\s+-\s+.*$")]
    private static partial Regex DashSuffix();

    [GeneratedRegex(@"[^\p{L}\p{N}]+")]
    private static partial Regex NotAlphanumeric();

    /// <summary>La requête envoyée à Deezer : le premier artiste et le titre nettoyé (un seul texte, jamais journalisé : piège 36).</summary>
    public static string Query(SourceTrack track) => $"{FirstArtist(track.Artist)} {Clean(track.Title)}".Trim();

    /// <summary>Le premier résultat de <paramref name="candidates"/> qui a un extrait et dont le titre et l'artiste correspondent, ou <c>null</c>.</summary>
    public static DeezerTrack? Pick(SourceTrack wanted, IReadOnlyList<DeezerTrack> candidates)
    {
        var title = Normalize(wanted.Title);
        var artists = Normalize(wanted.Artist);
        var first = Normalize(FirstArtist(wanted.Artist));
        var playable = candidates.Where(c => !string.IsNullOrEmpty(c.PreviewUrl) && SameArtist(first, artists, Normalize(c.Artist))).ToList();
        // Le même titre d'abord, puis seulement un titre qui le prolonge (« Love » pour « Love Story ») : la version exacte passe avant une variante.
        return playable.FirstOrDefault(c => title.Length > 0 && Normalize(c.Title) == title) ?? playable.FirstOrDefault(c => SameTitle(title, Normalize(c.Title)));
    }

    private static bool SameTitle(string wanted, string found) =>
        wanted.Length > 0 && (wanted == found || found.StartsWith(wanted + " ", StringComparison.Ordinal) || wanted.StartsWith(found + " ", StringComparison.Ordinal));

    private static bool SameArtist(string first, string all, string found) =>
        first.Length > 0 && found.Length > 0 && (found == first || all.Contains(found, StringComparison.Ordinal) || found.Contains(first, StringComparison.Ordinal));

    private static string FirstArtist(string artists)
    {
        var comma = artists.IndexOf(',', StringComparison.Ordinal);
        return (comma < 0 ? artists : artists[..comma]).Trim();
    }

    private static string Clean(string title)
    {
        var cleaned = DashSuffix().Replace(Brackets().Replace(title, " "), "").Trim();
        return cleaned.Length == 0 ? title : cleaned;
    }

    /// <summary>Minuscules, sans accents, sans ponctuation, sans parenthèses ni suffixe « - … ».</summary>
    public static string Normalize(string text)
    {
        var decomposed = Clean(text).Normalize(NormalizationForm.FormD);
        var builder = new StringBuilder(decomposed.Length);
        foreach (var c in decomposed.Where(c => CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark))
            builder.Append(char.ToLowerInvariant(c));
        return NotAlphanumeric().Replace(builder.ToString(), " ").Trim();
    }
}

/// <summary>Un morceau lu chez un autre service que Deezer : seulement ce qui sert à le chercher chez Deezer (l'artiste, ou les artistes séparés par des virgules, et le titre).</summary>
public sealed record SourceTrack(string Artist, string Title);
