using InSeconds.Api.Modules.Notifications.Domain;
using InSeconds.Api.Modules.Players.Contracts;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Notifications.Application;

/// <param name="Device">Le libellé de l'appareil (« Chrome · Android »).</param>
/// <param name="Outcome"><c>sent</c> (le service l'a pris), <c>gone</c> (abonnement mort, supprimé) ou <c>failed</c> (panne ou refus).</param>
public sealed record AdminTestResult(string? Device, string Outcome);

public sealed record AdminTestResponse(IReadOnlyList<AdminTestResult> Results);

public static class SendTestNotificationEndpoint
{
    private const string Tag = "admin.test";

    /// <summary>
    /// <c>POST /api/admin/notifications/{playerId}/test</c> : envoie tout de suite une notification d'essai aux appareils d'un joueur, pour
    /// vérifier la chaîne d'envoi. Elle ne compte pas dans les envois du jour.
    /// </summary>
    [WolverinePost("/api/admin/notifications/{playerId}/test", OperationId = "sendAdminTestNotification")]
    public static async Task<AdminTestResponse> Post(
        Guid playerId, [NotBody] INotificationStore store, [NotBody] IPlayerPermissions permissions, [NotBody] IPlayerDevices devices,
        [NotBody] VapidKeys keys, [NotBody] IPushSender sender, CancellationToken ct)
    {
        var results = new List<AdminTestResult>();
        foreach (var (subscription, device) in (await Recipients.ListAsync(store, permissions, devices, ct)).Where(r => r.Subscription.PlayerId == playerId))
        {
            var english = subscription.Language == "en";
            var payload = PushPayload.Of(
                english ? "InSeconds test" : "Essai InSeconds",
                english ? "Notification sent from the admin." : "Notification envoyée depuis l'admin.", "/", Tag);
            var result = await sender.SendAsync(
                new PushTarget(subscription.Endpoint, subscription.P256dh, subscription.Auth), payload, await keys.GetAsync(store, ct),
                PushPayload.MaxTimeToLive, ct);
            if (result == PushResult.Gone && await store.FindAsync(subscription.Id, ct) is { } gone)
                store.Remove(gone);
            results.Add(new AdminTestResult(device, result switch { PushResult.Sent => "sent", PushResult.Gone => "gone", _ => "failed" }));
        }

        return new AdminTestResponse(results);
    }
}

public static class ResetSubscriptionsEndpoint
{
    /// <summary>
    /// <c>DELETE /api/admin/notifications/{playerId}</c> : oublie les abonnements d'un joueur. Un appareil où il les avait activées en reprend un
    /// neuf à la prochaine ouverture, si le navigateur l'autorise toujours.
    /// </summary>
    [EmptyResponse]
    [WolverineDelete("/api/admin/notifications/{playerId}", OperationId = "resetAdminNotificationSubscriptions")]
    public static async Task Delete(Guid playerId, [NotBody] INotificationStore store, CancellationToken ct)
    {
        foreach (var subscription in await store.ListByPlayerAsync(playerId, ct))
            store.Remove(subscription);
    }
}
