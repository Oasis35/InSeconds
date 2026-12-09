using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Catalogue.Domain;
using InSeconds.YouTube;

namespace InSeconds.Api.Modules.Catalogue.Application;

/// <summary>Le clip choisi pour un candidat : l'état et l'identifiant de la vidéo (vide pour <see cref="ClipState.Missing"/>).</summary>
public sealed record VideoMatch(ClipState State, string? VideoId);

/// <summary>
/// La règle qui choisit, parmi les vidéos rendues par YouTube, le clip d'un candidat. Logique pure, sans accès au réseau.
/// Une vidéo est plausible quand l'artiste figure dans son titre (hors de la partie qui porte le titre du morceau) ou est la chaîne,
/// ET le titre du morceau figure dans son titre, le tout en mots entiers. Dans le doute (nom trop court, version live ou cover seule)
/// le résultat est ambigu, jamais certain. La durée et les versions (live, cover...) ne font que noter, jamais écarter.
/// </summary>
public static partial class VideoMatcher
{
    // Seuils et poids : à calibrer sur des cas réels (premiers passages en staging), pas sur des chiffres définitifs.

    /// <summary>Note d'une vidéo plausible, avant bonus et pénalité.</summary>
    private const int BaseScore = 100;

    /// <summary>Bonus quand les deux durées sont connues et proches : à calibrer sur des cas réels.</summary>
    private const int DurationBonus = 30;

    /// <summary>Écart de durée (en secondes, exclu) en dessous duquel le bonus s'applique : à calibrer sur des cas réels.</summary>
    private const int DurationToleranceSeconds = 10;

    /// <summary>Bonus quand la chaîne est celle de l'artiste (nom, « - Topic », VEVO, Official) : à calibrer sur des cas réels.</summary>
    private const int ArtistChannelBonus = 10;

    /// <summary>Pénalité d'un marqueur d'une autre version (live, cover...) absent du titre cible : à calibrer sur des cas réels.</summary>
    private const int OtherVersionPenalty = 40;

    /// <summary>Avance minimale du meilleur sur le suivant pour conclure « trouvé » sans ambiguïté : à calibrer sur des cas réels.</summary>
    private const int ClearWinnerGap = 20;

    /// <summary>
    /// Longueur (lettres et chiffres) en dessous de laquelle le nom de l'artiste ou le titre est trop court pour prouver quoi que ce soit :
    /// la vidéo reste plausible mais jamais « trouvée » seule, l'admin tranche. À calibrer sur de vrais cas.
    /// </summary>
    private const int MinNameLength = 4;

    private static readonly string[] VersionMarkers = ["live", "cover", "karaoke", "remix", "instrumental"];

    private static readonly string[] ChannelSuffixes = ["topic", "vevo", "official"];

    private readonly record struct Scored(int Score, bool OtherVersion);

    private sealed record Names(string ArtistKey, string ArtistWords, string SongWords, string TargetTitle);

    public static VideoMatch Choose(ClipTarget target, IReadOnlyList<VideoDetails> results)
    {
        var key = TrackNameKey.Of(target.Artist ?? "", target.Title ?? "");
        var separator = key.IndexOf('|');
        var artistKey = key[..separator];
        var songKey = key[(separator + 1)..];
        if (artistKey.Length == 0 || songKey.Length == 0)
            return new VideoMatch(ClipState.Missing, null);

        var names = new Names(artistKey, Words(target.Artist ?? ""), Words(SongPart(target.Title ?? "")), (target.Title ?? "").ToLowerInvariant());
        var tooShort = artistKey.Length < MinNameLength || songKey.Length < MinNameLength;
        var seen = new HashSet<string>(StringComparer.Ordinal);
        var plausible = new List<(VideoDetails Video, Scored Scored, int Index)>();

        for (var i = 0; i < results.Count; i++)
        {
            var video = results[i];
            if (!seen.Add(video.VideoId))
                continue;

            if (Score(target, video, names) is { } scored)
                plausible.Add((video, scored, i));
        }

        if (plausible.Count == 0)
            return new VideoMatch(ClipState.Missing, null);

        var ranked = plausible
            .OrderByDescending(p => p.Scored.Score)
            .ThenByDescending(p => p.Video.Views ?? 0)
            .ThenBy(p => p.Index)
            .ToList();
        var best = ranked[0];
        var clear = !tooShort && !best.Scored.OtherVersion
            && (ranked.Count == 1 || best.Scored.Score - ranked[1].Scored.Score >= ClearWinnerGap);
        return new VideoMatch(clear ? ClipState.Found : ClipState.Ambiguous, best.Video.VideoId);
    }

