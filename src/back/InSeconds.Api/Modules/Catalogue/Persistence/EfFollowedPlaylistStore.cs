using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Catalogue.Domain;
using Microsoft.EntityFrameworkCore;

namespace InSeconds.Api.Modules.Catalogue.Persistence;

public sealed class EfFollowedPlaylistStore(InSecondsDbContext db) : IFollowedPlaylistStore
{
    public async Task<IReadOnlyList<FollowedPlaylist>> ListAsync(CancellationToken ct) =>
        await db.Set<FollowedPlaylist>().AsNoTracking().OrderBy(p => p.AddedAt).ThenBy(p => p.DeezerPlaylistId).ToListAsync(ct);

    public Task<bool> IsFollowedAsync(long deezerPlaylistId, CancellationToken ct) =>
        db.Set<FollowedPlaylist>().AnyAsync(p => p.DeezerPlaylistId == deezerPlaylistId, ct);

    public Task<int> CountAsync(CancellationToken ct) => db.Set<FollowedPlaylist>().CountAsync(ct);

    public async ValueTask AddAsync(FollowedPlaylist playlist, CancellationToken ct) => await db.AddAsync(playlist, ct);

    public async Task RemoveAsync(long deezerPlaylistId, CancellationToken ct)
    {
        var playlist = await db.Set<FollowedPlaylist>().FirstOrDefaultAsync(p => p.DeezerPlaylistId == deezerPlaylistId, ct);
        if (playlist is not null)
            db.Remove(playlist);
    }

    public async Task RecordRunAsync(IReadOnlyDictionary<long, int> added, DateTimeOffset at, CancellationToken ct)
    {
        foreach (var (playlistId, count) in added)
            await db.Set<FollowedPlaylist>().Where(p => p.DeezerPlaylistId == playlistId)
                .ExecuteUpdateAsync(s => s.SetProperty(p => p.LastReadAt, at).SetProperty(p => p.LastAdded, count), ct);
    }
}
