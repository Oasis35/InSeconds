using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using InSeconds.Api.Modules.Catalogue.Domain;
using InSeconds.YouTube;

namespace InSeconds.Api.Modules.Catalogue.Application;

/// <summary>Le clip choisi pour un candidat : l'état et l'identifiant de la vidéo (vide pour <see cref="ClipState.Missing"/>).</summary>
public sealed record VideoMatch(ClipState State, string? VideoId);

/// <summary>
/// La règle qui choisit, parmi les vidéos rendues par YouTube, le clip d'un candidat. Logique pure, sans accès au réseau.
/// Une vidéo est plausible quand l'artiste figure dans son titre ou sa chaîne ET le titre du morceau figure dans son titre
/// (l'un sans l'autre ne suffit pas). La durée et les versions (live, cover...) ne font que noter, jamais écarter.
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

    /// <summary>Bonus quand la chaîne porte le nom de l'artiste (chaîne officielle, « - Topic », VEVO) : à calibrer sur des cas réels.</summary>
    private const int ArtistChannelBonus = 10;

    /// <summary>Pénalité d'un marqueur d'une autre version (live, cover...) absent du titre cible : à calibrer sur des cas réels.</summary>
    private const int OtherVersionPenalty = 40;

    /// <summary>Avance minimale du meilleur sur le suivant pour conclure « trouvé » sans ambiguïté : à calibrer sur des cas réels.</summary>
    private const int ClearWinnerGap = 20;

    private static readonly string[] VersionMarkers = ["live", "cover", "karaoke", "remix", "instrumental"];

    public static VideoMatch Choose(ClipTarget target, IReadOnlyList<VideoDetails> results)
    {
        var key = TrackNameKey.Of(target.Artist ?? "", target.Title ?? "");
        var separator = key.IndexOf('|');
        var artist = key[..separator];
        var song = key[(separator + 1)..];
        if (artist.Length == 0 || song.Length == 0)
            return new VideoMatch(ClipState.Missing, null);

        var targetTitle = (target.Title ?? "").ToLowerInvariant();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        var plausible = new List<(VideoDetails Video, int Score, int Index)>();

        for (var i = 0; i < results.Count; i++)
        {
            var video = results[i];
            if (!seen.Add(video.VideoId))
                continue;

            var score = Score(target, video, artist, song, targetTitle);
            if (score is { } value)
                plausible.Add((video, value, i));
        }

        if (plausible.Count == 0)
            return new VideoMatch(ClipState.Missing, null);

        var ranked = plausible
            .OrderByDescending(p => p.Score)
            .ThenByDescending(p => p.Video.Views ?? 0)
            .ThenBy(p => p.Index)
            .ToList();
        var best = ranked[0];
        var clear = ranked.Count == 1 || best.Score - ranked[1].Score >= ClearWinnerGap;
        return new VideoMatch(clear ? ClipState.Found : ClipState.Ambiguous, best.Video.VideoId);
    }

    /// <summary>La note d'une vidéo, ou null si elle n'est pas plausible.</summary>
    private static int? Score(ClipTarget target, VideoDetails video, string artist, string song, string targetTitle)
    {
        var videoTitle = (video.Title ?? "").ToLowerInvariant();
        var cleanTitle = Normalize(StripNoise(videoTitle));
        var channel = Normalize(video.Channel ?? "");

        var artistInChannel = channel.Contains(artist, StringComparison.Ordinal);
        var artistInTitle = cleanTitle.Contains(artist, StringComparison.Ordinal);
        if (!(artistInChannel || artistInTitle) || !cleanTitle.Contains(song, StringComparison.Ordinal))
            return null;

        var score = BaseScore;
        if (artistInChannel)
            score += ArtistChannelBonus;

        if (target.DurationSeconds is { } expected && video.DurationSeconds is { } actual
            && Math.Abs(expected - actual) < DurationToleranceSeconds)
            score += DurationBonus;

        foreach (var marker in VersionMarkers)
        {
            if (HasWord(videoTitle, marker) && !HasWord(targetTitle, marker))
            {
                score -= OtherVersionPenalty;
                break;
            }
        }

        return score;
    }

    private static bool HasWord(string text, string word)
        => Regex.IsMatch(text, $@"(?<![\p{{L}}\p{{N}}]){word}(?![\p{{L}}\p{{N}}])", RegexOptions.CultureInvariant);

    /// <summary>Retire le bruit des titres de vidéos : « (Official Video) », « [HD] », « feat. X »...</summary>
    private static string StripNoise(string lowerTitle)
    {
        var text = FeaturingGroup().Replace(lowerTitle, " ");
        text = FeaturingTail().Replace(text, " ");
        return NoisePhrase().Replace(text, " ");
    }

    // Même normalisation que TrackNameKey : sans accents, sans casse, sans ponctuation.
    private static string Normalize(string text)
    {
        var builder = new StringBuilder(text.Length);
        foreach (var c in text.Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark)
                continue;
            if (char.IsLetterOrDigit(c))
                builder.Append(char.ToLowerInvariant(c));
        }

        return builder.ToString();
    }

    [GeneratedRegex(@"[\(\[][^\)\]]*\b(?:feat|ft)\b[^\)\]]*[\)\]]", RegexOptions.CultureInvariant)]
    private static partial Regex FeaturingGroup();

    [GeneratedRegex(@"\b(?:feat|ft)\b\.?[^\-|\(\[]*", RegexOptions.CultureInvariant)]
    private static partial Regex FeaturingTail();

    [GeneratedRegex(@"[\(\[]?\s*\b(?:official\s+(?:music\s+)?video|official\s+audio|official\s+lyric\s+video|lyric\s+video|lyrics?|hd|hq|4k|1080p|audio)\b\s*[\)\]]?",
        RegexOptions.CultureInvariant)]
    private static partial Regex NoisePhrase();
}
