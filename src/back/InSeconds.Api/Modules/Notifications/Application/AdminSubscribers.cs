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
        [NotBody] INotificationStore store, [NotBody] IPlayerDevices devices, [NotBody] NotificationCatalogue catalogue, CancellationToken ct)
    {
        var subscriptions = (await store.ListAsync(ct))
            .Select(s => (s.DeviceSessionId, Types: catalogue.Types.Select(type => type.Key).Where(key => !s.DisabledTypes.Contains(key)).ToList()))
            .Where(s => s.Types.Count > 0)
            .ToDictionary(s => s.DeviceSessionId, s => s.Types);
        var active = await devices.ListActiveAsync([.. subscriptions.Keys], ct);
        return new AdminSubscribersResponse(
        [
            .. active.GroupBy(d => d.PlayerId)
                .OrderBy(g => g.Key)
                .Select(g => new AdminSubscriber(
                    g.Key,
                    [.. g.Select(d => d.Label ?? "?").Order(StringComparer.Ordinal)],
                    [.. g.SelectMany(d => subscriptions[d.DeviceSessionId]).Distinct().Order(StringComparer.Ordinal)])),
        ]);
    }
}
