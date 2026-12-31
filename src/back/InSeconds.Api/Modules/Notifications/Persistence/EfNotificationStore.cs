using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Notifications.Domain;
using Microsoft.EntityFrameworkCore;

namespace InSeconds.Api.Modules.Notifications.Persistence;

public sealed class EfNotificationStore(InSecondsDbContext db) : INotificationStore
{
    public Task<PushSubscription?> FindByDeviceAsync(int deviceSessionId, CancellationToken ct) =>
        db.Set<PushSubscription>().FirstOrDefaultAsync(s => s.DeviceSessionId == deviceSessionId, ct);

    public Task<PushSubscription?> FindByEndpointAsync(string endpoint, CancellationToken ct) =>
        db.Set<PushSubscription>().FirstOrDefaultAsync(s => s.Endpoint == endpoint, ct);

    public async Task<IReadOnlyList<PushSubscription>> ListAsync(CancellationToken ct) =>
        await db.Set<PushSubscription>().AsNoTracking().ToListAsync(ct);

    public Task<PushSubscription?> FindAsync(int subscriptionId, CancellationToken ct) =>
        db.Set<PushSubscription>().FirstOrDefaultAsync(s => s.Id == subscriptionId, ct);

    public async Task<IReadOnlyList<PushSubscription>> ListByPlayerAsync(Guid playerId, CancellationToken ct) =>
        await db.Set<PushSubscription>().Where(s => s.PlayerId == playerId).ToListAsync(ct);

    public void Add(PushSubscription subscription) => db.Add(subscription);

    public void Remove(PushSubscription subscription) => db.Remove(subscription);

    public Task<bool> WasDeliveredAsync(int subscriptionId, string typeKey, DateOnly day, CancellationToken ct) =>
        db.Set<NotificationDelivery>().AnyAsync(d => d.SubscriptionId == subscriptionId && d.Type == typeKey && d.Day == day, ct);

    public async Task<IReadOnlyList<Delivered>> ListDeliveredAsync(DateOnly day, CancellationToken ct) =>
        await db.Set<NotificationDelivery>().Where(d => d.Day == day).Select(d => new Delivered(d.SubscriptionId, d.Type)).ToListAsync(ct);

    public void Add(NotificationDelivery delivery) => db.Add(delivery);

    public async Task DeleteDeliveriesBeforeAsync(DateOnly day, CancellationToken ct) =>
        await db.Set<NotificationDelivery>().Where(d => d.Day < day).ExecuteDeleteAsync(ct);

    public Task<VapidKeyPair?> FindVapidKeyPairAsync(CancellationToken ct) =>
        db.Set<VapidKeyPair>().AsNoTracking().FirstOrDefaultAsync(ct);

    // Un INSERT à part, pas un SaveChanges : la paire doit être gardée avant que la clé publique ne parte, et deux premières demandes ne doivent en garder qu'une.
    public async Task<VapidKeyPair> KeepVapidKeyPairAsync(VapidKeyPair pair, CancellationToken ct)
    {
        await db.Database.ExecuteSqlAsync(
            $"""
             INSERT INTO notifications.vapid_keys (id, public_key, protected_private_key, created_at)
             VALUES ({pair.Id}, {pair.PublicKey}, {pair.ProtectedPrivateKey}, {pair.CreatedAt})
             ON CONFLICT (id) DO NOTHING
             """, ct);
        return await db.Set<VapidKeyPair>().AsNoTracking().FirstAsync(ct);
    }
}
