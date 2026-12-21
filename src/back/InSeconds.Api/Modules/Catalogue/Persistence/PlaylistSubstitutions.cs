using InSeconds.Api.Modules.Catalogue.Contracts;

namespace InSeconds.Api.Modules.Catalogue.Persistence;

/// <summary>
/// Applique les remplacements d'extraits (<see cref="ITrackSubstitutions"/>) à une liste de morceaux déjà lue : chaque titre qui a un remplacement actif est remplacé
/// par sa version jouable, à sa place dans l'ordre, sans doublon. La lecture de la table ne rend rien réglage fermé. Jamais appliquée avant d'écrire dans un cache :
/// ce qu'une source garde reste la lecture brute, le remplacement se refait à chaque lecture (« Refuser » joue donc tout de suite).
/// </summary>
internal static class PlaylistSubstitutions
{
    /// <summary>Le remplaçant tel que le tirage le lit : pas de pochette (le remplacement n'en garde aucune, piège 47), titre affiché nettoyé.</summary>
    public static PlaylistTrack ToTrack(SubstitutionInfo info) =>
        new(info.ReplacementDeezerTrackId, info.ReplacementArtist, info.ReplacementTitle, TrackTitles.CleanDisplayTitle(info.ReplacementTitle), null,
            new TrackSubstitution(info.OriginalDeezerTrackId, info.Kind));

    /// <summary>Les morceaux avec leurs remplaçants à la place des originaux (même rang), le premier d'un identifiant gardé.</summary>
    public static List<PlaylistTrack> Replace(IReadOnlyList<PlaylistTrack> tracks, IReadOnlyDictionary<long, SubstitutionInfo> applied) =>
        [.. tracks.Select(t => applied.TryGetValue(t.DeezerTrackId, out var info) ? ToTrack(info) : t).DistinctBy(t => t.DeezerTrackId)];

    /// <summary>Le contenu d'une playlist convertie (Spotify) après remplacement de ses morceaux ; les perdus ne changent pas (ils n'ont pas d'identifiant Deezer).</summary>
    public static async Task<PlaylistContent> ApplyAsync(PlaylistContent content, ITrackSubstitutions substitutions, CancellationToken ct)
    {
        if (content.Tracks.Count == 0)
            return content;

        var applied = await substitutions.ApplyAsync([.. content.Tracks.Select(t => t.DeezerTrackId)], ct);
        return applied.Count == 0 ? content : content with { Tracks = Replace(content.Tracks, applied) };
    }
}
