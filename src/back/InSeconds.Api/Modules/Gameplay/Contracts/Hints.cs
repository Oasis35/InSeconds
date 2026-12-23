using System.Globalization;

namespace InSeconds.Api.Modules.Gameplay.Contracts;

/// <summary>Ce que révèle un indice.</summary>
public enum HintKind
{
    /// <summary>La décennie de sortie, rendue par son premier millésime (« 1990 » pour les années 90).</summary>
    Decade,

    /// <summary>Les initiales de l'artiste, mot par mot (« D. P. »), sans la longueur des mots.</summary>
    ArtistInitials,

    /// <summary>Les initiales du titre, mot par mot.</summary>
    TitleInitials,

    /// <summary>Le pays de rattachement de l'artiste, en code ISO à deux lettres : le front l'écrit dans la langue du joueur.</summary>
    Country,
}

/// <summary>Le nom d'un <see cref="HintKind"/> dans les réponses de l'API : le même pour tous les modes, que le front lit.</summary>
public static class HintKindNames
{
    public static string WireName(this HintKind kind) => kind switch
    {
        HintKind.Decade => "decade",
        HintKind.ArtistInitials => "artist_initials",
        HintKind.Country => "country",
        _ => "title_initials",
    };
}

/// <summary>Ce qu'un indice a besoin de savoir du morceau : le nom de référence, le titre montré au joueur, l'année de sortie et le pays de l'artiste s'ils sont connus.</summary>
public sealed record HintSubject(string Artist, string Title, int? ReleaseYear, string? Country = null);

/// <summary>Un élément révélé : sa nature et sa valeur (jamais vide).</summary>
public sealed record HintFact(HintKind Kind, string Value);

/// <summary>
/// Les indices d'un morceau, par niveau (1 à <see cref="LevelCount"/>). Les niveaux **ne se cumulent pas** : chacun révèle autre chose,
/// sauf le dernier, qui réunit tout. Le pays accompagne les initiales de l'artiste. Le mode choisit le niveau d'après l'écoute que le serveur a vue (jamais le client) et le fige à la prise.
/// </summary>
public static class TrackHints
{
    public const int LevelCount = 4;

    /// <summary>Niveau 1 : la décennie. Niveau 2 : le pays (s'il est connu) et les initiales de l'artiste. Niveau 3 : celles du titre. Niveau 4 : tout.</summary>
    public static IReadOnlyList<HintFact> Reveal(int level, HintSubject subject)
    {
        ArgumentNullException.ThrowIfNull(subject);
        if (level is < 1 or > LevelCount)
            throw new ArgumentOutOfRangeException(nameof(level));

        return level switch
        {
            1 => [DecadeOrArtist(subject)],
            2 => Artist(subject),
            3 => [TitleFact(subject)],
            _ => All(subject),
        };
    }

    /// <summary>
    /// « Daft Punk » donne « D. P. » : la première lettre ou le premier chiffre de chaque mot, en majuscule. Un nom sans mot (donnée corrompue)
    /// donne un texte vide plutôt qu'une erreur.
    /// </summary>
    public static string Initials(string name)
    {
        ArgumentNullException.ThrowIfNull(name);
        var initials = name
            .Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)
            .Select(word => word.FirstOrDefault(char.IsLetterOrDigit))
            .Where(c => c != default)
            .Select(c => char.ToUpper(c, CultureInfo.InvariantCulture) + ".");
        return string.Join(' ', initials);
    }

    /// <summary>Le premier millésime de la décennie (1994 donne 1990).</summary>
    public static int DecadeOf(int year) => year / 10 * 10;

    private static List<HintFact> All(HintSubject subject)
    {
        var facts = new List<HintFact>();
        if (subject.ReleaseYear is { } year)
            facts.Add(new HintFact(HintKind.Decade, DecadeOf(year).ToString(CultureInfo.InvariantCulture)));
        facts.AddRange(Artist(subject));
        facts.Add(TitleFact(subject));
        return facts;
    }

    private static List<HintFact> Artist(HintSubject subject) =>
        subject.Country is { Length: > 0 } country
            ? [new HintFact(HintKind.Country, country), ArtistFact(subject)]
            : [ArtistFact(subject)];

    // Une année inconnue (morceau ajouté avant qu'on la capture) : le niveau 1 retombe sur les initiales de l'artiste plutôt que de ne rien dire.
    private static HintFact DecadeOrArtist(HintSubject subject) =>
        subject.ReleaseYear is { } year
            ? new HintFact(HintKind.Decade, DecadeOf(year).ToString(CultureInfo.InvariantCulture))
            : ArtistFact(subject);

    private static HintFact ArtistFact(HintSubject subject) => new(HintKind.ArtistInitials, Initials(subject.Artist));

    private static HintFact TitleFact(HintSubject subject) => new(HintKind.TitleInitials, Initials(subject.Title));
}