    /// <summary>La note d'une vidéo, ou null si elle n'est pas plausible. Le bruit se retire d'abord à fond, puis a minima si cela a effacé le titre.</summary>
    private static Scored? Score(ClipTarget target, VideoDetails video, Names names)
    {
        var videoTitle = (video.Title ?? "").ToLowerInvariant();
        var artistInChannel = TrimChannelSuffixes(TrackNameKey.OfArtist(video.Channel ?? "")) == names.ArtistKey;

        if (!Matches(Words(StripNoise(videoTitle, true)), names, artistInChannel)
            && !Matches(Words(StripNoise(videoTitle, false)), names, artistInChannel))
            return null;

        var score = BaseScore;
        if (artistInChannel)
            score += ArtistChannelBonus;

        if (target.DurationSeconds is { } expected && video.DurationSeconds is { } actual
            && Math.Abs(expected - actual) < DurationToleranceSeconds)
            score += DurationBonus;

        var otherVersion = false;
        foreach (var marker in VersionMarkers)
        {
            if (HasWord(videoTitle, marker) && !HasWord(names.TargetTitle, marker))
            {
                score -= OtherVersionPenalty;
                otherVersion = true;
                break;
            }
        }

        return new Scored(score, otherVersion);
    }

    /// <summary>Le titre du morceau en mots entiers, et l'artiste (ou sa chaîne) hors de la partie qui porte ce titre.</summary>
    private static bool Matches(string titleWords, Names names, bool artistInChannel)
    {
        var padded = " " + titleWords + " ";
        var needle = " " + names.SongWords + " ";
        var at = padded.IndexOf(needle, StringComparison.Ordinal);
        if (at < 0)
            return false;
        if (artistInChannel)
            return true;

        var rest = " " + padded[..at] + " " + padded[(at + needle.Length)..] + " ";
        return rest.Contains(" " + names.ArtistWords + " ", StringComparison.Ordinal);
    }

    private static string TrimChannelSuffixes(string key)
    {
        var trimmed = true;
        while (trimmed)
        {
            trimmed = false;
            foreach (var suffix in ChannelSuffixes)
            {
                if (key.Length > suffix.Length && key.EndsWith(suffix, StringComparison.Ordinal))
                {
                    key = key[..^suffix.Length];
                    trimmed = true;
                }
            }
        }

        return key;
    }

    /// <summary>Le titre cible comme le compare <see cref="TrackNameKey"/> : sans parenthèses ni suffixe « - ... ».</summary>
    private static string SongPart(string title)
    {
        var clean = TrackTitles.CleanDisplayTitle(title);
        var dash = clean.IndexOf(" - ", StringComparison.Ordinal);
        return dash > 0 ? clean[..dash] : clean;
    }

    private static bool HasWord(string text, string word)
        => Regex.IsMatch(text, $@"(?<![\p{{L}}\p{{N}}]){word}(?![\p{{L}}\p{{N}}])", RegexOptions.CultureInvariant);

    /// <summary>
    /// Retire le bruit des titres de vidéos. À fond : « feat. X » jusqu'au prochain séparateur et mots seuls (« audio », « hd »...) ;
    /// a minima : seulement les groupes entre crochets et les formules « Official Video », pour ne pas manger un vrai titre.
    /// </summary>
    private static string StripNoise(string lowerTitle, bool thorough)
    {
        var text = FeaturingGroup().Replace(lowerTitle, " ");
        if (thorough)
            text = FeaturingTail().Replace(text, " ");
        text = OfficialPhrase().Replace(text, " ");
        return thorough ? BareNoise().Replace(text, " ") : text;
    }

    /// <summary>Les mots du texte, sans accents ni ponctuation, séparés par une espace (de quoi chercher en mots entiers).</summary>
    private static string Words(string text)
    {
        var builder = new StringBuilder(text.Length);
        foreach (var c in text.Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark)
                continue;
            if (char.IsLetterOrDigit(c))
                builder.Append(char.ToLowerInvariant(c));
            else if (builder.Length > 0 && builder[^1] != ' ')
                builder.Append(' ');
        }

        return builder.ToString().TrimEnd();
    }

    [GeneratedRegex(@"[\(\[][^\)\]]*\b(?:feat|ft|featuring)\b[^\)\]]*[\)\]]", RegexOptions.CultureInvariant)]
    private static partial Regex FeaturingGroup();

    [GeneratedRegex(@"\b(?:feat|ft|featuring)\b\.?[^\-|\(\[]*", RegexOptions.CultureInvariant)]
    private static partial Regex FeaturingTail();

    [GeneratedRegex(@"[\(\[]?\s*\b(?:official\s+(?:music\s+)?video|official\s+audio|official\s+lyric\s+video|lyric\s+video)\b\s*[\)\]]?",
        RegexOptions.CultureInvariant)]
    private static partial Regex OfficialPhrase();

    [GeneratedRegex(@"[\(\[]?\s*\b(?:lyrics?|hd|hq|4k|1080p|audio)\b\s*[\)\]]?", RegexOptions.CultureInvariant)]
    private static partial Regex BareNoise();
}
