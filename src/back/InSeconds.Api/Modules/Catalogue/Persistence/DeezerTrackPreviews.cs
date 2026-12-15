using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Deezer;

namespace InSeconds.Api.Modules.Catalogue.Persistence;

/// <summary>
/// L'extrait vient de <see cref="IPreviewProvider"/>, qui garde une adresse en mémoire tant qu'il lui reste assez de validité (piège 14 :
/// Deezer les signe pour 15 min, <c>PreviewUrlCache</c>). Les demandes d'un même appel partent en parallèle, mais au plus <see cref="MaxParallelLookups"/> à la fois :
/// le quota de Deezer est partagé par toute l'API (piège 16), un démarrage de partie ne doit pas le vider d'un coup.
/// </summary>
public sealed class DeezerTrackPreviews(IPreviewProvider previews) : ITrackPreviews
{
    internal const int MaxParallelLookups = 3;

    public async Task<IReadOnlyDictionary<int, string>> GetUrlsAsync(IReadOnlyCollection<TrackInfo> tracks, CancellationToken ct)
    {
        var urls = await GetUrlsByDeezerIdAsync(previews, tracks.Select(t => t.DeezerTrackId), ct);
        return tracks.Where(t => urls.ContainsKey(t.DeezerTrackId)).ToDictionary(t => t.Id, t => urls[t.DeezerTrackId]);
    }

    /// <summary>
    /// L'adresse fraîche de chaque morceau (une demande par identifiant), au plus <see cref="MaxParallelLookups"/> à la fois ; un morceau sans extrait
    /// trouvé est absent du résultat. Seul endroit où vit ce plafond.
    /// </summary>
    internal static async Task<IReadOnlyDictionary<long, string>> GetUrlsByDeezerIdAsync(
        IPreviewProvider previews, IEnumerable<long> deezerTrackIds, CancellationToken ct)
    {
        var lookups = await LookupByDeezerIdAsync(previews, deezerTrackIds, ct);
        return lookups
            .Where(l => l.Value is PreviewLookup.Found)
            .ToDictionary(l => l.Key, l => ((PreviewLookup.Found)l.Value).Url);
    }

    /// <summary>Le résultat brut de chaque demande (trouvé, sans extrait, ou Deezer qui n'a pas répondu), même plafond de parallélisme.</summary>
    internal static async Task<IReadOnlyDictionary<long, PreviewLookup>> LookupByDeezerIdAsync(
        IPreviewProvider previews, IEnumerable<long> deezerTrackIds, CancellationToken ct)
    {
        using var gate = new SemaphoreSlim(MaxParallelLookups);
        var lookups = await Task.WhenAll(deezerTrackIds.Distinct().Select(async id =>
        {
            await gate.WaitAsync(ct);
            try
            {
                return (Id: id, Lookup: await previews.GetPreviewAsync(id, ct));
            }
            finally
            {
                gate.Release();
            }
        }));
        return lookups.ToDictionary(l => l.Id, l => l.Lookup);
    }

    public async Task<TrackPreview> GetAsync(TrackInfo track, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(track);
        return await previews.GetPreviewAsync(track.DeezerTrackId, ct) switch
        {
            PreviewLookup.Found found => TrackPreview.Available(found.Url),
            PreviewLookup.Missing => TrackPreview.Missing,
            _ => TrackPreview.Unavailable,
        };
    }
}
