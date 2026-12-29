using InSeconds.Api.Modules.Notifications.Domain;
using InSeconds.Api.Modules.Players.Contracts;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Notifications.Application;

/// <param name="Devices">Les libellés de ses appareils abonnés et encore connectés (« Chrome · Android »).</param>
public sealed record AdminSubscriber(Guid PlayerId, IReadOnlyList<string> Devices);

/// <param name="Subscribers">Les comptes abonnés.</param>
/// <param name="GuestCount">Les invités abonnés, seulement comptés : ni identifiant ni appareil.</param>
public sealed record AdminSubscribersResponse(IReadOnlyList<AdminSubscriber> Subscribers, int GuestCount);

public static class GetAdminSubscribersEndpoint
{
    /// <summary>
    /// <c>GET /api/admin/notifications</c> : qui reçoit des notifications. Un appareil déconnecté ne compte pas. Un
    /// refus fait dans les réglages du téléphone ne se voit qu'à l'envoi suivant, ou à la prochaine ouverture du site.
    /// </summary>
    [WolverineGet("/api/admin/notifications", OperationId = "getAdminNotificationSubscribers")]
    public static async Task<AdminSubscribersResponse> Get(
        [NotBody] INotificationStore store, [NotBody] IPlayerDevices devices, [NotBody] IPlayerDirectory directory, CancellationToken ct)
    {
        var recipients = await Recipients.ListAsync(store, devices, ct);
        var byPlayer = recipients.GroupBy(r => r.Subscription.PlayerId).ToList();
        var accounts = await directory.GetPseudosAsync([.. byPlayer.Select(g => g.Key)], ct);
        return new AdminSubscribersResponse(
        [
            .. byPlayer.Where(g => accounts.ContainsKey(g.Key))
                .OrderBy(g => g.Key)
                .Select(g => new AdminSubscriber(g.Key, [.. g.Select(r => r.DeviceLabel ?? "?").Order(StringComparer.Ordinal)])),
        ],
        byPlayer.Count(g => !accounts.ContainsKey(g.Key)));
    }
}
