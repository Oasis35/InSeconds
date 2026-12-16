using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Daily.Application;
using Microsoft.EntityFrameworkCore;

namespace InSeconds.Api.Modules.Daily.Persistence;

/// <summary>
/// Le verrou consultatif PostgreSQL de <see cref="IDayStatsRecomputeLock"/> (clé <see cref="SessionLockKeys.DayStatsRecomputeAll"/>). Ne croise
/// jamais les verrous à deux entiers (<see cref="EfDailyStore.LockDayStatsAsync"/>, un par défi) : il ne protège que le « tout recalculer » lui-même.
/// </summary>
public sealed class PostgresDayStatsRecomputeLock(InSecondsDbContext db) : IDayStatsRecomputeLock
{
    public Task<IAsyncDisposable?> TryAcquireAsync(CancellationToken ct)
        => SessionAdvisoryLock.TryAcquireAsync(db.Database.GetConnectionString(), SessionLockKeys.DayStatsRecomputeAll, ct);
}
