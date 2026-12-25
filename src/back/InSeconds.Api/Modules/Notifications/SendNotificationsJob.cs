using Hangfire;
using InSeconds.Api.Infrastructure.Jobs;
using InSeconds.Api.Infrastructure.Time;
using InSeconds.Api.Modules.Notifications.Application;
using InSeconds.Api.Modules.Notifications.Domain;
using Wolverine;

namespace InSeconds.Api.Modules.Notifications;

/// <summary>Compte rendu d'un passage : parties, abonnements disparus, échecs.</summary>
public sealed record NotificationsRun(int Sent, int Removed, int Failed);

/// <summary>
/// Tâche <c>notifications-send</c>, à l'heure de Paris : le créneau se déduit de l'heure du passage. Un envoi = une commande, donc une
/// transaction ; un échec n'empêche pas les suivants, et la tâche échoue si aucun envoi n'est passé. La relancer ne renvoie rien deux fois.
/// </summary>
public sealed partial class SendNotificationsJob(IMessageBus bus, IGameCalendar calendar, ILogger<SendNotificationsJob> logger) : IScheduledJob
{
    public const string Id = "notifications-send";
    public const string DefaultCron = "0 9,20 * * *";
    public const string FailedCode = "notifications.send_failed";

    [DisableConcurrentExecution(timeoutInSeconds: 600)]
    [AutomaticRetry(Attempts = 3)]
    public async Task<object?> RunAsync(CancellationToken cancellationToken)
    {
        if (NotificationSchedule.SlotAt(calendar.Now) is not { } slot)
            return new NotificationsRun(0, 0, 0);

        var due = await bus.InvokeAsync<DueNotifications>(new ListDueNotifications(slot), cancellationToken);
        int sent = 0, removed = 0, failed = 0;
        foreach (var notification in due.Items)
        {
            try
            {
                var outcome = await bus.InvokeAsync<SendOutcome>(notification, cancellationToken);
                sent += outcome.Result == PushResult.Sent ? 1 : 0;
                removed += outcome.Result == PushResult.Gone ? 1 : 0;
                failed += outcome.Result == PushResult.Failed ? 1 : 0;
            }
            catch (Exception exception) when (!cancellationToken.IsCancellationRequested)
            {
                LogSendFailed(logger, notification.SubscriptionId, exception);
                failed++;
            }
        }

        return failed > 0 && sent == 0 ? throw new JobFailedException(FailedCode) : new NotificationsRun(sent, removed, failed);
    }

    [LoggerMessage(EventId = 1403, Level = LogLevel.Error, Message = "Notification for subscription {SubscriptionId} failed")]
    private static partial void LogSendFailed(ILogger logger, int subscriptionId, Exception exception);
}
