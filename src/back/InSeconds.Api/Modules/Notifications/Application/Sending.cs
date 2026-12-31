using InSeconds.Api.Infrastructure.Time;
using InSeconds.Api.Modules.Notifications.Domain;
using InSeconds.Api.Modules.Players.Contracts;

namespace InSeconds.Api.Modules.Notifications.Application;

/// <summary>Qui prévenir à ce passage (sa clé), et avec quoi. Ceux qui l'ont déjà reçue aujourd'hui n'y sont plus.</summary>
public sealed record ListDueNotifications(string Pass);

/// <summary>Une notification à envoyer à un appareil.</summary>
public sealed record SendNotification(int SubscriptionId, string TypeKey, string KindKey, DateOnly Day, string Title, string Body, string Path)
{
    /// <summary>Wolverine écrit la commande dans ses journaux quand elle échoue : le texte peut porter un pseudo, il n'y va jamais.</summary>
    public override string ToString() => $"{nameof(SendNotification)} {SubscriptionId} {KindKey}";
}

/// <summary>Réponse de <see cref="ListDueNotifications"/> : un objet, pas une liste, que Wolverine prendrait pour des messages en cascade.</summary>
public sealed record DueNotifications(IReadOnlyList<SendNotification> Items);

/// <summary>Ce qu'est devenu un envoi ; <c>null</c> : rien à envoyer (abonnement disparu, ou déjà envoyé aujourd'hui).</summary>
public sealed record SendOutcome(PushResult? Result);

/// <summary>Oublie les envois trop anciens pour servir encore à ne pas doubler.</summary>
public sealed record PurgeDeliveries;

public static class NotificationSendingHandler
{
    /// <summary>Les envois gardés assez longtemps pour ne pas doubler, pas plus.</summary>
    private const int DeliveryRetentionDays = 7;

    public static Task Handle(PurgeDeliveries command, INotificationStore store, IGameCalendar calendar, CancellationToken ct) =>
        store.DeleteDeliveriesBeforeAsync(calendar.Today.AddDays(-DeliveryRetentionDays), ct);

    public static async Task<DueNotifications> Handle(
        ListDueNotifications query, INotificationStore store, NotificationCatalogue catalogue,
        IPlayerDevices devices, IGameCalendar calendar, CancellationToken ct)
    {
        var today = calendar.Today;
        var subscriptions = (await Recipients.ListAsync(store, devices, ct)).Select(r => r.Subscription).ToList();

        var delivered = (await store.ListDeliveredAsync(today, ct)).ToHashSet();
        var due = new List<SendNotification>();
        foreach (var source in catalogue.Sources)
        {
            foreach (var type in source.Types.Where(type => type.Pass.Key == query.Pass))
            {
                foreach (var language in subscriptions.GroupBy(s => s.Language))
                {
                    var messages = await source.ComposeAsync(type.Key, language.Key, [.. language.Select(s => s.PlayerId).Distinct()], ct);
                    foreach (var subscription in language)
                    {
                        if (messages.TryGetValue(subscription.PlayerId, out var message) && !delivered.Contains(new(subscription.Id, type.Key)))
                            due.Add(new SendNotification(subscription.Id, type.Key, message.Kind.Key, today, message.Title, message.Body, message.Path));
                    }
                }
            }
        }

        return new DueNotifications(due);
    }

    public static async Task<SendOutcome> Handle(
        SendNotification command, INotificationStore store, VapidKeys keys, IPushSender sender, NotificationsMetrics metrics,
        TimeProvider time, CancellationToken ct)
    {
        var subscription = await store.FindAsync(command.SubscriptionId, ct);
        var timeToLive = PushPayload.TimeToLive(command.Day, time.GetUtcNow());
        if (timeToLive <= TimeSpan.Zero || subscription is null || await store.WasDeliveredAsync(subscription.Id, command.TypeKey, command.Day, ct))
            return new SendOutcome(null);

        var result = await sender.SendAsync(
            new PushTarget(subscription.Endpoint, subscription.P256dh, subscription.Auth),
            PushPayload.Of(command.Title, command.Body, command.Path, command.TypeKey), await keys.GetAsync(store, ct), timeToLive, ct);
        if (result == PushResult.Gone)
            store.Remove(subscription);
        else if (result == PushResult.Sent)
            store.Add(new NotificationDelivery(subscription.Id, command.TypeKey, command.Day, time.GetUtcNow()));
        metrics.Sent(command.TypeKey, result);
        return new SendOutcome(result);
    }
}
