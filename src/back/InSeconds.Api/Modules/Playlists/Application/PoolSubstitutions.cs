using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Playlists.Domain;

namespace InSeconds.Api.Modules.Playlists.Application;

/// <summary>
/// Les remplacements d'extraits (<see cref="ITrackSubstitutions"/>) vus du pool stocké (playlist faite à la main, morceaux retrouvés d'une playlist Spotify). Les
/// lignes du pool gardent leur identifiant d'origine : « Refuser » rétablit l'état d'avant.
/// </summary>
public static class PoolSubstitutions
{
    /// <summary>
    /// Les versions jouables des morceaux muets du pool, à tirer à leur place (au plus une par muet, dans l'ordre du pool, sans doublon). Les muets qui n'en ont pas encore
    /// sont mis en file pour qu'on en cherche une en arrière-plan : le tirage n'attend jamais Deezer.
    /// </summary>
    public static async Task<IReadOnlyList<PlaylistTrack>> ReplacementsAsync(
        IReadOnlyList<PoolAddition> pool, ITrackSubstitutions substitutions, SubstitutionOrigin origin, CancellationToken ct)
    {
        var silent = pool.Where(a => !a.IsDrawable).ToList();
        if (silent.Count == 0)
            return [];

        var applied = await substitutions.ApplyAsync([.. silent.Select(a => a.DeezerTrackId)], ct);
        var pending = silent.Where(a => !applied.ContainsKey(a.DeezerTrackId)).Select(a => new SubstitutionRequest(a.DeezerTrackId, a.Artist, a.Title)).ToList();
        if (pending.Count > 0)
            await substitutions.QueueAsync(pending, origin, ct);

        var members = new PoolMembers([.. pool.Where(a => a.IsDrawable).Select(a => a.DeezerTrackId)], [.. silent.Select(a => a.DeezerTrackId)]);
        return [.. PoolReplacements.Needed(members, applied).Select(info => info.ToPlaylistTrack())];
    }

    /// <summary>
    /// Les compteurs « jouables et muets » d'un pool, **après remplacements** : un muet qui a une version jouable n'est plus muet (et sa version, si elle n'est pas déjà dans le pool,
    /// compte parmi les jouables), comme au tirage. Lecture seule de la table.
    /// </summary>
    public static async Task<IReadOnlyDictionary<long, PoolCounts>> AdjustCountsAsync(
        IReadOnlyDictionary<long, PoolCounts> counts, Guid creatorId, IPoolAdditionStore pool, ITrackSubstitutions substitutions, CancellationToken ct)
    {
        var pools = await pool.ListPoolsWithSilentAsync(creatorId, ct);
        if (pools.Count == 0)
            return counts;

        var applied = await substitutions.ApplyAsync([.. pools.Values.SelectMany(p => p.Silent).Distinct()], ct);
        if (applied.Count == 0)
            return counts;

        var adjusted = counts.ToDictionary(c => c.Key, c => c.Value);
        foreach (var (playlistId, members) in pools)
        {
            if (adjusted.TryGetValue(playlistId, out var current))
                adjusted[playlistId] = AdjustOne(current, members, applied);
        }

        return adjusted;
    }

    /// <summary>Les compteurs d'un seul pool après remplacements (la règle d'<see cref="AdjustCountsAsync"/>, que l'écran Playlists de l'admin reprend tel quel).</summary>
    public static PoolCounts AdjustOne(PoolCounts current, PoolMembers members, IReadOnlyDictionary<long, SubstitutionInfo> applied)
    {
        var replaced = members.Silent.Count(applied.ContainsKey);
        // La même règle que le tirage : une version déjà au pool, ou choisie par deux muets, ne compte qu'une fois.
        return replaced == 0 ? current : new PoolCounts(current.Playable + PoolReplacements.Needed(members, applied).Count, Math.Max(0, current.Silent - replaced));
    }

    /// <summary>
    /// Met en file la recherche d'une version jouable pour des morceaux qui viennent d'être vus muets (ceux d'un défi, ou du pool d'un créateur).
    /// </summary>
    public static Task QueueAsync(IEnumerable<SubstitutionRequest> silent, SubstitutionOrigin origin, ITrackSubstitutions substitutions, CancellationToken ct)
    {
        var requests = silent.ToList();
        return requests.Count == 0 ? Task.CompletedTask : substitutions.QueueAsync(requests, origin, ct);
    }

    public static SubstitutionOrigin OriginOf(Challenge challenge) =>
        challenge.HandMade ? SubstitutionOrigin.HandMade : challenge.OriginReference is not null ? SubstitutionOrigin.SpotifyPlaylist : SubstitutionOrigin.DeezerPlaylist;
}
