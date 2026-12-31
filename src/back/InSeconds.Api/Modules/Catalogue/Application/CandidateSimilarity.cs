namespace InSeconds.Api.Modules.Catalogue.Application;

/// <summary>Un morceau du pool ou du sas, avec ce qui permet de le reconnaître sous un autre identifiant Deezer.</summary>
/// <param name="Id">Identifiant du morceau (pool) ou du candidat (sas).</param>
public sealed record TrackIdentity(int Id, long DeezerTrackId, string Artist, string Title, int? ReleaseYear, string? Isrc, bool IsDismissed = false);

/// <summary>Pourquoi deux morceaux se ressemblent : même enregistrement (ISRC), ou même artiste et même titre (<see cref="TrackNameKey"/>).</summary>
public enum TrackMatch
{
    None,
    Title,
    Recording,
}

/// <summary>Le morceau proche d'un candidat : un indice pour l'admin, rien n'est bloqué.</summary>
public sealed record SimilarTrack(string Title, bool InSas);

/// <summary>
/// La règle unique du « doublon probable » : le même code ISRC, ou le même artiste et le même titre sans accents, ponctuation, parenthèses ni suffixe
/// « - … ». Une reprise par un autre artiste ne se ressemble pas. Un même identifiant Deezer n'est pas un « proche » : c'est le même morceau, déjà dit
/// par « déjà au pool ».
/// </summary>
public static class CandidateSimilarity
{
    public static TrackMatch Match(TrackIdentity candidate, TrackIdentity other)
    {
        if (candidate.DeezerTrackId == other.DeezerTrackId)
            return TrackMatch.None;
        if (candidate.Isrc is not null && string.Equals(candidate.Isrc, other.Isrc, StringComparison.OrdinalIgnoreCase))
            return TrackMatch.Recording;
        return NameKey(candidate) is { } key && key == NameKey(other) ? TrackMatch.Title : TrackMatch.None;
    }

    /// <summary>
    /// Pour chaque candidat du sas, le morceau proche à signaler : d'abord au pool, sinon un autre candidat du sas. Les morceaux sont rangés par clé
    /// une seule fois : la liste du sas compare des centaines de candidats à tout le pool.
    /// </summary>
    public static IReadOnlyDictionary<int, SimilarTrack> FindAll(
        IReadOnlyCollection<TrackIdentity> candidates, IReadOnlyCollection<TrackIdentity> pool, IReadOnlyCollection<TrackIdentity> sas)
    {
        var inPool = new Index(pool);
        // Un écarté est jugé, mais ne sert pas de repère.
        var inSas = new Index([.. sas.Where(t => !t.IsDismissed)]);
        var found = new Dictionary<int, SimilarTrack>();
        foreach (var candidate in candidates)
        {
            if (inPool.Find(candidate) is { } track)
                found[candidate.Id] = new SimilarTrack(track.Title, InSas: false);
            else if (inSas.Find(candidate) is { } other)
                found[candidate.Id] = new SimilarTrack(other.Title, InSas: true);
        }

        return found;
    }

    private static string? NameKey(TrackIdentity track)
    {
        // Un nom sans lettre ni chiffre donne une clé vide, qui confondrait tous les noms de ce genre.
        var key = TrackNameKey.Of(track.Artist, track.Title);
        return key.StartsWith('|') || key.EndsWith('|') ? null : key;
    }

    private sealed class Index
    {
        private readonly ILookup<string, TrackIdentity> _byIsrc;
        private readonly ILookup<string, TrackIdentity> _byName;

        public Index(IReadOnlyCollection<TrackIdentity> tracks)
        {
            _byIsrc = tracks.Where(t => t.Isrc is not null).ToLookup(t => t.Isrc!, StringComparer.OrdinalIgnoreCase);
            _byName = tracks.Select(t => (Track: t, Key: NameKey(t))).Where(t => t.Key is not null).ToLookup(t => t.Key!, t => t.Track);
        }

        public TrackIdentity? Find(TrackIdentity candidate)
        {
            IEnumerable<TrackIdentity> recording = candidate.Isrc is null ? [] : _byIsrc[candidate.Isrc];
            IEnumerable<TrackIdentity> named = NameKey(candidate) is { } key ? _byName[key] : [];
            return recording.Concat(named).FirstOrDefault(t => t.DeezerTrackId != candidate.DeezerTrackId);
        }
    }
}
