namespace InSeconds.Api.Modules.Catalogue.Contracts;

/// <summary>
/// Lire une playlist Deezer publique collée par un joueur, pour les modes qui font jouer ses morceaux. Seul Catalogue parle à Deezer : le mode reçoit des
/// identifiants, des noms et des adresses, jamais du son ni une image (piège 47). Ce qui est rendu (jamais stocké par Catalogue) : l'identifiant Deezer, l'artiste, le titre et l'adresse
/// de la pochette (reconstruite depuis son empreinte).
/// </summary>
public interface IPlaylistSource
{
    /// <summary>
    /// Lit la playlist désignée par <paramref name="input"/> (son identifiant, un lien <c>deezer.com/…/playlist/…</c> ou un lien court de partage) et rend
    /// ses morceaux jouables, c'est-à-dire ceux pour lesquels Deezer annonce un extrait. Le texte collé n'est jamais écrit dans un journal (piège 36).
    /// </summary>
    /// <param name="maxTracks">Le nombre maximal de morceaux lus chez Deezer, dans l'ordre de la playlist (strictement positif ; au-delà de 500, 500).</param>
    Task<PlaylistReading> ReadAsync(string input, int maxTracks, CancellationToken ct);

    /// <summary>
    /// Comme <see cref="ReadAsync"/>, mais pour un travail **en file**, où personne n'attend de réponse : une playlist à convertir patiente plus longtemps que la conversion en cours
    /// finisse. Jamais dans une requête (elle dépasserait le délai du proxy), ni dans une transaction ouverte. Par défaut, identique à <see cref="ReadAsync"/>.
    /// </summary>
    Task<PlaylistReading> ReadQueuedAsync(string input, int maxTracks, CancellationToken ct) => ReadAsync(input, maxTracks, ct);

    /// <summary>
    /// Comme <see cref="ReadAsync"/>, mais **sans attendre Deezer quand le cache sait déjà quelque chose** : la dernière lecture de la playlist est rendue, même périmée
    /// (la durée de conservation est un réglage). Sans rien en cache, lit chez Deezer comme <see cref="ReadAsync"/>. Pour le « Jouer » d'un joueur : la liste se
    /// rafraîchit à côté par <see cref="RefreshAsync"/>. Par défaut, identique à <see cref="ReadAsync"/> (une source sans cache).
    /// </summary>
    Task<PlaylistReading> ReadCachedAsync(string input, int maxTracks, CancellationToken ct) => ReadAsync(input, maxTracks, ct);

    /// <summary>
    /// Ce que le cache garde de cette playlist, **même périmé, sans jamais appeler Deezer ni Spotify et sans rien écrire** : ni date de lecture touchée, ni recherche de
    /// remplacement mise en file. Pour un écran qui regarde (la fiche de l'admin) ; un joueur passe par <see cref="ReadCachedAsync"/>. <c>null</c> : rien de gardé, ce qui ne
    /// dit rien de la playlist (piège 16). <paramref name="originReference"/> est l'origine gardée par le défi (<see cref="PlaylistOrigin"/>), <c>null</c> pour une playlist Deezer.
    /// </summary>
    /// <param name="maxTracks">La limite de la lecture qui a rempli le cache (celle que <see cref="ReadAsync"/> a reçue).</param>
    Task<PlaylistContent?> PeekAsync(long playlistId, string? originReference, int maxTracks, CancellationToken ct);

    /// <summary>
    /// Relit cette playlist chez Deezer et **remplace** ce que le cache en garde, sans le vider d'abord. <paramref name="force"/> faux : seulement si le cache n'a
    /// rien de valide. Un échec de Deezer ne change rien (piège 16). Par défaut, ne fait rien (une source sans cache).
    /// </summary>
    Task<bool> RefreshAsync(long deezerPlaylistId, int maxTracks, bool force, CancellationToken ct) => Task.FromResult(true);

