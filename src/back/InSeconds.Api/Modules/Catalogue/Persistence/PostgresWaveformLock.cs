using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Catalogue.Application;
using Microsoft.EntityFrameworkCore;

namespace InSeconds.Api.Modules.Catalogue.Persistence;

/// <summary>Le verrou consultatif PostgreSQL de <see cref="IWaveformLock"/> (clé <see cref="SessionLockKeys.Waveform"/>).</summary>
public sealed class PostgresWaveformLock(InSecondsDbContext db) : IWaveformLock
{
    public Task<IAsyncDisposable?> TryAcquireAsync(CancellationToken ct)
        => SessionAdvisoryLock.TryAcquireAsync(db.Database.GetConnectionString(), SessionLockKeys.Waveform, ct);
}
