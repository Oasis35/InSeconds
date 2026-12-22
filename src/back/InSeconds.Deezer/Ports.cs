namespace InSeconds.Deezer;

/// <summary>
/// Un morceau tel que Deezer le décrit. <see cref="Rank"/> est le rang Deezer (popularité), qui sert aux
/// tranches de notoriété ; <see cref="PreviewUrl"/> est vide quand Deezer n'a pas d'extrait. <see cref="ArtistId"/> est
/// l'artiste chez Deezer (de quoi lire ses fans par <see cref="IArtistLookup"/>), vide quand la réponse ne le donne pas. <see cref="DurationSeconds"/> est la durée du morceau entier (pas de l'extrait), vide quand la réponse ne la donne pas. <see cref="Isrc"/> est le code de l'enregistrement
/// (12 caractères, majuscules), vide quand la réponse ne le donne pas : deux morceaux de même ISRC sont le même enregistrement.
/// </summary>
public sealed record DeezerTrack(
    long DeezerTrackId, string Artist, string Title, string? PreviewUrl, string? CoverHash, int? ReleaseYear, int? Rank, long? AlbumId, long? ArtistId = null, int? DurationSeconds = null, string? Isrc = null);

/// <summary>Un genre musical de Deezer (identifiant et nom). Un album peut en avoir plusieurs, ou aucun.</summary>
public sealed record DeezerGenre(long Id, string Name);

/// <summary>
/// Résultat de la recherche d'un extrait. Trois cas distincts, jamais un <c>null</c> ambigu : « Deezer n'a pas
/// d'extrait » (<see cref="Missing"/>) n'est pas « Deezer n'a pas répondu » (<see cref="Unavailable"/>, quota,
/// panne), et seul le premier permet de conclure (piège 16 du CLAUDE.md racine).
/// </summary>
public abstract record PreviewLookup
{
    private PreviewLookup()
    {
    }

    /// <summary>Extrait trouvé : <paramref name="Url"/> est signée et expire (piège 14).</summary>
    public sealed record Found(string Url) : PreviewLookup;

    /// <summary>Réponse déterminée : pas d'extrait, ou morceau supprimé chez Deezer.</summary>
    public sealed record Missing : PreviewLookup;

    /// <summary>Pas de réponse exploitable (erreur HTTP, quota, service occupé) : l'état réel est inconnu.</summary>
    public sealed record Unavailable : PreviewLookup;
}

/// <summary>Résultat de la lecture d'un morceau chez Deezer, avec les mêmes trois cas que <see cref="PreviewLookup"/>.</summary>
public abstract record TrackMetadataLookup
{
    private TrackMetadataLookup()
    {
    }

    public sealed record Found(DeezerTrack Track) : TrackMetadataLookup;

    /// <summary>Réponse déterminée : ce morceau n'existe pas (ou plus) chez Deezer.</summary>
    public sealed record NotFound : TrackMetadataLookup;

    public sealed record Unavailable : TrackMetadataLookup;
}

/// <summary>L'extrait audio d'un morceau (URL signée de 30 secondes).</summary>
public interface IPreviewProvider
{
    Task<PreviewLookup> GetPreviewAsync(long deezerTrackId, CancellationToken ct = default);
}

/// <summary>Résultat du téléchargement d'un extrait : le son, ou rien d'exploitable.</summary>
public abstract record PreviewDownload
{
    private PreviewDownload()
    {
    }

    /// <summary>Le fichier de l'extrait, tel que le CDN l'a servi (un MP3 d'environ 480 Ko), en mémoire : jamais écrit sur disque.</summary>
    public sealed record Downloaded(byte[] Content) : PreviewDownload;

    /// <summary>Pas de son exploitable : adresse refusée ou expirée (403), CDN en panne, fichier trop gros, hôte non autorisé.</summary>
    public sealed record Unavailable : PreviewDownload;
}

