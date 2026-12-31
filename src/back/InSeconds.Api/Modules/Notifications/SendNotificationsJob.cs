using Hangfire;
using InSeconds.Api.Infrastructure.Jobs;
using InSeconds.Api.Infrastructure.Time;
using InSeconds.Api.Modules.Notifications.Application;
using InSeconds.Api.Modules.Notifications.Contracts;
using InSeconds.Api.Modules.Notifications.Domain;
using Wolverine;

namespace InSeconds.Api.Modules.Notifications;

/// <summary>Compte rendu d'un passage, gardé par Hangfire et lu par <c>GET /api/admin/notifications/runs</c>. Aucun joueur.</summary>
/// <param name="Sent">Appareils prévenus.</param>
/// <param name="Removed">Abonnements disparus, supprimés.</param>
/// <param name="Pass">La clé du passage ; absente s'il n'y avait rien à envoyer à cette heure.</param>
/// <param name="Kinds">Les envois par <see cref="NotificationKind.Key"/>.</param>
public sealed record NotificationsRun(int Sent, int Removed, int Failed, string? Pass = null, Dictionary<string, int>? Kinds = null);

/// <summary>
/// Tâche <c>notifications-send</c>, à l'heure de Paris : le passage se déduit de l'heure (<see cref="NotificationPlan.PassAt"/>), ou se
/// choisit à la main (<see cref="RelaunchAsync"/>). Un envoi = une commande, donc une transaction ; un échec n'empêche pas les suivants, et
/// la tâche échoue si aucun envoi n'est passé. La relancer ne renvoie rien deux fois.
/// </summary>
public sealed class SendNotificationsJob(
    IMessageBus bus, IGameCalendar calendar, NotificationPlan plan, ILogger<SendNotificationsJob> logger) : IScheduledJob
{
    public const string Id = "notifications-send";
    public const string FailedCode = "notifications.send_failed";

    /// <summary>Le même verrou pour un passage planifié et une relance : ensemble, ils préviendraient deux fois le même appareil.</summary>
    private const string Lock = Id;

    [DisableConcurrentExecution(Lock, 600)]
    [AutomaticRetry(Attempts = 3)]
    public async Task<object?> RunAsync(CancellationToken cancellationToken) =>
        await SendAsync(plan.PassAt(calendar.Now), cancellationToken);

    /// <summary>Un passage lancé depuis l'admin, à n'importe quelle heure du jour.</summary>
    [DisableConcurrentExecution(Lock, 600)]
    [AutomaticRetry(Attempts = 3)]
    public async Task<object?> RelaunchAsync(string pass, CancellationToken cancellationToken) =>
        await SendAsync(NotificationPlan.IsQuiet(calendar.Now) ? null : plan.Find(pass), cancellationToken);

    private async Task<NotificationsRun> SendAsync(NotificationPass? pass, CancellationToken cancellationToken)
    {
        if (pass is null)
            return new NotificationsRun(0, 0, 0);

        await bus.InvokeAsync(new PurgeDeliveries(), cancellationToken);
        var due = await bus.InvokeAsync<DueNotifications>(new ListDueNotifications(pass.Key), cancellationToken);
        int removed = 0, failed = 0;
        var kinds = new Dictionary<string, int>();
        foreach (var notification in due.Items)
        {
            try
            {
                var outcome = await bus.InvokeAsync<SendOutcome>(notification, cancellationToken);
                if (outcome.Result == PushResult.Sent)
                    kinds[notification.KindKey] = kinds.GetValueOrDefault(notification.KindKey) + 1;
                removed += outcome.Result == PushResult.Gone ? 1 : 0;
                failed += outcome.Result == PushResult.Failed ? 1 : 0;
            }
            catch (Exception exception) when (!cancellationToken.IsCancellationRequested)
            {
                NotificationsLog.SendFailed(logger, notification.SubscriptionId, exception);
                failed++;
            }
        }

        var sent = kinds.Values.Sum();
        return failed > 0 && sent == 0 ? throw new JobFailedException(FailedCode) : new NotificationsRun(sent, removed, failed, pass.Key, kinds);
    }
}
