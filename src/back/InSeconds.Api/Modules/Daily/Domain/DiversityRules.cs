using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace InSeconds.Api.Modules.Daily.Domain;

/// <summary>Les règles de diversité qu'un tirage a dû lâcher, de la plus stricte à la plus lâche (dans cet ordre : genre, décennie, artiste).</summary>
public enum DiversityRelaxation
{
    /// <summary>Un seul morceau par artiste, par genre et par décennie : rien n'a été lâché.</summary>
    Strict = 0,

    /// <summary>Le genre est lâché : artiste et décennie tiennent.</summary>
    NoGenre = 1,

    /// <summary>Le genre et la décennie sont lâchés : seul l'artiste tient.</summary>
    NoGenreNoDecade = 2,

    /// <summary>Plus aucune règle (le pool ne laisse rien d'autre) : le tirage d'avant la diversité.</summary>
    NoRules = 3,
}

/// <summary>Les règles qui valent à un niveau de <see cref="DiversityRelaxation"/>.</summary>
public readonly record struct DiversityRules(bool Artist, bool Genre, bool Decade)
{
    public static DiversityRules For(DiversityRelaxation level) => level switch
    {
        DiversityRelaxation.Strict => new(true, true, true),
        DiversityRelaxation.NoGenre => new(true, false, true),
        DiversityRelaxation.NoGenreNoDecade => new(true, false, false),
        _ => new(false, false, false),
    };
}

/// <summary>
/// Ce qui compte pour la diversité d'un morceau : ses artistes (plusieurs si « feat », « & », virgule…), ses genres et sa décennie.
/// Construit par l'application à partir de la fiche du morceau ; aucune donnée de joueur.
/// </summary>
/// <param name="Id">Le morceau.</param>
/// <param name="Artists">Les noms d'artiste normalisés : deux morceaux qui en partagent un sont du même artiste.</param>
/// <param name="Genres">Les genres de l'album (Deezer ou admin) : deux morceaux qui en partagent un sont du même genre.</param>
/// <param name="Decade">La décennie de l'année de sortie (1990, 2020…) ; vide si l'année est inconnue : aucune décennie.</param>
public sealed record TrackTraits(int Id, IReadOnlySet<string> Artists, IReadOnlySet<string> Genres, int? Decade)
{
    private static readonly Regex ArtistSeparators = new(
        @"\s+(?:feat\.?|ft\.?|featuring)\s+|\s*[,&;]\s*",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant, TimeSpan.FromSeconds(1));

    public static TrackTraits From(int id, string artist, IEnumerable<string> genres, int? releaseYear) =>
        new(id, ArtistKeys(artist), genres.Select(g => g.Trim().ToLowerInvariant()).Where(g => g.Length > 0).ToHashSet(),
            releaseYear is { } y and > 0 ? y / 10 * 10 : null);

    /// <summary>Les artistes d'un nom brut : casse, accents et espaces ignorés, coupé sur « feat », « ft », « & », virgule et point-virgule (« Of Monsters and Men » ou « Florence + the Machine » restent entiers)</summary>
    public static IReadOnlySet<string> ArtistKeys(string artist)
    {
        var keys = new HashSet<string>();
        foreach (var part in ArtistSeparators.Split(artist ?? string.Empty))
        {
            var key = Normalize(part);
            if (key.Length > 0)
                keys.Add(key);
        }

        return keys;
    }

    private static string Normalize(string text)
    {
        var sb = new StringBuilder();
        foreach (var c in text.Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark)
                continue;
            if (char.IsLetterOrDigit(c))
                sb.Append(char.ToLowerInvariant(c));
        }

        return sb.ToString();
    }
}

/// <summary>Ce qu'un tirage a déjà pris : les artistes, genres et décennies des morceaux retenus.</summary>
public sealed class DiversityTaken
{
    private readonly HashSet<string> _artists = [];
    private readonly HashSet<string> _genres = [];
    private readonly HashSet<int> _decades = [];

    /// <summary>Le morceau peut-il s'ajouter sans heurter une règle active ?</summary>
    public bool Accepts(TrackTraits track, DiversityRules rules) =>
        !(rules.Artist && track.Artists.Overlaps(_artists))
        && !(rules.Genre && track.Genres.Overlaps(_genres))
        && !(rules.Decade && track.Decade is { } d && _decades.Contains(d));

    public void Add(TrackTraits track)
    {
        _artists.UnionWith(track.Artists);
        _genres.UnionWith(track.Genres);
        if (track.Decade is { } d)
            _decades.Add(d);
    }
}