/// <summary>
/// Le fichier audio d'un extrait, pour en tirer la forme (<c>InSeconds.Waveform</c>). L'adresse vient de <see cref="IPreviewProvider"/> ou
/// d'une lecture de morceau (<see cref="DeezerTrack.PreviewUrl"/>) et expire au bout de 15 min (piège 14). Le contenu n'est ni gardé ni
/// écrit : l'appelant en tire des nombres et l'oublie (piège 47).
/// </summary>
public interface IPreviewAudioSource
{
    Task<PreviewDownload> DownloadAsync(string previewUrl, CancellationToken ct = default);
}

/// <summary>
/// Résultat d'une recherche, avec la même distinction que <see cref="PreviewLookup"/> : « Deezer n'a rien trouvé »
/// (<see cref="Found"/> avec une liste vide) n'est pas « Deezer n'a pas répondu » (<see cref="Unavailable"/>).
/// </summary>
public abstract record SearchLookup
{
    private SearchLookup()
    {
    }

    /// <summary>Les morceaux trouvés, dans l'ordre de pertinence de Deezer (liste vide si rien ne correspond).</summary>
    public sealed record Found(IReadOnlyList<DeezerTrack> Tracks) : SearchLookup;

    /// <summary>Pas de réponse exploitable (erreur HTTP, quota, service occupé) : on ne sait pas ce que Deezer aurait trouvé.</summary>
    public sealed record Unavailable : SearchLookup;
}

/// <summary>Recherche de morceaux par texte.</summary>
public interface ITrackSearch
{
    Task<SearchLookup> SearchAsync(string query, int limit, CancellationToken ct = default);
}

/// <summary>Les informations d'un morceau (artiste, titre, pochette, année, rang, extrait, album) : l'état réel chez Deezer.</summary>
public interface ITrackMetadataSource
{
    Task<TrackMetadataLookup> GetTrackAsync(long deezerTrackId, CancellationToken ct = default);
}

/// <summary>Résultat de la lecture d'un album chez Deezer, avec les mêmes trois cas que <see cref="PreviewLookup"/>.</summary>
public abstract record AlbumLookup
{
    private AlbumLookup()
    {
    }

    /// <summary>Les genres de l'album, dans l'ordre de Deezer (liste vide si l'album n'en a aucun).</summary>
    public sealed record Found(IReadOnlyList<DeezerGenre> Genres) : AlbumLookup;

    /// <summary>Réponse déterminée : cet album n'existe pas (ou plus) chez Deezer.</summary>
    public sealed record NotFound : AlbumLookup;

    public sealed record Unavailable : AlbumLookup;
}

/// <summary>Les genres d'un album : le morceau n'en a pas chez Deezer, c'est l'album qui les porte.</summary>
public interface IAlbumSource
{
    Task<AlbumLookup> GetAlbumAsync(long albumId, CancellationToken ct = default);
}

/// <summary>
/// Résultat de la lecture d'une liste de morceaux (playlist ou palmarès), avec les trois cas de <see cref="PreviewLookup"/> : une liste
/// vide (<see cref="Found"/>) n'est pas une liste absente (<see cref="NotFound"/>, code 800) ni une réponse manquante (<see cref="Unavailable"/>).
/// </summary>
public abstract record TrackListLookup
{
    private TrackListLookup()
    {
    }

    /// <summary>Les morceaux de la liste, dans l'ordre de Deezer. L'année n'est pas connue (Deezer ne la donne pas dans une liste) ; le rang et l'extrait le sont.</summary>
    public sealed record Found(IReadOnlyList<DeezerTrack> Tracks) : TrackListLookup;

    /// <summary>Réponse déterminée : cette liste n'existe pas (ou plus) chez Deezer.</summary>
    public sealed record NotFound : TrackListLookup;

    public sealed record Unavailable : TrackListLookup;
}

