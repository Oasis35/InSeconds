using Microsoft.Extensions.Logging;

namespace InSeconds.Infrastructure.Email;

/// <summary>
/// Événements d'envoi d'email, aux identifiants et aux champs stables : les tableaux de bord
/// Grafana les lisent. Jamais
/// l'adresse du destinataire : le sujet et l'identifiant Brevo suffisent.
/// </summary>
internal static partial class EmailLog
{
    [LoggerMessage(EventId = 1007, Level = LogLevel.Information,
        Message = "Email « {EmailSubject} » envoyé (Brevo {EmailMessageId})")]
    public static partial void EmailSent(ILogger logger, string emailSubject, string? emailMessageId);

    [LoggerMessage(EventId = 1011, Level = LogLevel.Warning,
        Message = "Échec de l'envoi de l'email « {EmailSubject} » (HTTP {HttpStatus})")]
    public static partial void EmailFailed(ILogger logger, Exception? exception, string emailSubject, int? httpStatus);

    [LoggerMessage(EventId = 1015, Level = LogLevel.Information,
        Message = "Email « {EmailSubject} » non envoyé : destinataire non autorisé sur cet environnement")]
    public static partial void EmailNotAllowed(ILogger logger, string emailSubject);
}
