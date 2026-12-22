using InSeconds.Api.Modules.Catalogue.Contracts;

namespace InSeconds.Api.Modules.Catalogue.Application;

/// <summary>
/// Réunit ce que chaque mode qui garde des playlists dit à la revue des remplacements (<see cref="ISubstitutionUsage"/>, un par mode) : Catalogue n'en connaît aucun, il interroge
/// tous ceux qui l'implémentent. Le code généré de l'endpoint demande ce service au conteneur (<c>AlwaysUseServiceLocationFor</c>) : ajouter un mode ne le régénère pas.
/// </summary>
public sealed class SubstitutionPlaylistLinks(IEnumerable<ISubstitutionUsage> usages)
{
    /// <summary>Les titres d'origine de cette playlist (identifiant de son écran) : le premier mode qui la connaît répond ; <c>null</c> si aucun.</summary>
    public async Task<SubstitutionPlaylistScope?> ScopeOfAsync(int playlistId, CancellationToken ct)
    {
        foreach (var usage in usages)
            if (await usage.ScopeOfAsync(playlistId, ct) is { } scope)
                return scope;
        return null;
    }

    /// <summary>Pour ces titres d'origine, les playlists qui les utilisent, tous modes confondus ; un titre sans playlist est absent.</summary>
    public async Task<IReadOnlyDictionary<long, IReadOnlyList<SubstitutionPlaylist>>> UsedByAsync(IReadOnlyCollection<long> originals, CancellationToken ct)
    {
        var used = new Dictionary<long, List<SubstitutionPlaylist>>();
        foreach (var usage in usages)
            foreach (var (original, playlists) in await usage.UsedByAsync(originals, ct))
            {
                if (!used.TryGetValue(original, out var known))
                    used[original] = known = [];
                known.AddRange(playlists);
            }
        return used.ToDictionary(u => u.Key, u => (IReadOnlyList<SubstitutionPlaylist>)u.Value);
    }
}
