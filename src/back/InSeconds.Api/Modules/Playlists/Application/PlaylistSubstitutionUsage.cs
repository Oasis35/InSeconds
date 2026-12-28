using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Playlists.Domain;

namespace InSeconds.Api.Modules.Playlists.Application;

/// <summary>
/// Ce que la revue des remplacements demande à Playlists (<see cref="ISubstitutionUsage"/>, contrat de Catalogue, qui ne connaît aucun mode) : quels titres d'origine une playlist utilise, et
/// quelles playlists utilisent un titre. Lecture seule et admin seulement (la route de Catalogue est sous la policy Admin) ; n'appelle jamais Deezer ni Spotify, n'écrit rien, ne montre ni
/// pseudo, ni code de lien, ni pochette. La taille annoncée est celle de la fiche de la playlist (le même calcul), pour que le bandeau et la fiche disent la même chose. Un titre muet connu
/// seulement par la liste en cache d'une playlist Deezer, jamais tiré dans un de ses défis, ne donne pas de puce « utilisé dans » : la playlist le retrouve par son filtre.
/// </summary>
public sealed class PlaylistSubstitutionUsage(
    IPlaylistAdminQueries queries, IPlaylistSourceStore sources, ITrackSubstitutions substitutions, IPlaylistSource source, IChallengeStore challenges, PlaylistsRules rules, IPlaylistTitleMasks masks, TimeProvider time)
    : ISubstitutionUsage
{
    public async Task<SubstitutionPlaylistScope?> ScopeOfAsync(int playlistId, CancellationToken ct)
    {
        // La lecture de la fiche, telle quelle : seulement ce que les tables et le cache gardent (aucun appel à Deezer ni à Spotify).
        var loaded = await GetAdminPlaylistEndpoint.LoadAsync(playlistId, queries, sources, substitutions, source, challenges, rules, masks, ct);
        if (loaded.Detail is not { } detail)
            return null;

        // Les muets de la liste en cache ou du pool (les remplacés comptent : leur ligne garde l'original), et les originaux déjà remplacés dans le dernier défi tiré.
        HashSet<long> originals = [.. detail.Tracks.Where(t => t.SubstitutedFromTrackId is not null).Select(t => t.SubstitutedFromTrackId!.Value)];
        originals.UnionWith(detail.Pool.Where(p => p.State == PreviewState.Silent).Select(p => p.DeezerTrackId));
        if (loaded.Content?.SilentOriginals is { } silent)
            originals.UnionWith(silent);

        var announced = GetAdminPlaylistEndpoint.Summarize(loaded, new Dictionary<Guid, string>(), time.GetUtcNow()).Announced;
        return new SubstitutionPlaylistScope(new SubstitutionPlaylist(detail.Row.ChallengeId, detail.Row.Title), announced, originals);
    }

    public async Task<IReadOnlyDictionary<long, IReadOnlyList<SubstitutionPlaylist>>> UsedByAsync(IReadOnlyCollection<long> originals, CancellationToken ct) =>
        (await queries.UsedByAsync(originals, ct)).ToDictionary(u => u.Key, u => (IReadOnlyList<SubstitutionPlaylist>)[.. u.Value.Select(p => new SubstitutionPlaylist(p.ChallengeId, p.Title))]);
}
