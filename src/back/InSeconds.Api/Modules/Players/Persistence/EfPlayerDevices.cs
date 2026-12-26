using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Api.Modules.Players.Domain;
using Microsoft.EntityFrameworkCore;

namespace InSeconds.Api.Modules.Players.Persistence;

public sealed class EfPlayerDevices(InSecondsDbContext db) : IPlayerDevices
{
    public async Task<IReadOnlyList<ActiveDevice>> ListActiveAsync(IReadOnlyCollection<int> deviceSessionIds, CancellationToken ct) =>
        await db.Set<DeviceSession>().AsNoTracking()
            .Where(s => deviceSessionIds.Contains(s.Id) && s.RevokedAt == null)
            .Select(s => new ActiveDevice(s.Id, s.PlayerId, s.UserAgentLabel))
            .ToListAsync(ct);
}
