namespace InSeconds.Api.Modules.Catalogue.Contracts;

/// <summary>Le lien entre un titre sans extrait et sa version jouable.</summary>
public enum SubstitutionKind
{
    /// <summary>Même ISRC : le même enregistrement, sous un autre identifiant Deezer.</summary>
    SameIsrc = 1,

    /// <summary>Version proche (même artiste, même titre, durée proche, sans « live » ou « remix » que l'original n'a pas) : jamais certaine.</summary>
    CloseVersion = 2,
}

/// <summary>D'où vient la demande de remplacement : la liste d'où le titre muet a été lu.</summary>
public enum SubstitutionOrigin
{
    DeezerPlaylist = 1,
    SpotifyPlaylist = 2,
    HandMade = 3,

    /// <summary>Le pool du catalogue (réservé au chantier B6 : le pool du Daily n'est jamais remplacé en silence).</summary>
    Catalogue = 4,

    AppleMusicPlaylist = 5,
}

/// <summary>
/// Un remplacement actif : l'identifiant Deezer jouable à la place de l'original, et de quoi l'afficher. Jamais d'adresse d'extrait (signée, piège 14) :
/// l'extrait du remplaçant se demande frais, par son identifiant, comme tout autre. Jamais de pochette (piège 47).
/// </summary>
public sealed record SubstitutionInfo(
    long OriginalDeezerTrackId, long ReplacementDeezerTrackId, SubstitutionKind Kind, string ReplacementArtist, string ReplacementTitle, long? ReplacementAlbumId, int? ReplacementDurationSeconds);

/// <summary>Un remplacement refusé par l'admin : l'identifiant du remplaçant refusé, et l'original (identifiant, artiste, titre) qu'un défi déjà tiré retrouve. Jamais de pochette ni d'adresse d'extrait (piège 47).</summary>
public sealed record RejectedSubstitution(long OriginalDeezerTrackId, long ReplacementDeezerTrackId, string OriginalArtist, string OriginalTitle);

public static class SubstitutionInfoExtensions
{
    /// <summary>
    /// Le remplaçant tel que le tirage le lit : titre affiché nettoyé, **pas de pochette** (le remplacement n'en garde aucune, piège 47), avec son marqueur. Le seul endroit
    /// qui construit un morceau de remplacement : Catalogue (listes lues) et Playlists (pools stockés) s'en servent.
    /// </summary>
    public static PlaylistTrack ToPlaylistTrack(this SubstitutionInfo info) =>
        new(info.ReplacementDeezerTrackId, info.ReplacementArtist, info.ReplacementTitle, TrackTitles.CleanDisplayTitle(info.ReplacementTitle), null,
            new TrackSubstitution(info.OriginalDeezerTrackId, info.Kind));
}

/// <summary>Où en est la recherche faite tout de suite : combien de titres restent à chercher (hors ceux déjà remplacés, refusés ou sans version connue), et si Deezer a coupé la recherche (quota, panne).</summary>
public sealed record SubstitutionProgress(int Left, bool Unavailable);

/// <summary>L'état de la recherche en arrière-plan d'une version jouable pour une liste de titres muets.</summary>
public enum SubstitutionSearchState
{
    /// <summary>Il reste des titres, et on ne sait rien d'une recherche en cours (redémarrage, ou « sans version » de plus de 24 h) : la prochaine lecture de la liste la relance.</summary>
    Idle = 0,

    /// <summary>Les titres attendent leur tour ou sont en train d'être cherchés.</summary>
    Running = 1,

    /// <summary>Plus rien à chercher.</summary>
    Done = 2,

    /// <summary>Deezer n'a pas répondu (quota, panne) : la recherche s'est arrêtée, il reste des titres.</summary>
    Unavailable = 3,

    /// <summary>Les titres sont en file, mais la file n'avance plus.</summary>
    Stalled = 4,
}

/// <summary>Où en est la recherche en arrière-plan d'une liste de titres muets.</summary>
/// <param name="Replaced">Les titres qui ont une version jouable.</param>
/// <param name="WithoutVersion">Les titres sans solution : refusés, cherchés sans succès depuis moins de 24 h, ou déjà la version jouable d'un autre (jamais cherchés).</param>
/// <param name="Left">Les titres qui restent à chercher.</param>
/// <param name="Since">En cours : la mise en file ; arrêtée : le moment de l'arrêt ; finie : le dernier titre traité ; <c>null</c> si inconnu.</param>
public sealed record SubstitutionSearch(int Replaced, int WithoutVersion, int Left, SubstitutionSearchState State, DateTimeOffset? Since);

/// <summary>Ce que la file cherche en ce moment : des titres muets, et les playlists Deezer d'où ils viennent (identifiants Deezer, aucun joueur).</summary>
public sealed record SubstitutionsInProgress(IReadOnlySet<long> Titles, IReadOnlySet<long> DeezerPlaylists)
{
    public static readonly SubstitutionsInProgress None = new(new HashSet<long>(), new HashSet<long>());
}

/// <summary>
/// Un mode qui garde le nombre de muets d'une playlist Deezer : prévenu quand la recherche en arrière-plan de ses versions jouables s'arrête (finie, ou Deezer qui ne répond plus),
/// pour recompter sans attendre la vérification suivante.
/// </summary>
public interface IPlaylistSearchListener
{
    /// <param name="searched">Ce que la recherche a donné titre par titre, tous lots confondus (un titre non traité, Deezer en panne, n'y est pas).</param>
    Task SearchEndedAsync(long deezerPlaylistId, IReadOnlyList<SearchedTitle> searched, CancellationToken ct);
}

