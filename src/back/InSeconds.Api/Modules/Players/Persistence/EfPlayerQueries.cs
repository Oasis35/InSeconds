using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Players.Application;
using InSeconds.Api.Modules.Players.Domain;
using Microsoft.EntityFrameworkCore;

namespace InSeconds.Api.Modules.Players.Persistence;

public sealed class EfPlayerQueries(InSecondsDbContext db) : IPlayerQueries
{
    public async Task<PlayerMeResponse?> FindMeAsync(Guid playerId, CancellationToken ct)
    {
        var me = await (from player in db.Set<Player>().AsNoTracking()
                        where player.Id == playerId
                        join account in db.Set<Account>() on player.Id equals account.PlayerId into accounts
                        from account in accounts.DefaultIfEmpty()
                        select new
                        {
                            player.Id,
                            IsGuest = account == null,
                            Email = account == null ? null : account.Email,
                            Pseudo = account == null ? player.GuestPseudo : account.Pseudo,
                            IsAdmin = account != null && account.IsAdmin,
                        })
            .FirstOrDefaultAsync(ct);
        if (me is null)
            return null;

        // Seuls les comptes ont des droits.
        IReadOnlyList<string> permissions = me.IsGuest
            ? []
            : await db.Set<AccountPermission>().AsNoTracking().Where(p => p.PlayerId == playerId).OrderBy(p => p.Key).Select(p => p.Key).ToListAsync(ct);
        return new PlayerMeResponse(me.Id, me.IsGuest, me.Email, me.Pseudo, me.IsAdmin, permissions);
    }

    public async Task<IReadOnlyList<DeviceResponse>> ListDevicesAsync(Guid playerId, int? currentDeviceSessionId, CancellationToken ct) =>
        await db.Set<DeviceSession>().AsNoTracking()
            .Where(s => s.PlayerId == playerId && s.RevokedAt == null)
            .OrderByDescending(s => s.LastSeenAt)
            .Select(s => new DeviceResponse(s.Id, s.UserAgentLabel, s.CreatedAt, s.LastSeenAt, s.Id == currentDeviceSessionId))
            .ToListAsync(ct);

    public async Task<PlayerRecordExport?> ExportAsync(Guid playerId, CancellationToken ct)
    {
        var player = await (
                from p in db.Set<Player>().AsNoTracking()
                where p.Id == playerId
                join a in db.Set<Account>() on p.Id equals a.PlayerId into accounts
                from account in accounts.DefaultIfEmpty()
                select new
                {
                    p.CreatedAt,
                    p.LastSeenAt,
                    p.AcquisitionSource,
                    p.DeviceClass,
                    p.GuestPseudo,
                    Account = account == null ? null : new { account.Email, account.Pseudo, account.LinkedAt, account.IsAdmin },
                })
            .FirstOrDefaultAsync(ct);
        if (player is null)
            return null;

        var devices = await db.Set<DeviceSession>().AsNoTracking()
            .Where(s => s.PlayerId == playerId)
            .OrderBy(s => s.CreatedAt)
            .Select(s => new DeviceExport(s.UserAgentLabel, s.CreatedAt, s.LastSeenAt, s.RevokedAt))
            .ToListAsync(ct);
        AccountExport? accountExport = null;
        if (player.Account is { } row)
        {
            var requests = await db.Set<AuthToken>().AsNoTracking()
                .Where(t => t.PlayerId == playerId && t.Purpose == AuthTokenPurpose.EmailChange)
                .OrderBy(t => t.CreatedAt)
                .Select(t => new EmailChangeRequestExport(t.NewEmail!, t.CreatedAt, t.ExpiresAt, t.ConsumedAt != null))
                .ToListAsync(ct);
            var permissions = await db.Set<AccountPermission>().AsNoTracking()
                .Where(p => p.PlayerId == playerId).OrderBy(p => p.Key)
                .Select(p => new PermissionExport(p.Key, p.GrantedAt))
                .ToListAsync(ct);
            accountExport = new AccountExport(row.Email, row.Pseudo, row.LinkedAt, row.IsAdmin, requests, permissions);
        }

        return new PlayerRecordExport(player.CreatedAt, player.LastSeenAt, player.AcquisitionSource, player.DeviceClass, player.GuestPseudo, accountExport, devices);
    }
}
