using InSeconds.Api.Modules.Catalogue.Contracts;

namespace InSeconds.Api.Modules.Catalogue.Application;

/// <summary>L'avis des joueurs tous modes confondus : la somme de l'<see cref="ITrackFeedback"/> de chaque mode enregistré.</summary>
public sealed class TrackFeedbackTotals(IEnumerable<ITrackFeedback> modes)
{
    public async Task<IReadOnlyDictionary<int, TrackFeedback>> ListAsync(CancellationToken ct)
    {
        var totals = new Dictionary<int, TrackFeedback>();
        // L'un après l'autre : les modes partagent la même connexion à la base.
        foreach (var mode in modes)
            foreach (var (trackId, feedback) in await mode.ListAsync(ct))
                totals[trackId] = totals.GetValueOrDefault(trackId, TrackFeedback.None).Plus(feedback);
        return totals;
    }

    public async Task<IReadOnlyDictionary<int, TrackTotals>> ListTotalsAsync(CancellationToken ct)
    {
        var totals = new Dictionary<int, TrackTotals>();
        foreach (var mode in modes)
            foreach (var (trackId, heard) in await mode.ListTotalsAsync(ct))
                totals[trackId] = totals.GetValueOrDefault(trackId, TrackTotals.None).Plus(heard);
        return totals;
    }
}
