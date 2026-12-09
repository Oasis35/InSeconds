using Microsoft.Extensions.Logging;

namespace InSeconds.YouTube;

/// <summary>Journal du client YouTube. Jamais la clé d'API, l'adresse d'une requête ni le texte d'une recherche (piège 36).</summary>
internal static partial class YouTubeLog
{
    [LoggerMessage(EventId = 1240, Level = LogLevel.Warning,
        Message = "YouTube a refusé la requête {Operation} : statut {StatusCode}.")]
    public static partial void Refused(ILogger logger, string operation, int statusCode);

    [LoggerMessage(EventId = 1241, Level = LogLevel.Warning,
        Message = "Le quota de l'API YouTube est atteint ({Operation}).")]
    public static partial void QuotaExceeded(ILogger logger, string operation);

    [LoggerMessage(EventId = 1242, Level = LogLevel.Warning,
        Message = "Échec de la requête YouTube {Operation}.")]
    public static partial void RequestFailed(ILogger logger, string operation);
}
