using InSeconds.Api.Modules.Catalogue.Contracts;

namespace InSeconds.Api.Modules.Catalogue.Persistence;

/// <summary>
/// Applique les remplacements d'extraits (<see cref="ITrackSubstitutions"/>) à une liste de morceaux déjà lue : chaque titre qui a un remplacement actif est remplacé
/// par sa version jouable, à sa place dans l'ordre, sans doublon. Jamais appliquée avant d'écrire dans un cache :
/// ce qu'une source garde reste la lecture brute, le remplacement se refait à chaque lecture (« Refuser » joue donc tout de suite).
/// </summary>
internal static class PlaylistSubstitutions
{
    /// <summary>
    /// Les morceaux avec leurs remplaçants à la place des originaux (même rang). **Le natif gagne** : un remplaçant déjà dans la liste n'est pas ajouté une seconde fois (ni
    /// marqué), l'original est simplement retiré ; le premier d'un identifiant est gardé.
    /// </summary>
    public static List<PlaylistTrack> Replace(IReadOnlyList<PlaylistTrack> tracks, IReadOnlyDictionary<long, SubstitutionInfo> applied)
    {
        var seen = tracks.Where(t => !applied.ContainsKey(t.DeezerTrackId)).Select(t => t.DeezerTrackId).ToHashSet();
        List<PlaylistTrack> result = [];
        foreach (var track in tracks)
        {
            if (!applied.TryGetValue(track.DeezerTrackId, out var info))
            {
                if (result.All(t => t.DeezerTrackId != track.DeezerTrackId))
                    result.Add(track);
            }
            else if (seen.Add(info.ReplacementDeezerTrackId))
                result.Add(info.ToPlaylistTrack());
        }

        return result;
    }

    /// <summary>Le contenu d'une playlist convertie (Spotify) après remplacement de ses morceaux ; les perdus ne changent pas (ils n'ont pas d'identifiant Deezer).</summary>
    public static Task<PlaylistContent> ApplyAsync(PlaylistContent content, ITrackSubstitutions substitutions, CancellationToken ct) =>
        WithAsync(content, substitutions.ApplyAsync, ct);

    /// <summary>Comme <see cref="ApplyAsync"/>, sans rien écrire (<see cref="ITrackSubstitutions.PeekAsync"/> : la date de lecture des remplacements n'est pas touchée).</summary>
    public static Task<PlaylistContent> PeekAsync(PlaylistContent content, ITrackSubstitutions substitutions, CancellationToken ct) =>
        WithAsync(content, substitutions.PeekAsync, ct);

    private static async Task<PlaylistContent> WithAsync(
        PlaylistContent content, Func<IReadOnlyCollection<long>, CancellationToken, Task<IReadOnlyDictionary<long, SubstitutionInfo>>> read, CancellationToken ct)
    {
        if (content.Tracks.Count == 0)
            return content;

        var applied = await read([.. content.Tracks.Select(t => t.DeezerTrackId)], ct);
        return applied.Count == 0 ? content : content with { Tracks = Replace(content.Tracks, applied) };
    }
}
