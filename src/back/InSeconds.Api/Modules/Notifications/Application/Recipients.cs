using InSeconds.Api.Modules.Notifications.Domain;
using InSeconds.Api.Modules.Players.Contracts;

namespace InSeconds.Api.Modules.Notifications.Application;

/// <param name="Subscription">L'abonnement d'un appareil.</param>
/// <param name="DeviceLabel">Le libellé de cet appareil (« Chrome · Android »).</param>
public sealed record Recipient(PushSubscription Subscription, string? DeviceLabel);

public static class Recipients
{
    /// <summary>Les abonnements qui peuvent recevoir : pendant le test, ceux des testeurs, sur un appareil encore connecté.</summary>
    public static async Task<IReadOnlyList<Recipient>> ListAsync(
        INotificationStore store, IPlayerPermissions permissions, IPlayerDevices devices, CancellationToken ct)
    {
        var testers = (await permissions.ListPlayersWithAsync(PlayerPermissionKeys.Tester, ct)).ToHashSet();
        var subscriptions = (await store.ListAsync(ct)).Where(s => testers.Contains(s.PlayerId)).ToList();
        var active = (await devices.ListActiveAsync([.. subscriptions.Select(s => s.DeviceSessionId)], ct))
            .ToDictionary(d => d.DeviceSessionId, d => d.Label);
        return [.. subscriptions.Where(s => active.ContainsKey(s.DeviceSessionId)).Select(s => new Recipient(s, active[s.DeviceSessionId]))];
    }
}
