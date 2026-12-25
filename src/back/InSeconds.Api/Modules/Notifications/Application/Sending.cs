using System.Text.Json;
using InSeconds.Api.Infrastructure.Time;
using InSeconds.Api.Modules.Notifications.Contracts;
using InSeconds.Api.Modules.Notifications.Domain;
using InSeconds.Api.Modules.Players.Contracts;

namespace InSeconds.Api.Modules.Notifications.Application;

/// <summary>Qui prévenir à ce créneau, et avec quoi.</summary>
public sealed record ListDueNotifications(NotificationSlot Slot);

/// <summary>Une notification à envoyer à un appareil.</summary>
public sealed record SendNotification(int SubscriptionId, string TypeKey, DateOnly Day, string Title, string Body, string Path);

/// <summary>Réponse de <see cref="ListDueNotifications"/> : un objet, pas une liste, que Wolverine prendrait pour des messages en cascade.</summary>
public sealed record DueNotifications(IReadOnlyList<SendNotification> Items);

/// <summary>Ce qu'est devenu un envoi ; <c>null</c> : rien à envoyer (abonnement disparu, ou déjà envoyé aujourd'hui).</summary>
public sealed record SendOutcome(PushResult? Result);

public static class NotificationSendingHandler
{
    /// <summary>Les envois gardés assez longtemps pour ne pas doubler, pas plus.</summary>
    private const int DeliveryRetentionDays = 7;

    public static async Task<DueNotifications> Handle(
        ListDueNotifications query, INotificationStore store, NotificationCatalogue catalogue, IPlayerPermissions permissions,
        IPlayerDevices devices, IGameCalendar calendar, CancellationToken ct)
    {
        var today = calendar.Today;
        await store.DeleteDeliveriesBeforeAsync(today.AddDays(-DeliveryRetentionDays), ct);

        // Pendant le test : seuls les testeurs, sur un appareil encore connecté.
        var testers = (await permissions.ListPlayersWithAsync(PlayerPermissionKeys.Tester, ct)).ToHashSet();
        var subscriptions = (await store.ListAsync(ct)).Where(s => testers.Contains(s.PlayerId)).ToList();
        var active = (await devices.ListActiveAsync([.. subscriptions.Select(s => s.DeviceSessionId)], ct))
            .Select(d => d.DeviceSessionId)
            .ToHashSet();
        subscriptions = subscriptions.Where(s => active.Contains(s.DeviceSessionId)).ToList();

        var due = new List<SendNotification>();
        foreach (var source in catalogue.Sources)
        {
            foreach (var type in source.Types.Where(type => type.Slot == query.Slot))
            {
                foreach (var language in subscriptions.Where(s => !s.DisabledTypes.Contains(type.Key)).GroupBy(s => s.Language))
                {
                    var messages = await source.ComposeAsync(type.Key, language.Key, [.. language.Select(s => s.PlayerId).Distinct()], ct);
                    foreach (var subscription in language)
                    {
                        if (messages.TryGetValue(subscription.PlayerId, out var message))
                            due.Add(new SendNotification(subscription.Id, type.Key, today, message.Title, message.Body, message.Path));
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
        if (subscription is null || await store.WasDeliveredAsync(subscription.Id, command.TypeKey, command.Day, ct))
            return new SendOutcome(null);

        var result = await sender.SendAsync(
            new PushTarget(subscription.Endpoint, subscription.P256dh, subscription.Auth), Payload(command), await keys.GetAsync(store, ct), ct);
        if (result == PushResult.Gone)
            store.Remove(subscription);
        else if (result == PushResult.Sent)
            store.Add(new NotificationDelivery(subscription.Id, command.TypeKey, command.Day, time.GetUtcNow()));
        metrics.Sent(command.TypeKey, result);
        return new SendOutcome(result);
    }

    /// <summary>La forme qu'attend le service worker d'Angular (<c>ngsw</c>) : il affiche la notification et ouvre la page au toucher.</summary>
    private static string Payload(SendNotification command) => JsonSerializer.Serialize(new
    {
        notification = new
        {
            title = command.Title,
            body = command.Body,
            icon = "/icons/icon-192.png",
            badge = "/icons/badge-96.png",
            tag = command.TypeKey,
            data = new { onActionClick = new { @default = new { operation = "navigateLastFocusedOrOpen", url = command.Path } } },
        },
    });
}