/// <summary>Un titre muet cherché : remplacé par une version jouable, ou sans version trouvée.</summary>
public sealed record SearchedTitle(long OriginalDeezerTrackId, string Artist, string Title, bool Replaced, string? ReplacementArtist = null, string? ReplacementTitle = null);

/// <summary>Un titre muet dont on cherche une version jouable. <paramref name="Isrc"/> : facultatif (Spotify n'en donne pas).</summary>
public sealed record SubstitutionRequest(long OriginalDeezerTrackId, string Artist, string Title, int? DurationSeconds = null, string? Isrc = null);

/// <summary>
/// Les remplacements d'extraits : la correspondance « identifiant d'origine, identifiant jouable » (<c>catalogue.deezer_substitutions</c>), neutre à
/// toute origine. Toujours actif : aucun interrupteur (le mode playlist est réservé au droit testeur).
/// </summary>
public interface ITrackSubstitutions
{
    /// <summary>
    /// Les remplacements actifs des identifiants demandés, par identifiant d'origine ; un identifiant sans remplacement est absent. Lecture : aucun appel
    /// à Deezer, aucun remplacement créé ni changé (seule la date de dernière lecture, qui protège de la purge des lignes dormantes, est tenue à jour).
    /// </summary>
    /// <summary>
    /// La même lecture qu'<see cref="ApplyAsync"/> **sans rien écrire** : elle ne touche pas la date de dernière lecture, donc ne retarde pas la purge des remplacements dormants.
    /// Pour un écran de consultation (l'admin), qui ne joue rien.
    /// </summary>
    Task<IReadOnlyDictionary<long, SubstitutionInfo>> PeekAsync(IReadOnlyCollection<long> originalDeezerTrackIds, CancellationToken ct);

    Task<IReadOnlyDictionary<long, SubstitutionInfo>> ApplyAsync(IReadOnlyCollection<long> originalDeezerTrackIds, CancellationToken ct);

    /// <summary>
    /// Les couples que l'admin a refusés pour ces originaux (le couple reste gardé, jamais reproposé), avec l'original tel que Catalogue le garde : un mode qui avait posé le remplaçant
    /// dans un défi déjà tiré s'en sert pour remettre l'original (<see cref="RejectedSubstitution"/>). Lecture seule : rien n'est écrit, aucun appel à Deezer.
    /// </summary>
    Task<IReadOnlyList<RejectedSubstitution>> PeekRejectedAsync(IReadOnlyCollection<long> originalDeezerTrackIds, CancellationToken ct);

    /// <summary>
    /// Met en file la recherche d'une version jouable pour ces titres, en arrière-plan (tous les titres, un message par lot de <c>MaxPerBackgroundRun</c>, un message à la
    /// fois). Un titre qui a déjà une ligne (remplacé, ou refusé) ou cherché sans succès depuis moins de 24 h n'est pas cherché de nouveau. Rend les titres qui restent
    /// vraiment à chercher. <paramref name="deezerPlaylistId"/> : la playlist Deezer d'où ils viennent, s'il y en a une (<see cref="InProgress"/> et
    /// <see cref="IPlaylistSearchListener"/>).
    /// </summary>
    Task<IReadOnlyList<SubstitutionRequest>> QueueAsync(IReadOnlyCollection<SubstitutionRequest> requests, SubstitutionOrigin origin, CancellationToken ct, long? deezerPlaylistId = null);

    /// <summary>Oublie les recherches sans succès de ces titres (« Actualiser » de l'admin) : ils seront cherchés de nouveau à la prochaine mise en file.</summary>
    void ForgetFailures(IEnumerable<long> originalDeezerTrackIds);

    /// <summary>
    /// Parmi ces titres, ceux cherchés sans succès depuis moins de 24 h : <c>true</c> si Deezer a des versions que les garde-fous refusent, <c>false</c> s'il n'a rien. En mémoire : un
    /// redémarrage l'oublie. Lecture seule.
    /// </summary>
    IReadOnlyDictionary<long, bool> PeekFailures(IEnumerable<long> originalDeezerTrackIds);

    /// <summary>
    /// Où en est la recherche de ces titres muets : combien sont remplacés, sans solution ou encore à chercher, et si elle avance. Lecture seule : aucun appel à Deezer, rien
    /// d'écrit, rien de mis en file. L'état vit en mémoire : un redémarrage l'oublie (<see cref="SubstitutionSearchState.Idle"/> jusqu'à la reprise de la file).
    /// </summary>
    Task<SubstitutionSearch> PeekSearchAsync(IReadOnlyCollection<long> originalDeezerTrackIds, CancellationToken ct);

    /// <summary>Ce que la file cherche en ce moment, lu en mémoire : pour marquer beaucoup de playlists à la fois.</summary>
    SubstitutionsInProgress InProgress();

    /// <summary>
    /// Cherche **maintenant** une version jouable pour ces titres, au plus <c>MaxInlinePerRead</c> à la fois (une playlist qui n'a pas assez de titres jouables pour un défi : l'écran attend et rappelle
    /// jusqu'à ce que plus rien ne reste). Un titre déjà remplacé, refusé ou sans version connue n'est pas cherché. Un Deezer qui ne répond pas ne change rien (piège 16) :
    /// la progression le dit, sans erreur.
    /// </summary>
    Task<SubstitutionProgress> ResolveNowAsync(IReadOnlyCollection<SubstitutionRequest> requests, SubstitutionOrigin origin, CancellationToken ct);

    /// <summary>
    /// Refuse le remplacement actif de ce titre : le couple reste gardé, refusé, et n'est jamais reproposé. Rend faux s'il n'y en avait pas.
    /// </summary>
    Task<bool> RejectAsync(long originalDeezerTrackId, CancellationToken ct);
}
