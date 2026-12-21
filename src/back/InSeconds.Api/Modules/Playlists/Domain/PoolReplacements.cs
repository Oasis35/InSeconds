using InSeconds.Api.Modules.Catalogue.Contracts;

namespace InSeconds.Api.Modules.Playlists.Domain;

/// <summary>
/// La règle unique des remplacements d'un pool stocké : quelles versions jouables s'ajoutent au pool à la place de ses muets. Une version déjà dans le pool, ou choisie par
/// deux muets, ne compte qu'une fois. Le tirage (<c>PoolSubstitutions.ReplacementsAsync</c>) et les compteurs de « Tes playlists » (<c>AdjustCountsAsync</c>) s'en servent
/// tous deux : ils ne peuvent donc pas diverger.
/// </summary>
public static class PoolReplacements
{
    /// <summary>Les remplacements à ajouter au pool, dans l'ordre des muets, sans doublon avec le pool ni entre eux.</summary>
    public static IReadOnlyList<SubstitutionInfo> Needed(PoolMembers pool, IReadOnlyDictionary<long, SubstitutionInfo> applied)
    {
        ArgumentNullException.ThrowIfNull(pool);
        ArgumentNullException.ThrowIfNull(applied);
        var present = pool.Drawable.ToHashSet();
        return [.. pool.Silent.Where(applied.ContainsKey).Select(id => applied[id]).Where(info => present.Add(info.ReplacementDeezerTrackId))];
    }
}