    /// <summary>
    /// L'adresse fraîche de l'extrait de ces morceaux, à demander au moment de jouer : elle est signée et expire au bout de 15 min (piège 14), jamais gardée.
    /// Un morceau ni dans <see cref="PlaylistPreviews.Urls"/> ni dans <see cref="PlaylistPreviews.Unavailable"/> n'a pas d'extrait (Deezer l'a dit) : le joueur le passe.
    /// Un morceau d'<see cref="PlaylistPreviews.Unavailable"/> est un morceau sur lequel Deezer n'a pas répondu : ce n'est pas une conclusion (piège 16), l'appelant redemande. Une erreur imprévue ou une annulation de l'appelant remonte, comme pour <see cref="ITrackPreviews"/>.
    /// </summary>
    Task<PlaylistPreviews> GetPreviewUrlsAsync(IReadOnlyCollection<long> deezerTrackIds, CancellationToken ct);

    /// <summary>
    /// Cherche des morceaux chez Deezer pour retrouver à la main un morceau qu'une conversion n'a pas trouvé : seuls ceux qui ont un extrait sont rendus, avec
    /// l'adresse signée de cet extrait (piège 14, jamais gardée), sans pochette. Le texte cherché n'est jamais écrit dans un journal (piège 36).
    /// </summary>
    Task<PlaylistSearch> SearchTracksAsync(string query, int limit, CancellationToken ct);

    /// <summary>Un morceau précis, pour vérifier qu'il existe et qu'il est jouable (extrait annoncé) avant de l'ajouter à une playlist.</summary>
    Task<PlaylistTrackLookup> GetTrackAsync(long deezerTrackId, CancellationToken ct);

    /// <summary>
    /// Ce que le service d'origine dit aujourd'hui de cette playlist (son nombre de morceaux annoncé et son empreinte, ou qu'elle n'existe plus ou n'est plus publique), **sans passer par un cache** ; <paramref name="originReference"/> est l'origine gardée par le défi (<see cref="PlaylistOrigin"/>), <c>null</c> pour une playlist Deezer :
    /// un seul appel, sans lire les morceaux. Sert à garder à jour la taille et l'accessibilité d'une playlist déjà utilisée.
    /// </summary>
    Task<PlaylistCheck> CheckAsync(long playlistId, string? originReference, CancellationToken ct);

    /// <summary>
    /// Oublie ce que le cache sait de cette playlist, pour que sa prochaine lecture se fasse chez Deezer. <paramref name="maxTracks"/> est la limite de la
    /// lecture (celle que <see cref="ReadAsync"/> a reçue).
    /// </summary>
    Task ForgetAsync(long deezerPlaylistId, int maxTracks, CancellationToken ct);
}

/// <summary>Le résultat de <see cref="IPlaylistSource.CheckAsync"/> : trois cas, jamais un <c>null</c> ambigu (piège 16).</summary>
public closed record PlaylistCheck
{
    /// <summary>La playlist existe : le nombre de morceaux que Deezer annonce et son empreinte (qui change quand elle est modifiée, même à taille égale ; <c>null</c> si Deezer n'en donne pas).</summary>
    public sealed record Found(int AnnouncedTracks, string? Checksum = null) : PlaylistCheck;

    /// <summary>Réponse déterminée : la playlist n'existe plus, ou n'est plus publique.</summary>
    public sealed record NotFound : PlaylistCheck;

    /// <summary>Deezer n'a pas répondu : rien ne s'en conclut.</summary>
    public sealed record Unavailable : PlaylistCheck;

    /// <summary>Le service d'origine est fermé par son interrupteur : rien n'a été demandé, ce n'est pas une panne.</summary>
    public sealed record Closed : PlaylistCheck;
}

/// <summary>Un résultat de recherche jouable : l'identifiant Deezer, l'artiste, le titre et l'adresse (signée, périssable) de l'extrait.</summary>
public sealed record PlaylistSearchHit(long DeezerTrackId, string Artist, string Title, string PreviewUrl);

/// <summary>Le résultat d'une recherche : des morceaux jouables (une liste vide est une réponse), ou pas de réponse de Deezer (<see cref="Unavailable"/>, rien ne s'en conclut, piège 16).</summary>
public closed record PlaylistSearch
{
    public sealed record Found(IReadOnlyList<PlaylistSearchHit> Hits) : PlaylistSearch;

    public sealed record Unavailable : PlaylistSearch;
}

/// <summary>Un morceau lu chez Deezer : jouable, ou réponse déterminée qu'il ne l'est pas (inconnu, sans extrait), ou pas de réponse.</summary>
public closed record PlaylistTrackLookup
{
    public sealed record Found(PlaylistTrack Track) : PlaylistTrackLookup;

    /// <summary>Réponse déterminée : le morceau n'existe pas, ou n'a pas d'extrait.</summary>
    public sealed record NotPlayable : PlaylistTrackLookup;

    public sealed record Unavailable : PlaylistTrackLookup;
}

