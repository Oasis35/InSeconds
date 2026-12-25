namespace InSeconds.Api.Modules.Notifications.Application;

/// <summary>Journaux du module (14xx). Jamais l'adresse d'un abonnement ni ses clés.</summary>
public static partial class NotificationsLog
{
    [LoggerMessage(EventId = 1400, Level = LogLevel.Warning, Message = "Notification refused by the push service with status {StatusCode}")]
    public static partial void Refused(ILogger logger, int statusCode);

    [LoggerMessage(EventId = 1401, Level = LogLevel.Warning, Message = "Push service unreachable ({Error})")]
    public static partial void Unreachable(ILogger logger, string error);

    [LoggerMessage(EventId = 1402, Level = LogLevel.Warning, Message = "Unreadable push subscription keys ({Error})")]
    public static partial void Unreadable(ILogger logger, string error);

    [LoggerMessage(EventId = 1403, Level = LogLevel.Error, Message = "Notification for subscription {SubscriptionId} failed")]
    public static partial void SendFailed(ILogger logger, int subscriptionId, Exception exception);
}
