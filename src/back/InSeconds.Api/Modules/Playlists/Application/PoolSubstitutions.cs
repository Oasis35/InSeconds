using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Playlists.Domain;

namespace InSeconds.Api.Modules.Playlists.Application;

/// <summary>
/// Les remplacements d'extraits (<see cref="ITrackSubstitutions"/>) vus du pool stocké (playlist faite à la main, morceaux retrouvés d'une playlist Spotify). Les
/// lignes du pool gardent leur identifiant d'origine : « Refuser » rétablit l'état d'avant. Réglage fermé : rien n'est rendu, rien n'est mis en file.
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

        return [.. silent
            .Where(a => applied.ContainsKey(a.DeezerTrackId))
            .Select(a => ToTrack(applied[a.DeezerTrackId]))
            .DistinctBy(t => t.DeezerTrackId)];
    }

    /// <summary>
    /// Met en file la recherche d'une version jouable pour des morceaux qui viennent d'être vus muets (ceux d'un défi, ou du pool d'un créateur). Sans effet réglage fermé.
    /// </summary>
    public static Task QueueAsync(IEnumerable<SubstitutionRequest> silent, SubstitutionOrigin origin, ITrackSubstitutions substitutions, CancellationToken ct)
    {
        var requests = silent.ToList();
        return requests.Count == 0 ? Task.CompletedTask : substitutions.QueueAsync(requests, origin, ct);
    }

    public static SubstitutionOrigin OriginOf(Challenge challenge) =>
        challenge.HandMade ? SubstitutionOrigin.HandMade : challenge.OriginReference is not null ? SubstitutionOrigin.SpotifyPlaylist : SubstitutionOrigin.DeezerPlaylist;

    /// <summary>Le remplaçant tel que le tirage le lit. Pas de pochette : le remplacement n'en garde aucune (piège 47).</summary>
    public static PlaylistTrack ToTrack(SubstitutionInfo info) =>
        new(info.ReplacementDeezerTrackId, info.ReplacementArtist, info.ReplacementTitle, TrackTitles.CleanDisplayTitle(info.ReplacementTitle), null,
            new TrackSubstitution(info.OriginalDeezerTrackId, info.Kind));
}
