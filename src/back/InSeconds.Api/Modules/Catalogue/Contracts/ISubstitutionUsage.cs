namespace InSeconds.Api.Modules.Catalogue.Contracts;

/// <summary>Une playlist d'un mode, vue par la revue des remplacements : son identifiant dans l'écran du mode (l'admin y mène) et son titre. Jamais un joueur, un lien ni une pochette.</summary>
public sealed record SubstitutionPlaylist(int Id, string Title);

/// <summary>Les titres d'origine (muets, remplacés ou non) qu'une playlist utilise, et sa taille annoncée par le service d'origine (<c>null</c> si inconnue).</summary>
public sealed record SubstitutionPlaylistScope(SubstitutionPlaylist Playlist, int? Announced, IReadOnlySet<long> Originals);

/// <summary>
/// Un mode qui garde des playlists : dit à la revue des remplacements, **en lecture seule, pour l'admin**, quels titres d'origine une playlist utilise et quelles playlists utilisent un titre. Catalogue
/// ne connaît aucun mode : il interroge tous ceux qui implémentent ce contrat. Aucun appel à Deezer ni à Spotify : seulement ce que le mode garde (défis tirés, pool, liste en cache).
/// </summary>
public interface ISubstitutionUsage
{
    /// <summary>Les titres d'origine de cette playlist (identifiant de son écran) ; <c>null</c> si ce mode ne la connaît pas.</summary>
    Task<SubstitutionPlaylistScope?> ScopeOfAsync(int playlistId, CancellationToken ct);

    /// <summary>Pour ces titres d'origine, les playlists qui les utilisent (muets de leur pool, ou remplacés dans un de leurs défis tirés) ; un titre sans playlist est absent.</summary>
    Task<IReadOnlyDictionary<long, IReadOnlyList<SubstitutionPlaylist>>> UsedByAsync(IReadOnlyCollection<long> originals, CancellationToken ct);
}