/// <summary>
/// Ce que Deezer dit d'une playlist : son titre, le nombre de morceaux qu'elle annonce et l'adresse de son image (https, hôte <c>*.dzcdn.net</c>, jamais
/// l'image elle-même : piège 47). Sans image, ou à une adresse qui n'est pas celle d'un serveur d'images de Deezer : <c>null</c>. <c>Checksum</c> : l'empreinte que Deezer donne
/// de la playlist, qui change quand elle est modifiée (un titre remplacé par un autre, à taille égale, la fait changer aussi) ; <c>null</c> si Deezer n'en donne pas.
/// </summary>
public sealed record DeezerPlaylistInfo(long PlaylistId, string Title, int TrackCount, string? PictureUrl = null, string? Checksum = null);

/// <summary>Résultat de la lecture d'une playlist (sans ses morceaux), avec les trois cas de <see cref="TrackListLookup"/>.</summary>
public abstract record PlaylistInfoLookup
{
    private PlaylistInfoLookup()
    {
    }

    public sealed record Found(DeezerPlaylistInfo Playlist) : PlaylistInfoLookup;

    /// <summary>Réponse déterminée : cette playlist n'existe pas (ou plus) chez Deezer.</summary>
    public sealed record NotFound : PlaylistInfoLookup;

    public sealed record Unavailable : PlaylistInfoLookup;
}

/// <summary>Les morceaux d'une playlist éditoriale ou du palmarès du moment : la source des suggestions du sas « À valider ».</summary>
public interface ITrackListSource
{
    /// <summary>Le titre et la taille d'une playlist, pour vérifier un lien collé dans l'admin avant de la suivre.</summary>
    Task<PlaylistInfoLookup> GetPlaylistInfoAsync(long playlistId, CancellationToken ct = default);

    Task<TrackListLookup> GetPlaylistTracksAsync(long playlistId, int limit, CancellationToken ct = default);

    Task<TrackListLookup> GetChartTracksAsync(int limit, CancellationToken ct = default);
}

/// <summary>
/// Résultat de la lecture d'un artiste chez Deezer, avec les mêmes trois cas que <see cref="PreviewLookup"/> : un artiste dont Deezer ne donne pas le
/// nombre de fans (réponse sans le champ, panne, quota) n'est jamais « sans fans », il est <see cref="Unavailable"/> (piège 16).
/// </summary>
public abstract record ArtistLookup
{
    private ArtistLookup()
    {
    }

    /// <summary>Les fans de l'artiste (le champ <c>nb_fan</c> de Deezer, zéro compris : zéro fan est une réponse).</summary>
    public sealed record Found(long ArtistId, int Fans) : ArtistLookup;

    /// <summary>Réponse déterminée : cet artiste n'existe pas (ou plus) chez Deezer.</summary>
    public sealed record NotFound : ArtistLookup;

    public sealed record Unavailable : ArtistLookup;
}

/// <summary>Un artiste chez Deezer : ses fans, pour juger la notoriété d'un candidat du sas « À valider ».</summary>
public interface IArtistLookup
{
    Task<ArtistLookup> GetArtistAsync(long artistId, CancellationToken ct = default);
}

/// <summary>Résultat de la résolution d'un lien court Deezer (<c>link.deezer.com/s/…</c>) vers une playlist, avec les trois cas de <see cref="PlaylistInfoLookup"/>.</summary>
public abstract record ShortLinkLookup
{
    private ShortLinkLookup()
    {
    }

    /// <summary>Le lien mène à une playlist : son identifiant.</summary>
    public sealed record Found(long PlaylistId) : ShortLinkLookup;

    /// <summary>Réponse déterminée : ce lien ne mène pas à une playlist (autre type de page, hôte étranger, lien inconnu).</summary>
    public sealed record NotAPlaylist : ShortLinkLookup;

    /// <summary>Aucune réponse exploitable (panne, délai, trop de redirections, refus de Deezer) : on ne conclut rien.</summary>
    public sealed record Unavailable : ShortLinkLookup;
}