/// <summary>
/// D'où vient une playlist convertie : <paramref name="Reference"/> est le lien canonique que la source sait relire (<see cref="IPlaylistSource.ReadAsync"/>), opaque pour les autres
/// modules : ils le gardent pour « Tirer 5 autres » et ne le lisent pas (<see cref="PlaylistServices.Of"/> leur dit de quel service il vient). Jamais le texte que le joueur avait collé (piège 36).
/// </summary>
public sealed record PlaylistOrigin(string Reference);

/// <summary>Un morceau d'une playlist convertie qui n'a pas été retrouvé chez Deezer (ou sans extrait) : ce que son service en dit, rien de plus.</summary>
public sealed record LostTrack(string Artist, string Title);

/// <summary>Un morceau d'une playlist Deezer, jouable (Deezer annonce un extrait).</summary>
/// <param name="DeezerTrackId">L'identifiant chez Deezer.</param>
/// <param name="Artist">Nom de référence pour corriger les réponses.</param>
/// <param name="Title">Titre brut de Deezer, référence de correction.</param>
/// <param name="DisplayTitle">Titre montré au joueur (sans parenthèses ni crochets, <see cref="TrackTitles.CleanDisplayTitle"/>).</param>
/// <param name="CoverUrl">Adresse de la pochette, reconstruite avec <c>Catalogue:CoverUrlTemplate</c> ; vide si Deezer n'en donne pas.</param>
/// <param name="Substitution">Si ce morceau est la version jouable d'un autre (remplacement d'extrait), lequel et de quel type ; <c>null</c> sinon. Jamais montré avant la réponse du joueur (piège 31).</param>
public sealed record PlaylistTrack(long DeezerTrackId, string Artist, string Title, string DisplayTitle, string? CoverUrl, TrackSubstitution? Substitution = null);

/// <summary>Ce morceau remplace <paramref name="OriginalDeezerTrackId"/>, un titre sans extrait, par une version jouable du <paramref name="Kind"/> dit.</summary>
public sealed record TrackSubstitution(long OriginalDeezerTrackId, SubstitutionKind Kind);

