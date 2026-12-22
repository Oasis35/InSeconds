using System.Globalization;
using System.Text;

namespace InSeconds.Deezer;

/// <summary>
/// Cherche une version jouable d'un titre Deezer sans extrait. Trois étapes, au plus <see cref="MaxCalls"/> appels (tous par le budget d'appels, piège 16) :
/// l'ISRC de l'original (le même enregistrement sous un autre identifiant), une recherche par champs (artiste, titre), puis, si elle ne donne rien, la même en texte libre ; les deux
/// recherches sont filtrées par les mêmes garde-fous.
/// Jamais de texte cherché dans un journal (piège 36). Une panne n'est jamais « sans version » (piège 16) : seule une réponse de Deezer
/// sans candidat qui passe les garde-fous rend <see cref="PlayableVersionLookup.NoneFound"/>.
/// </summary>
/// <remarks>
/// Garde-fous de la version proche : même artiste (« &amp; », « and » et « et » se valent), même titre (sans parenthèses ni suffixe « - … »), durée à <see cref="PlayableVersionQuery.DurationToleranceSeconds"/>
/// secondes près quand celle de l'original est connue ; un nom d'artiste partiel, un numéro de partie en plus ou une précision que l'original n'a pas
/// (« (Reprise) », « (Extended Mix) ») ne passent qu'à <see cref="PartialMatchToleranceSeconds"/> secondes près. Un remaster est accepté.
/// Aucun des mots de <see cref="MarkerWords"/> dans le titre du candidat que le titre de l'original n'a pas
/// aussi (une reprise « live » d'un titre « live » reste permise). Plusieurs candidats : la durée la plus proche, puis le meilleur rang.
/// </remarks>
public sealed class PlayableVersionFinder(ITrackIsrcLookup isrcLookup, ITrackSearch search, DeezerMetrics? metrics = null) : IPlayableVersionFinder
{
    public const int DefaultDurationToleranceSeconds = 60;

    /// <summary>L'écart de durée exigé quand l'artiste ou le titre ne concorde qu'en partie (voir les garde-fous), quel que soit le réglage.</summary>
    public const int PartialMatchToleranceSeconds = 10;

    /// <summary>Les appels à Deezer d'une recherche, au plus : ISRC, recherche par champs, recherche libre.</summary>
    public const int MaxCalls = 3;

    /// <summary>Résultats demandés à la recherche : assez pour retrouver une version parmi les remix et les lives, sans alourdir la réponse.</summary>
    internal const int SearchLimit = 25;

    /// <summary>Les mots qui font une autre version (testés sur le titre normalisé, mots entiers) ; « sped up » est cherché en deux mots.</summary>
    internal static readonly string[] MarkerWords = ["live", "remix", "acoustic", "sped up", "karaoke", "tribute", "instrumental", "cover", "demo", "unplugged", "piano"];

    public async Task<PlayableVersionLookup> FindAsync(PlayableVersionQuery original, CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(original);
        var result = await FindCoreAsync(original, ct);
        metrics?.Substitution(result switch
        {
            PlayableVersionLookup.Found { Kind: SubstitutionKind.SameIsrc } => DeezerMetrics.SameIsrc,
            PlayableVersionLookup.Found => DeezerMetrics.CloseVersion,
            PlayableVersionLookup.NoneFound => DeezerMetrics.NoneFound,
            _ => DeezerMetrics.Unavailable,
        });
        return result;
    }

    private async Task<PlayableVersionLookup> FindCoreAsync(PlayableVersionQuery original, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(original.Artist) || string.IsNullOrWhiteSpace(original.Title))
            return new PlayableVersionLookup.NoneFound();

        // 1. Le même enregistrement. Sans ISRC (Spotify n'en donne pas), jamais « même ISRC ».
        if (DeezerClient.CleanIsrc(original.Isrc) is { } isrc)
        {
            switch (await isrcLookup.GetTrackByIsrcAsync(isrc, ct))
            {
                case TrackMetadataLookup.Found { Track: var same } when IsPlayable(same) && same.DeezerTrackId != original.OriginalDeezerTrackId:
                    return new PlayableVersionLookup.Found(same, SubstitutionKind.SameIsrc, SearchStep.Isrc);
                case TrackMetadataLookup.Unavailable:
                    return new PlayableVersionLookup.Unavailable();
            }
        }

