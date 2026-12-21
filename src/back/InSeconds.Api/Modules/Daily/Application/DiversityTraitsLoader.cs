using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Daily.Domain;

namespace InSeconds.Api.Modules.Daily.Application;

/// <summary>
/// Lit ce qu'il faut aux règles de diversité (artiste, genres, année) pour les morceaux d'un tirage : les tirables (jouables hors cooldown) et
/// les morceaux déjà retenus du défi. Une seule lecture du pool par tirage ; rien n'est stocké.
/// </summary>
public static class DiversityTraitsLoader
{
    public static async Task<IReadOnlyDictionary<int, TrackTraits>> LoadAsync(
        ITrackDirectory tracks, IReadOnlyList<int> playable, IReadOnlySet<int> inCooldown, IEnumerable<int> extra, CancellationToken ct)
    {
        var ids = playable.Where(id => !inCooldown.Contains(id)).Concat(extra).Distinct().ToList();
        var infos = await tracks.GetAsync(ids, ct);
        return infos.ToDictionary(
            pair => pair.Key, pair => TrackTraits.From(pair.Key, pair.Value.Artist, pair.Value.Genres, pair.Value.ReleaseYear));
    }
}
