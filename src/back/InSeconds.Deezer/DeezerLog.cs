using Microsoft.Extensions.Logging;

namespace InSeconds.Deezer;

/// <summary>
/// Journal du client Deezer. Jamais le texte d'une recherche (saisie en cours de l'autocomplétion
/// publique, potentiellement une donnée personnelle, piège 36) : seulement sa longueur.
/// </summary>
internal static partial class DeezerLog
{
    [LoggerMessage(EventId = 1210, Level = LogLevel.Warning,
        Message = "Deezer a renvoyé une erreur pour le morceau {DeezerTrackId} : code {DeezerCode} ({DeezerMessage}).")]
    public static partial void TrackError(ILogger logger, long deezerTrackId, int deezerCode, string? deezerMessage);

    [LoggerMessage(EventId = 1211, Level = LogLevel.Warning,
        Message = "Échec de la requête Deezer pour le morceau {DeezerTrackId}.")]
    public static partial void TrackRequestFailed(ILogger logger, Exception exception, long deezerTrackId);

    [LoggerMessage(EventId = 1212, Level = LogLevel.Warning,
        Message = "Deezer n'a renvoyé aucune preview pour le morceau {DeezerTrackId}.")]
    public static partial void NoPreview(ILogger logger, long deezerTrackId);

    [LoggerMessage(EventId = 1213, Level = LogLevel.Warning,
        Message = "Deezer a renvoyé une erreur pour une recherche ({QueryLength} caractères) : code {DeezerCode} ({DeezerMessage}).")]
    public static partial void SearchError(ILogger logger, int queryLength, int deezerCode, string? deezerMessage);

    [LoggerMessage(EventId = 1214, Level = LogLevel.Warning,
        Message = "Échec de la recherche Deezer pour une requête ({QueryLength} caractères).")]
    public static partial void SearchRequestFailed(ILogger logger, Exception exception, int queryLength);

    [LoggerMessage(EventId = 1215, Level = LogLevel.Warning,
        Message = "Deezer a renvoyé une erreur pour l'album {AlbumId} : code {DeezerCode} ({DeezerMessage}).")]
    public static partial void AlbumError(ILogger logger, long albumId, int deezerCode, string? deezerMessage);

    [LoggerMessage(EventId = 1216, Level = LogLevel.Warning,
        Message = "Échec de la requête Deezer pour l'album {AlbumId}.")]
    public static partial void AlbumRequestFailed(ILogger logger, Exception exception, long albumId);

    [LoggerMessage(EventId = 1217, Level = LogLevel.Warning,
        Message = "Réponse Deezer sans genres pour l'album {AlbumId} : considérée comme indisponible.")]
    public static partial void AlbumWithoutGenres(ILogger logger, long albumId);

    // Jamais l'adresse de l'extrait dans le journal : elle est signée (piège 14), seulement son hôte et le code HTTP.
    [LoggerMessage(EventId = 1218, Level = LogLevel.Warning,
        Message = "Téléchargement d'un fichier de Deezer refusé : hôte {Host} non autorisé.")]
    public static partial void PreviewHostRefused(ILogger logger, string host);

    [LoggerMessage(EventId = 1219, Level = LogLevel.Warning,
        Message = "Téléchargement d'un fichier de Deezer impossible : HTTP {HttpStatus} depuis {Host}.")]
    public static partial void PreviewDownloadStatus(ILogger logger, int httpStatus, string host);

    [LoggerMessage(EventId = 1220, Level = LogLevel.Warning,
        Message = "Téléchargement d'un fichier de Deezer impossible : fichier de plus de {MaxBytes} octets.")]
    public static partial void PreviewTooLarge(ILogger logger, int maxBytes);

    [LoggerMessage(EventId = 1221, Level = LogLevel.Warning,
        Message = "Échec du téléchargement d'un fichier depuis {Host}.")]
    public static partial void PreviewDownloadFailed(ILogger logger, Exception exception, string host);

    [LoggerMessage(EventId = 1222, Level = LogLevel.Warning,
        Message = "Deezer a renvoyé une erreur pour la liste {ListId} : code {DeezerCode} ({DeezerMessage}).")]
    public static partial void TrackListError(ILogger logger, long listId, int deezerCode, string? deezerMessage);

    [LoggerMessage(EventId = 1223, Level = LogLevel.Warning,
        Message = "Lecture de la liste Deezer {ListId} impossible.")]
    public static partial void TrackListRequestFailed(ILogger logger, Exception? exception, long listId);

    [LoggerMessage(EventId = 1224, Level = LogLevel.Warning,
        Message = "Résolution d'un lien court Deezer impossible (panne ou délai) : {ExceptionType}.")]
    public static partial void ShortLinkRequestFailed(ILogger logger, string exceptionType);

    [LoggerMessage(EventId = 1225, Level = LogLevel.Warning,
        Message = "Deezer a renvoyé une erreur pour l'artiste {ArtistId} : code {DeezerCode} ({DeezerMessage}).")]
    public static partial void ArtistError(ILogger logger, long artistId, int deezerCode, string? deezerMessage);

    [LoggerMessage(EventId = 1226, Level = LogLevel.Warning,
        Message = "Lecture de l'artiste Deezer {ArtistId} impossible.")]
    public static partial void ArtistRequestFailed(ILogger logger, Exception exception, long artistId);

    [LoggerMessage(EventId = 1227, Level = LogLevel.Warning,
        Message = "Deezer n'a pas donné le nombre de fans de l'artiste {ArtistId} : indisponible, il sera redemandé.")]
    public static partial void ArtistWithoutFans(ILogger logger, long artistId);

    [LoggerMessage(EventId = 1228, Level = LogLevel.Warning,
        Message = "Budget d'appels à l'API Deezer épuisé ({Permits} appels par {WindowSeconds} s) : des appels sont refusés (au plus un message toutes les 10 s).")]
    public static partial void BudgetExhausted(ILogger logger, int permits, int windowSeconds);

    [LoggerMessage(EventId = 1229, Level = LogLevel.Warning,
        Message = "Une adresse d'extrait Deezer n'a pas de date d'expiration lisible : elle n'est pas gardée en mémoire. Le format des adresses a peut-être changé (un seul message par démarrage).")]
    public static partial void PreviewWithoutExpiry(ILogger logger);

    [LoggerMessage(EventId = 1252, Level = LogLevel.Warning,
        Message = "Deezer a renvoyé une erreur pour une lecture par ISRC : code {DeezerCode} ({DeezerMessage}).")]
    public static partial void IsrcError(ILogger logger, int deezerCode, string? deezerMessage);

    [LoggerMessage(EventId = 1253, Level = LogLevel.Warning,
        Message = "Échec de la lecture Deezer par ISRC.")]
    public static partial void IsrcRequestFailed(ILogger logger, Exception? exception);
}