        // 2. Une version proche, par artiste et titre.
        var artist = Clean(original.Artist);
        var title = SearchTitle(original.Title);
        var byFields = await SearchCloseAsync(original, $"artist:\"{artist}\" track:\"{title}\"", SearchStep.Fields, ct);
        if (byFields is not PlayableVersionLookup.NoneFound missed)
            return byFields;

        // 3. La recherche par champs de Deezer oublie des morceaux qu'il a pourtant (Moby « Honey », Björk « Joga » : zéro résultat) ; le texte libre les rend.
        var freeText = await SearchCloseAsync(original, $"{artist} {title}", SearchStep.FreeText, ct);
        return freeText is PlayableVersionLookup.NoneFound none && missed.Refused ? none with { Refused = true } : freeText;
    }

    private async Task<PlayableVersionLookup> SearchCloseAsync(PlayableVersionQuery original, string query, SearchStep step, CancellationToken ct)
    {
        if (await search.SearchAsync(query, SearchLimit, ct) is not SearchLookup.Found found)
            return new PlayableVersionLookup.Unavailable();

        var best = found.Tracks
            .Where(t => IsPlayable(t) && t.DeezerTrackId != original.OriginalDeezerTrackId && IsCloseVersion(original, t))
            .OrderBy(t => IsPartialMatch(original, t))
            .ThenBy(t => original.DurationSeconds is { } d && t.DurationSeconds is { } td ? Math.Abs(td - d) : 0)
            .ThenByDescending(t => t.Rank ?? 0)
            .FirstOrDefault();

        if (best is not null)
            return new PlayableVersionLookup.Found(best, SubstitutionKind.CloseVersion, step);

        return new PlayableVersionLookup.NoneFound(found.Tracks.Any(t => IsPlayable(t) && t.DeezerTrackId != original.OriginalDeezerTrackId && IsSameSong(original, t)));
    }

    private static bool IsPlayable(DeezerTrack track) => !string.IsNullOrEmpty(track.PreviewUrl);

    /// <summary>Le même morceau (artiste et titre, même en partie), quelles que soient sa version et sa durée.</summary>
    private static bool IsSameSong(PlayableVersionQuery original, DeezerTrack candidate)
    {
        var core = CoreTitle(original.Title);
        var candidateCore = CoreTitle(candidate.Title);
        return (ArtistKey(candidate.Artist) == ArtistKey(original.Artist) || IsPartialArtist(original.Artist, candidate))
            && (candidateCore == core || IsNumberedPart(core, candidateCore));
    }

    internal static bool IsCloseVersion(PlayableVersionQuery original, DeezerTrack candidate)
    {
        var sameArtist = ArtistKey(candidate.Artist) == ArtistKey(original.Artist);
        var core = CoreTitle(original.Title);
        var sameTitle = CoreTitle(candidate.Title) == core;
        if (!sameArtist && !IsPartialArtist(original.Artist, candidate))
            return false;
        if (!sameTitle && !IsNumberedPart(core, CoreTitle(candidate.Title)))
            return false;

        // Une concordance partielle ne tient qu'avec une durée connue et presque identique.
        if ((!sameArtist || !sameTitle || !IsPlainTitle(original, candidate)) && !DurationWithin(original, candidate, PartialMatchToleranceSeconds))
            return false;

        // Deux titres faits d'une seule parenthèse (« (Intro) », « (Outro) ») ont le même cœur vide : c'est le titre complet qui compte.
        if (core.Length == 0 && Normalize(candidate.Title) != Normalize(original.Title))
            return false;

        // Un mot de version que l'original ne porte pas (« remix », « live »… dans le titre complet, parenthèses comprises) en fait une autre version.
        var originalWords = Normalize(original.Title);
        var candidateWords = Normalize(candidate.Title);
        if (MarkerWords.Any(marker => ContainsWord(candidateWords, marker) && !ContainsWord(originalWords, marker)))
            return false;

        // La durée : sans durée chez l'original, rien à comparer ; sans durée chez le candidat alors qu'on en attend une, on ne conclut pas.
        return original.DurationSeconds is null || DurationWithin(original, candidate, original.DurationToleranceSeconds);
    }

    /// <summary>Les raisons pour lesquelles un remplaçant n'est pas un « titre identique de même durée » : artiste plus court ou plus long, numéro de partie, précision en plus, remaster, durée à plus de <see cref="PartialMatchToleranceSeconds"/> secondes. Vide pour un remplaçant identique. Une fonction pure des métadonnées gardées : le résolveur la relève à la création de la ligne, l'écran de revue la recalcule pour une ligne plus ancienne.</summary>
    public static IReadOnlyList<string> Reasons(string originalArtist, string originalTitle, int? originalSeconds, string replacementArtist, string replacementTitle, int? replacementSeconds)
    {
        var original = new PlayableVersionQuery(null, originalArtist, originalTitle, originalSeconds);
        var candidate = new DeezerTrack(0, replacementArtist, replacementTitle, null, null, null, null, null, DurationSeconds: replacementSeconds);
        List<string> reasons = [];
        if (ArtistKey(replacementArtist) != ArtistKey(originalArtist))
            reasons.Add(ReasonPartialArtist);
        if (CoreTitle(replacementTitle) != CoreTitle(originalTitle) && IsNumberedPart(CoreTitle(originalTitle), CoreTitle(replacementTitle)))
            reasons.Add(ReasonNumberedPart);
        var originalWords = Normalize(originalTitle).Split(' ');
        var candidateWords = Normalize(replacementTitle).Split(' ');
        if (candidateWords.Any(IsRemaster) && !originalWords.Any(IsRemaster))
            reasons.Add(ReasonRemaster);
        if (!IsPlainTitle(original, candidate))
            reasons.Add(ReasonExtraPrecision);
        if (originalSeconds is { } o && replacementSeconds is { } r && Math.Abs(r - o) > PartialMatchToleranceSeconds)
            reasons.Add(ReasonLargeGap);
        return reasons;
    }

    public const string ReasonPartialArtist = "partial_artist";
    public const string ReasonNumberedPart = "numbered_part";
    public const string ReasonRemaster = "remaster";
    public const string ReasonExtraPrecision = "extra_precision";
    public const string ReasonLargeGap = "large_gap";

    private static bool DurationWithin(PlayableVersionQuery original, DeezerTrack candidate, int tolerance) =>
        original.DurationSeconds is { } duration && candidate.DurationSeconds is { } other && Math.Abs(other - duration) <= tolerance;

    /// <summary>
    /// Le titre du candidat ne dit rien de plus que le titre nu ou celui de l'original (remaster mis à part) : seul un tel candidat profite de la tolérance large. « (Reprise) »,
    /// « (Slowed + Reverb) » ou « (Part 2) » que l'original n'a pas en font peut-être un autre enregistrement, qui doit alors durer presque autant.
    /// </summary>
    private static bool IsPlainTitle(PlayableVersionQuery original, DeezerTrack candidate)
    {
        var title = WithoutRemaster(candidate.Title);
        return title == CoreTitle(candidate.Title) || title == WithoutRemaster(original.Title);
    }

    private static string WithoutRemaster(string title)
    {
        var words = Normalize(title).Split(' ');
        if (!words.Any(IsRemaster))
            return string.Join(' ', words);

        return string.Join(' ', words.Where(w => !IsRemaster(w) && w != "version" && !(w.Length == 4 && (w.StartsWith("19", StringComparison.Ordinal) || w.StartsWith("20", StringComparison.Ordinal)) && w.All(char.IsDigit))));
    }

    private static bool IsRemaster(string word) => word.StartsWith("remaster", StringComparison.Ordinal);

    private static bool IsPartialMatch(PlayableVersionQuery original, DeezerTrack candidate) =>
        ArtistKey(candidate.Artist) != ArtistKey(original.Artist) || CoreTitle(candidate.Title) != CoreTitle(original.Title);

    /// <summary>
    /// Le même artiste sous un nom plus court ou plus long : la tête d'un nom composé (« Asaf Avidan &amp; the Mojos » et « Asaf Avidan »), le nom de famille seul (« Tomoyasu Hotei »
    /// et « Hotei »), ou un titre publié sous un autre nom qui crédite l'original en « feat. » (LSD, « Genius (feat. Sia) »).
    /// </summary>
    private static bool IsPartialArtist(string original, DeezerTrack candidate) =>
        IsHeadOrLastName(original, candidate.Artist) || IsHeadOrLastName(candidate.Artist, original) || IsFeatured(original, candidate.Title);

    private static bool IsHeadOrLastName(string longName, string shortName)
    {
        var key = ArtistKey(shortName);
        var parts = longName.Split(ArtistSeparators, 2, StringSplitOptions.None);
        if (parts.Length == 2 && ArtistKey(parts[0]) == key)
            return true;

        var words = Normalize(longName).Split(' ');
        return words.Length == 2 && words[1] == key && words[0] is not ("and" or "et" or "the" or "les" or "le" or "la");
    }

    private static readonly string[] ArtistSeparators = [" & ", " and ", " et ", " feat. ", " feat "];

    /// <summary>L'original nommé après « feat. » dans le titre du candidat.</summary>
    private static bool IsFeatured(string artist, string title)
    {
        var words = Normalize(title);
        var feat = $" {words} ".IndexOf(" feat ", StringComparison.Ordinal);
        return feat >= 0 && ContainsWord($" {words} "[(feat + 6)..].Trim(), Normalize(artist));
    }

    /// <summary>« Another Brick in the Wall, Pt. 2 » pour un original « Another Brick in the Wall » : le numéro de partie que l'original ne dit pas.</summary>
    private static bool IsNumberedPart(string core, string candidateCore)
    {
        if (core.Length == 0 || !candidateCore.StartsWith(core + " ", StringComparison.Ordinal))
            return false;

        var rest = candidateCore[(core.Length + 1)..].Split(' ');
        return rest is ["pt" or "part", var number] && number.All(char.IsDigit);
    }

    /// <summary>
    /// Le nom d'artiste normalisé, sans mot de liaison entre deux mots : « Milk Coffee and Sugar » et « Milk Coffee &amp; Sugar » sont le même. En tête ou en fin de nom, le mot
    /// reste (« And One » n'est pas « One »).
    /// </summary>
    private static string ArtistKey(string artist)
    {
        var words = Normalize(artist).Split(' ');
        return string.Join(' ', words.Where((word, i) => i == 0 || i == words.Length - 1 || word is not ("and" or "et")));
    }

    /// <summary>Le titre sans « (…) », « [...] » ni suffixe « - … », normalisé : « Song (Remastered 2011) » et « Song - Live » ont le même cœur que « Song ».</summary>
    internal static string CoreTitle(string title) => Normalize(StripVersion(title));

    /// <summary>Le titre sans « (…) », « [...] » ni suffixe « - … » (vide si rien ne reste).</summary>
    private static string StripVersion(string title)
    {
        var sb = new StringBuilder(title.Length);
        var depth = 0;
        foreach (var c in title)
        {
            if (c is '(' or '[')
                depth++;
            else if (c is ')' or ']')
                depth = Math.Max(0, depth - 1);
            else if (depth == 0)
                sb.Append(c);
        }

        var text = sb.ToString();
        var dash = text.IndexOf(" - ", StringComparison.Ordinal);
        return dash > 0 ? text[..dash] : text;
    }

    /// <summary>Minuscules, sans accents, sans ponctuation, espaces simples : de quoi comparer deux noms écrits à la main.</summary>
    internal static string Normalize(string text)
    {
        var sb = new StringBuilder(text.Length);
        foreach (var c in text.Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark)
                continue;

            sb.Append(char.IsLetterOrDigit(c) ? char.ToLowerInvariant(c) : ' ');
        }

        return string.Join(' ', sb.ToString().Split(' ', StringSplitOptions.RemoveEmptyEntries));
    }

    private static bool ContainsWord(string normalizedText, string word) => $" {normalizedText} ".Contains($" {word} ", StringComparison.Ordinal);

    /// <summary>
    /// Le titre cherché : sans « (…) », « [...] » ni suffixe « - … ». La recherche avancée de Deezer est stricte sur <c>track:"…"</c> : « We Will Rock You (Remastered 2011) » ne
    /// rend rien, alors que « We Will Rock You » rend toutes les versions, que <see cref="IsCloseVersion"/> trie ensuite. Un titre qui ne serait fait que de parenthèses reste tel quel.
    /// </summary>
    internal static string SearchTitle(string title)
    {
        var core = Clean(StripVersion(title));
        return core.Length > 0 ? core : Clean(title);
    }

    /// <summary>Le nom sans guillemet (qui casserait la requête avancée de Deezer).</summary>
    private static string Clean(string text) => text.Replace("\"", " ").Trim();
}
