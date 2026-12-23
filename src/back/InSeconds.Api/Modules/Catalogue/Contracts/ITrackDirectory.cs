namespace InSeconds.Api.Modules.Catalogue.Contracts;

/// <summary>Un morceau, pour les modules qui le jouent (Gameplay et les modes).</summary>
/// <param name="Artist">Nom de référence pour corriger les réponses.</param>
/// <param name="Title">Titre brut de Deezer, référence de correction.</param>
/// <param name="AltTitles">Autres titres acceptés comme bonne réponse (admin) ; vide : aucun. Jamais montrés au joueur.</param>
/// <param name="DisplayTitle">Titre montré au joueur (sans parenthèses ni crochets, <see cref="TrackTitles.CleanDisplayTitle"/>).</param>
/// <param name="CoverUrl">Adresse de la pochette, reconstruite avec <c>Catalogue:CoverUrlTemplate</c>.</param>
/// <param name="ArtistCountry">Pays de rattachement de l'artiste (ISO 3166-1, deux lettres), vide s'il n'est pas connu.</param>
/// <param name="DeezerRank">Rang (popularité) chez Deezer, vide s'il n'a jamais été lu.</param>
/// <param name="Genres">Noms des genres de l'album du morceau (Deezer), par ordre alphabétique ; vide tant qu'ils ne sont pas lus, ou si l'album n'en a pas. Servis par la carte « Genre ».</param>
/// <param name="ThemeIds">Les thèmes que l'admin a associés au morceau (<see cref="ITrackDirectory.ListThemesAsync"/> en donne les noms), vide : aucun.</param>
public sealed record TrackInfo(
    int Id, long DeezerTrackId, string Artist, string Title, string DisplayTitle, string? CoverUrl, int? ReleaseYear, int? DeezerRank,
    IReadOnlyList<string> Genres, IReadOnlyList<int>? ThemeIds = null, IReadOnlyList<string>? AltTitles = null, string? ArtistCountry = null);

/// <summary>Lecture des morceaux par les autres modules.</summary>
public interface ITrackDirectory
{
    /// <summary>Les morceaux de ces identifiants ; un identifiant inconnu est absent du résultat.</summary>
    Task<IReadOnlyDictionary<int, TrackInfo>> GetAsync(IReadOnlyCollection<int> trackIds, CancellationToken ct);

    /// <summary>
    /// Les identifiants des morceaux qu'un mode peut faire jouer : non désactivés, extrait disponible (jamais « inconnu »).
    /// Triés par identifiant : un tirage à graine doit partir du même ordre à chaque appel.
    /// </summary>
    Task<IReadOnlyList<int>> ListPlayableIdsAsync(CancellationToken ct);

    /// <summary>Les thèmes de la liste de l'admin : identifiant et nom.</summary>
    Task<IReadOnlyDictionary<int, string>> ListThemesAsync(CancellationToken ct);

    /// <summary>Les icônes des thèmes (le nom d'une icône Lucide), par identifiant de thème ; un thème sans icône est absent.</summary>
    Task<IReadOnlyDictionary<int, string>> ListThemeIconsAsync(CancellationToken ct);
}
