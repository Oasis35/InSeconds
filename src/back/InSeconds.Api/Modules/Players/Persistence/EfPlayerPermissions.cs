using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Api.Modules.Players.Domain;
using Microsoft.EntityFrameworkCore;

namespace InSeconds.Api.Modules.Players.Persistence;

public sealed class EfPlayerPermissionStore(InSecondsDbContext db) : IPlayerPermissionStore
{
    public async Task<AccountPermission?> FindAsync(Guid playerId, string key, CancellationToken ct) =>
        db.Set<AccountPermission>().Local.FirstOrDefault(p => p.PlayerId == playerId && p.Key == key)
        ?? await db.Set<AccountPermission>().FirstOrDefaultAsync(p => p.PlayerId == playerId && p.Key == key, ct);

    // « PADM » : un verrou consultatif de transaction, jamais pris en sens inverse d'un autre verrou.
    private const int AdminLockNamespace = 0x50_41_44_4D;

    public async Task<int> LockAndCountAdminsAsync(CancellationToken ct)
    {
        await db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock({AdminLockNamespace}, 0)", ct);
        return await db.Set<AccountPermission>().CountAsync(p => p.Key == PlayerPermissionKeys.Admin, ct);
    }

    public void Add(AccountPermission permission) => db.Set<AccountPermission>().Add(permission);

    public void Remove(AccountPermission permission) => db.Set<AccountPermission>().Remove(permission);
}

public sealed class EfPlayerPermissions(InSecondsDbContext db) : IPlayerPermissions
{
    public Task<bool> HasAsync(Guid playerId, string key, CancellationToken ct) =>
        db.Set<AccountPermission>().AsNoTracking().AnyAsync(p => p.PlayerId == playerId && p.Key == key, ct);

    public async Task<IReadOnlyList<string>> ListAsync(Guid playerId, CancellationToken ct) =>
        await db.Set<AccountPermission>().AsNoTracking().Where(p => p.PlayerId == playerId).OrderBy(p => p.Key).Select(p => p.Key).ToListAsync(ct);

    public async Task<IReadOnlyDictionary<Guid, IReadOnlyList<string>>> ListForAsync(IReadOnlyCollection<Guid> playerIds, CancellationToken ct)
    {
        var rows = await db.Set<AccountPermission>().AsNoTracking()
            .Where(p => playerIds.Contains(p.PlayerId)).OrderBy(p => p.Key)
            .Select(p => new { p.PlayerId, p.Key }).ToListAsync(ct);
        return rows.GroupBy(r => r.PlayerId).ToDictionary(g => g.Key, g => (IReadOnlyList<string>)[.. g.Select(r => r.Key)]);
    }

    public async Task<IReadOnlyCollection<Guid>> ListPlayersWithAsync(string key, CancellationToken ct) =>
        await db.Set<AccountPermission>().AsNoTracking().Where(p => p.Key == key).Select(p => p.PlayerId).ToListAsync(ct);
}