/// <summary>Retrouve la playlist derrière un lien court de partage Deezer, pour l'écran « Sources » de l'admin.</summary>
public interface IShortLinkResolver
{
    Task<ShortLinkLookup> ResolvePlaylistAsync(string shortLink, CancellationToken ct = default);
}

/// <summary>Un morceau par son ISRC (<c>/track/isrc:…</c>), avec les mêmes trois cas que <see cref="TrackMetadataLookup"/> : 800 est <see cref="TrackMetadataLookup.NotFound"/>, tout autre échec <see cref="TrackMetadataLookup.Unavailable"/>.</summary>
public interface ITrackIsrcLookup
{
    /// <summary>Le morceau que Deezer associe à cet ISRC, avec son propre identifiant (pas un identifiant demandé). Un code qui n'a pas la forme d'un ISRC n'appelle pas Deezer : <see cref="TrackMetadataLookup.NotFound"/>.</summary>
    Task<TrackMetadataLookup> GetTrackByIsrcAsync(string isrc, CancellationToken ct = default);
}

/// <summary>Le lien entre un morceau sans extrait et sa version jouable : le même enregistrement (même ISRC), ou une version proche choisie par les garde-fous.</summary>
public enum SubstitutionKind
{
    /// <summary>Même ISRC : le même enregistrement, sous un autre identifiant Deezer.</summary>
    SameIsrc = 1,

    /// <summary>Même artiste, même titre, durée proche, sans « live », « remix »… que l'original n'a pas : une version que le joueur reconnaît, jamais certaine.</summary>
    CloseVersion = 2,
}

/// <summary>
/// Le morceau dont on cherche une version jouable. <see cref="Isrc"/> est facultatif (une playlist Spotify n'en donne pas : jamais « même ISRC » dans ce cas) ;
/// <see cref="DurationSeconds"/> est la durée du morceau entier, vide quand elle est inconnue (la version proche n'est alors pas jugée sur la durée).
/// </summary>
public sealed record PlayableVersionQuery(
    long? OriginalDeezerTrackId, string Artist, string Title, int? DurationSeconds = null, string? Isrc = null, int DurationToleranceSeconds = PlayableVersionFinder.DefaultDurationToleranceSeconds);

/// <summary>L'étape de la recherche d'une version jouable qui a trouvé : l'ISRC, la recherche par champs ou le texte libre.</summary>
public enum SearchStep
{
    Isrc = 1,
    Fields = 2,
    FreeText = 3,
}

/// <summary>Résultat de la recherche d'une version jouable : « il n'y en a pas » (<see cref="NoneFound"/>) n'est pas « Deezer n'a pas répondu » (<see cref="Unavailable"/>, piège 16).</summary>
public abstract record PlayableVersionLookup
{
    private PlayableVersionLookup()
    {
    }

    /// <summary>Une version jouable (extrait présent) : <paramref name="Track"/> porte son identifiant, son extrait, son album et son ISRC.</summary>
    /// <param name="Step">Quelle étape l'a trouvée (vide : non relevée).</param>
    public sealed record Found(DeezerTrack Track, SubstitutionKind Kind, SearchStep? Step = null) : PlayableVersionLookup;

    /// <summary>Réponse déterminée : Deezer a répondu et aucune version ne passe les garde-fous.</summary>
    /// <param name="Refused">Deezer a au moins une version jouable de ce morceau, mais les garde-fous la refusent (live, remix, autre durée, artiste trop différent).</param>
    public sealed record NoneFound(bool Refused = false) : PlayableVersionLookup;

    /// <summary>Pas de réponse exploitable (quota, panne) : on ne conclut rien, jamais « sans version ».</summary>
    public sealed record Unavailable : PlayableVersionLookup;
}

/// <summary>Cherche, pour un titre Deezer sans extrait, une version jouable du même enregistrement : l'ISRC d'abord, puis artiste et titre.</summary>
public interface IPlayableVersionFinder
{
    Task<PlayableVersionLookup> FindAsync(PlayableVersionQuery original, CancellationToken ct = default);
}