/// <summary>Une playlist lue chez Deezer : son titre et ses morceaux jouables, sans doublon, dans l'ordre de Deezer.</summary>
/// <param name="PlaylistId">L'identifiant chez Deezer.</param>
/// <param name="Title">Le titre de la playlist, brut : un mode qui l'affiche le filtre lui-même.</param>
/// <param name="AnnouncedTrackCount">Le nombre de morceaux que Deezer annonce, jouables ou non.</param>
/// <param name="Tracks">Les morceaux jouables lus (au plus le plafond demandé).</param>
/// <param name="CoverUrl">L'adresse de l'image de la playlist (https, <c>*.dzcdn.net</c>, <c>i.scdn.co</c>, <c>*.spotifycdn.com</c> ou <c>*.mzstatic.com</c>), jamais l'image ; <c>null</c> sans image. Une mosaïque de pochettes de ses morceaux est possible.</param>
/// <param name="Origin">D'où vient une playlist convertie depuis un autre service (ses morceaux ont été retrouvés chez Deezer), sinon <c>null</c>. <see cref="PlaylistId"/> n'est alors qu'un identifiant stable dérivé de la source (négatif).</param>
/// <param name="SourceTracks">Combien de morceaux la lecture du service a rendus (ceux qu'on a cherchés chez Deezer, dont <see cref="Tracks"/> est la part retrouvée avec un extrait) ; <c>null</c> pour une playlist Deezer.</param>
/// <param name="LostTracks">Les morceaux de ce service qu'on n'a pas retrouvés chez Deezer (réponse déterminée, pas une panne) ; <c>null</c> pour une playlist Deezer.</param>
/// <param name="Checksum">L'empreinte que Deezer donne de la playlist (elle change quand la playlist est modifiée) ; <c>null</c> sans empreinte, et pour une playlist convertie.</param>
/// <param name="Silent">Les morceaux que Deezer annonce sans extrait (muets), sans doublon : jamais tirés, mais comptés (« N jouables sur M »). <c>null</c> quand la source ne les distingue pas (playlist convertie, faite à la main).</param>
/// <param name="Pending">Les titres muets d'une playlist Deezer dont on cherche encore une version jouable (leur recherche est en file), sans ceux déjà cherchés sans succès ou refusés : de quoi les chercher tout de suite quand il n'y a pas assez de titres jouables ; <c>null</c> sinon.</param>
/// <param name="Partial">Une conversion où Deezer n'a pas répondu à quelques recherches : elle se joue, mais ses comptes et ses perdus ne concluent rien (piège 16) et elle n'est pas gardée.</param>
/// <param name="SilentOriginals">Les identifiants de tous les titres que Deezer donne sans extrait, ceux qui ont une version jouable compris (<paramref name="Silent"/> ne les a plus) : de quoi suivre leur recherche (<see cref="ITrackSubstitutions.PeekSearchAsync"/>) ; <c>null</c> quand la source ne les distingue pas.</param>
public sealed record PlaylistContent(
    long PlaylistId, string Title, int AnnouncedTrackCount, IReadOnlyList<PlaylistTrack> Tracks, string? CoverUrl = null, PlaylistOrigin? Origin = null,
    int? SourceTracks = null, IReadOnlyList<LostTrack>? LostTracks = null, string? Checksum = null, IReadOnlyList<PlaylistTrack>? Silent = null, IReadOnlyList<SubstitutionRequest>? Pending = null,
    IReadOnlyList<long>? SilentOriginals = null, bool Partial = false)
{
    /// <summary>Son service a rendu autant de morceaux qu'il en rend au plus (<see cref="PlaylistServices.TrackLimit"/>) : il en reste sans doute, qu'on ne peut pas lire.</summary>
    [System.Text.Json.Serialization.JsonIgnore]
    public bool IsSourceCapped => Origin is not null && SourceTracks >= PlaylistServices.Of(Origin.Reference).TrackLimit();
}

/// <summary>
/// Le résultat de la lecture d'une playlist, jamais un <c>null</c> ambigu : « ce n'est pas une playlist » n'est pas « Deezer ne la connaît pas »
/// (<see cref="NotFound"/>), qui n'est pas « Deezer n'a pas répondu » (<see cref="Unavailable"/>, rien ne s'en conclut, piège 16).
/// </summary>
public closed record PlaylistReading
{
    public sealed record Found(PlaylistContent Playlist) : PlaylistReading;

    /// <summary>Le texte collé n'est ni un identifiant de playlist ni un lien de playlist Deezer.</summary>
    public sealed record NotAPlaylist : PlaylistReading;

    /// <summary>Réponse déterminée de Deezer : la playlist n'existe pas, ou n'est pas lisible publiquement.</summary>
    public sealed record NotFound : PlaylistReading;

    /// <summary>Pas de réponse exploitable (panne, délai, quota, lien court irrésolu) : l'état réel est inconnu.</summary>
    public sealed record Unavailable : PlaylistReading;

    /// <summary>
    /// Le service à convertir n'a pas répondu (ou sa page n'a plus la forme attendue), ou une autre conversion tient la place : l'état réel de la playlist est inconnu, on peut
    /// réessayer.
    /// </summary>
    public sealed record SourceUnavailable(PlaylistService Service) : PlaylistReading;

    /// <summary>Ce service est fermé par son interrupteur : sa page n'a pas été lue.</summary>
    public sealed record SourceClosed(PlaylistService Service) : PlaylistReading;

    /// <summary>Le lien d'une playlist que son propriétaire seul peut ouvrir : il doit d'abord la partager.</summary>
    public sealed record PrivateLink(PlaylistService Service) : PlaylistReading;

    /// <summary>
    /// Rien de gardé pour cette playlist, trop longue à convertir dans une requête : elle doit passer par la file (<see cref="IPlaylistSource.ReadQueuedAsync"/>).
    /// </summary>
    public sealed record PreparationNeeded : PlaylistReading;
}

/// <summary>Les adresses d'extrait trouvées (par identifiant Deezer) et les morceaux sur lesquels Deezer n'a pas répondu.</summary>
public sealed record PlaylistPreviews(IReadOnlyDictionary<long, string> Urls, IReadOnlySet<long> Unavailable);
