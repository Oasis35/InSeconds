using InSeconds.Api.Modules.Catalogue.Contracts;

namespace InSeconds.Api.Modules.Catalogue.Application;

/// <summary>Le tri de la liste du sas : une valeur par colonne d'indicateur. Le tri par défaut garde l'ordre d'import (l'écran applique alors le sien).</summary>
public static class CandidateSort
{
    public const string Default = "default";
    public const string Rank = "rank";
    public const string Fans = "fans";
    public const string Rate = "rate";
    public const string Added = "added";

    public static bool IsValid(string? sort) => string.IsNullOrEmpty(sort) || sort is Default or Rank or Fans or Rate or Added;

    /// <summary>
    /// Trie la liste : toujours du plus fort au plus faible (le plus connu, le plus de fans, le plus trouvé, le plus récent), les valeurs vides à la fin, et à
    /// égalité l'ordre d'import. Le tri par défaut ne touche pas à l'ordre reçu.
    /// </summary>
    public static IReadOnlyList<CandidateItem> Apply(IReadOnlyList<CandidateItem> items, string? sort) => sort switch
    {
        Rank => [.. items.OrderBy(i => i.Rank is null).ThenByDescending(i => i.Rank).ThenBy(i => i.Id)],
        Fans => [.. items.OrderBy(i => i.ArtistFans is null).ThenByDescending(i => i.ArtistFans).ThenBy(i => i.Id)],
        Rate => [.. items.OrderBy(i => i.ArtistFoundPercent is null).ThenByDescending(i => i.ArtistFoundPercent).ThenBy(i => i.Id)],
        Added => [.. items.OrderByDescending(i => i.AddedAt ?? DateTimeOffset.MinValue).ThenBy(i => i.Id)],
        _ => items,
    };
}

/// <summary>Ce que les joueurs ont fait des morceaux d'un artiste déjà au pool : de quoi juger s'il se reconnaît.</summary>
/// <param name="AnswerCount">Les réponses données sur ces morceaux, tous modes confondus.</param>
/// <param name="FoundCount">Parmi elles, celles qui ont trouvé l'artiste ou le titre (la définition de « Trouvé » du pool).</param>
/// <param name="PoolTrackCount">Les morceaux de l'artiste au pool.</param>
public sealed record ArtistRate(int AnswerCount, int FoundCount, int PoolTrackCount)
{
    /// <summary>Au moins ce nombre de réponses cumulées pour qu'un taux se montre : en dessous, « peu de données », rien n'est affiché.</summary>
    public const int MinAnswers = 10;

    /// <summary>Le taux « Trouvé » en pour cent entier ; vide sous <see cref="MinAnswers"/> réponses.</summary>
    public int? Percent => AnswerCount < MinAnswers ? null : (int)Math.Round(FoundCount * 100d / AnswerCount, MidpointRounding.AwayFromZero);
}

/// <summary>
/// Le taux « Trouvé » de l'artiste d'un candidat, calculé à la lecture de la liste, **rien de stocké** : les réponses des morceaux de l'artiste **déjà au
/// pool**, lues par <see cref="ITrackPoolUsage"/> (le chemin qui donne déjà le taux de chaque morceau à l'admin, mode par mode puis réuni : Catalogue ne connaît
/// aucun mode). Un artiste se reconnaît à son nom normalisé (<see cref="TrackNameKey.OfArtist"/> : sans accents, casse ni ponctuation) : une approximation,
/// qui rate un « feat. » placé dans le nom. Aucune donnée de joueur : un agrégat.
/// </summary>
internal static class ArtistRates
{
    /// <summary>Les taux des artistes de ces candidats ; un artiste sans morceau au pool n'y figure pas.</summary>
    public static async Task<IReadOnlyDictionary<string, ArtistRate>> ComputeAsync(
        IEnumerable<string?> candidateArtists, ICatalogueQueries queries, ITrackPoolUsage usage, CancellationToken ct)
    {
        // Un nom sans lettre ni chiffre (« !!! ») donne une clé vide : elle ne reconnaît aucun artiste (elle se confondrait avec tous les noms de ce genre).
        var wanted = candidateArtists.Where(a => !string.IsNullOrWhiteSpace(a)).Select(a => TrackNameKey.OfArtist(a!)).Where(k => k.Length > 0).ToHashSet();
        if (wanted.Count == 0)
            return new Dictionary<string, ArtistRate>();

        var byArtist = (await queries.ListPoolTrackArtistsAsync(ct))
            .Select(t => (t.TrackId, Key: TrackNameKey.OfArtist(t.Artist)))
            .Where(t => wanted.Contains(t.Key))
            .GroupBy(t => t.Key)
            .ToDictionary(g => g.Key, g => g.Select(t => t.TrackId).ToList());
        if (byArtist.Count == 0)
            return new Dictionary<string, ArtistRate>();

        var usages = await usage.GetAsync([.. byArtist.Values.SelectMany(ids => ids)], ct);
        return byArtist.ToDictionary(
            p => p.Key,
            p => new ArtistRate(
                p.Value.Sum(id => usages.GetValueOrDefault(id)?.AnswerCount ?? 0),
                p.Value.Sum(id => usages.GetValueOrDefault(id)?.FoundCount ?? 0),
                p.Value.Count));
    }
}
