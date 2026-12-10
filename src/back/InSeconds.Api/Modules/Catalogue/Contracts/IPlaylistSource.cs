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
    /// L'adresse fraîche de l'extrait de ces morceaux, à demander au moment de jouer : elle est signée et expire au bout de 15 min (piège 14), jamais gardée.
    /// Un morceau ni dans <see cref="PlaylistPreviews.Urls"/> ni dans <see cref="PlaylistPreviews.Unavailable"/> n'a pas d'extrait (Deezer l'a dit) : le joueur le passe.
    /// Un morceau d'<see cref="PlaylistPreviews.Unavailable"/> est un morceau sur lequel Deezer n'a pas répondu : ce n'est pas une conclusion (piège 16), l'appelant redemande. Une erreur imprévue ou une annulation de l'appelant remonte, comme pour <see cref="ITrackPreviews"/>.
    /// </summary>
    Task<PlaylistPreviews> GetPreviewUrlsAsync(IReadOnlyCollection<long> deezerTrackIds, CancellationToken ct);
}

/// <summary>Un morceau d'une playlist Deezer, jouable (Deezer annonce un extrait).</summary>
/// <param name="DeezerTrackId">L'identifiant chez Deezer.</param>
/// <param name="Artist">Nom de référence pour corriger les réponses.</param>
/// <param name="Title">Titre brut de Deezer, référence de correction.</param>
/// <param name="DisplayTitle">Titre montré au joueur (sans parenthèses ni crochets, <see cref="TrackTitles.CleanDisplayTitle"/>).</param>
/// <param name="CoverUrl">Adresse de la pochette, reconstruite avec <c>Catalogue:CoverUrlTemplate</c> ; vide si Deezer n'en donne pas.</param>
public sealed record PlaylistTrack(long DeezerTrackId, string Artist, string Title, string DisplayTitle, string? CoverUrl);

/// <summary>Une playlist lue chez Deezer : son titre et ses morceaux jouables, sans doublon, dans l'ordre de Deezer.</summary>
/// <param name="PlaylistId">L'identifiant chez Deezer.</param>
/// <param name="Title">Le titre de la playlist, brut : un mode qui l'affiche le filtre lui-même.</param>
/// <param name="AnnouncedTrackCount">Le nombre de morceaux que Deezer annonce, jouables ou non.</param>
/// <param name="Tracks">Les morceaux jouables lus (au plus le plafond demandé).</param>
/// <param name="CoverUrl">L'adresse de l'image de la playlist (https, <c>*.dzcdn.net</c>), jamais l'image ; <c>null</c> sans image. Une mosaïque de pochettes de ses morceaux est possible.</param>
/// <param name="SpotifyId">L'identifiant de la playlist chez Spotify quand elle vient d'un lien Spotify (ses morceaux ont été retrouvés chez Deezer), sinon <c>null</c>. <see cref="PlaylistId"/> n'est alors qu'un identifiant stable dérivé de celui-ci (négatif).</param>
/// <param name="SourceTracks">Combien de morceaux la lecture de Spotify a rendus (ceux qu'on a cherchés chez Deezer, dont <see cref="Tracks"/> est la part retrouvée avec un extrait) ; <c>null</c> pour une playlist Deezer.</param>
public sealed record PlaylistContent(
    long PlaylistId, string Title, int AnnouncedTrackCount, IReadOnlyList<PlaylistTrack> Tracks, string? CoverUrl = null, string? SpotifyId = null,
    int? SourceTracks = null)
{
    /// <summary>Le nombre de morceaux que Spotify rend au plus pour une playlist : une playlist Spotify qui en rend autant en a sans doute davantage, qu'on ne peut pas lire.</summary>
    public const int SpotifyTrackLimit = 100;
}

/// <summary>
/// Le résultat de la lecture d'une playlist, jamais un <c>null</c> ambigu : « ce n'est pas une playlist » n'est pas « Deezer ne la connaît pas »
/// (<see cref="NotFound"/>), qui n'est pas « Deezer n'a pas répondu » (<see cref="Unavailable"/>, rien ne s'en conclut, piège 16).
/// </summary>
public abstract record PlaylistReading
{
    private PlaylistReading()
    {
    }

    public sealed record Found(PlaylistContent Playlist) : PlaylistReading;

    /// <summary>Le texte collé n'est ni un identifiant de playlist ni un lien de playlist Deezer.</summary>
    public sealed record NotAPlaylist : PlaylistReading;

    /// <summary>Réponse déterminée de Deezer : la playlist n'existe pas, ou n'est pas lisible publiquement.</summary>
    public sealed record NotFound : PlaylistReading;

    /// <summary>Pas de réponse exploitable (panne, délai, quota, lien court irrésolu) : l'état réel est inconnu.</summary>
    public sealed record Unavailable : PlaylistReading;

    /// <summary>Spotify n'a pas répondu (ou sa page n'a plus la forme attendue) : l'état réel de la playlist est inconnu, on peut réessayer.</summary>
    public sealed record SpotifyUnavailable : PlaylistReading;
}

/// <summary>Les adresses d'extrait trouvées (par identifiant Deezer) et les morceaux sur lesquels Deezer n'a pas répondu.</summary>
public sealed record PlaylistPreviews(IReadOnlyDictionary<long, string> Urls, IReadOnlySet<long> Unavailable);
