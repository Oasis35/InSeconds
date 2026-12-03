using InSeconds.Api.Modules.Catalogue.Domain;
using InSeconds.Deezer;

namespace InSeconds.Api.Modules.Catalogue.Application;

/// <summary>Pourquoi un morceau de Deezer n'entre pas au sas (ou qu'il y entre).</summary>
public enum NewTrackVerdict
{
    Accepted,

    /// <summary>Déjà au pool (désactivés compris) ou déjà candidat (écartés compris).</summary>
    Known,

    NoPreview,

    BelowRank,

    /// <summary>Autre version d'un morceau déjà connu (<see cref="TrackNameKey"/>).</summary>
    OtherVersion,
}

/// <summary>
/// La règle unique qui décide si un morceau de Deezer peut entrer au sas « À valider » : la tâche de suggestion et la proposition d'un
/// contributeur passent par elle. Dans cet ordre : connu, sans extrait, sous le rang minimal, autre version d'un morceau connu. Un morceau
/// accepté retient son nom (un second morceau de même nom dans le même passage est une autre version).
/// </summary>
public sealed class NewTrackFilter
{
    private readonly IReadOnlySet<long> _knownIds;
    private readonly HashSet<string> _seenNames;
    private readonly int _minRank;

    public NewTrackFilter(IReadOnlySet<long> knownIds, HashSet<string> seenNames, int minRank)
    {
        _knownIds = knownIds;
        _seenNames = seenNames;
        _minRank = minRank;
    }

    /// <summary>Lit ce qu'il faut pour juger ces morceaux : les identifiants connus et les noms du pool et du sas.</summary>
    public static async Task<NewTrackFilter> LoadAsync(
        IReadOnlyCollection<long> deezerTrackIds, ICatalogueStore catalogue, ICandidateStore candidates, int minRank, CancellationToken ct)
    {
        var known = new HashSet<long>(await catalogue.DeezerIdsInPoolAsync(deezerTrackIds, ct));
        known.UnionWith(await candidates.DeezerIdsKnownAsync(deezerTrackIds, ct));

        var seenNames = new HashSet<string>();
        foreach (var name in await catalogue.ListPoolNamesAsync(ct))
            seenNames.Add(TrackNameKey.Of(name.Artist, name.Title));
        foreach (var name in await candidates.ListReadNamesAsync(ct))
            seenNames.Add(TrackNameKey.Of(name.Artist, name.Title));
        return new NewTrackFilter(known, seenNames, minRank);
    }

    public NewTrackVerdict Check(DeezerTrack track)
    {
        if (_knownIds.Contains(track.DeezerTrackId))
            return NewTrackVerdict.Known;
        if (string.IsNullOrEmpty(track.PreviewUrl))
            return NewTrackVerdict.NoPreview;
        if ((track.Rank ?? 0) < _minRank)
            return NewTrackVerdict.BelowRank;
        return _seenNames.Add(TrackNameKey.Of(track.Artist, track.Title)) ? NewTrackVerdict.Accepted : NewTrackVerdict.OtherVersion;
    }
}
