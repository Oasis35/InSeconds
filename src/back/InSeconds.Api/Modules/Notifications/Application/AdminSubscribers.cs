using InSeconds.Api.Modules.Notifications.Domain;
using InSeconds.Api.Modules.Players.Contracts;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Notifications.Application;

/// <param name="Devices">Les libellés de ses appareils abonnés et encore connectés (« Chrome · Android »).</param>
/// <param name="Types">Les sortes actives sur au moins un de ces appareils (<c>daily.reminder</c>).</param>
public sealed record AdminSubscriber(Guid PlayerId, IReadOnlyList<string> Devices, IReadOnlyList<string> Types);

public sealed record AdminSubscribersResponse(IReadOnlyList<AdminSubscriber> Subscribers);

public static class GetAdminSubscribersEndpoint
{
    /// <summary>
    /// <c>GET /api/admin/notifications</c> : qui reçoit des notifications. Un appareil déconnecté ou qui a tout coupé ne compte pas. Un
    /// refus fait dans les réglages du téléphone ne se voit qu'à l'envoi suivant, ou à la prochaine ouverture du site.
    /// </summary>
    [WolverineGet("/api/admin/notifications", OperationId = "getAdminNotificationSubscribers")]
    public static async Task<AdminSubscribersResponse> Get(
        [NotBody] INotificationStore store, [NotBody] IPlayerPermissions permissions, [NotBody] IPlayerDevices devices,
        [NotBody] NotificationCatalogue catalogue, CancellationToken ct)
    {
        var recipients = (await Recipients.ListAsync(store, permissions, devices, ct))
            .Select(r => (r.Subscription.PlayerId, r.DeviceLabel,
                Types: catalogue.Types.Select(type => type.Key).Where(key => !r.Subscription.DisabledTypes.Contains(key)).ToList()))
            .Where(r => r.Types.Count > 0);
        return new AdminSubscribersResponse(
        [
            .. recipients.GroupBy(r => r.PlayerId)
                .OrderBy(g => g.Key)
                .Select(g => new AdminSubscriber(
                    g.Key,
                    [.. g.Select(r => r.DeviceLabel ?? "?").Order(StringComparer.Ordinal)],
                    [.. g.SelectMany(r => r.Types).Distinct().Order(StringComparer.Ordinal)])),
        ]);
    }
}
