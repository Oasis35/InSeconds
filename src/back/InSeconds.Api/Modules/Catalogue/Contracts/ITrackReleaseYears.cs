namespace InSeconds.Api.Modules.Catalogue.Contracts;

/// <summary>
/// L'année de première sortie d'un morceau désigné par son identifiant Deezer, qu'il soit au pool ou non (les morceaux des playlists n'y sont pas). Elle est
/// cherchée en arrière-plan, chez Deezer puis chez MusicBrainz, et gardée : un morceau déjà demandé ne redemande rien.
/// </summary>
public interface ITrackReleaseYears
{
    /// <summary>
    /// Les années connues, par identifiant Deezer (la plus ancienne de celles de Deezer, de MusicBrainz et du pool) ; un morceau sans année connue est absent.
    /// Lecture seule : aucun appel à Deezer ni à MusicBrainz.
    /// </summary>
    Task<IReadOnlyDictionary<long, int>> PeekAsync(IReadOnlyCollection<long> deezerTrackIds, CancellationToken ct);

    /// <summary>Met en file la recherche des années qui manquent. Rien ne l'attend ; sans rien à chercher, ne fait rien.</summary>
    Task QueueAsync(IReadOnlyCollection<long> deezerTrackIds, CancellationToken ct);
}
