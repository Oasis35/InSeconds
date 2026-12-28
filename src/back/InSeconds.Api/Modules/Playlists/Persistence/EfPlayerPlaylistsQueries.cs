using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.Api.Modules.Playlists.Domain;
using Microsoft.EntityFrameworkCore;

namespace InSeconds.Api.Modules.Playlists.Persistence;

public sealed class EfPlayerPlaylistsQueries(InSecondsDbContext db) : IPlayerPlaylistsQueries
{
    public async Task<PlayerPlaylists> GetAsync(Guid playerId, DateTimeOffset since, CancellationToken ct)
    {
        var challenges = await db.Set<Challenge>().AsNoTracking().Where(c => c.CreatorId == playerId)
            .Select(c => new { c.Id, c.PlaylistId, c.PlaylistTitle, c.CreatedAt, Sessions = db.Set<PlaySession>().Count(s => s.ChallengeId == c.Id) })
            .ToListAsync(ct);
        var created = challenges.GroupBy(c => c.PlaylistId).Select(g => (Latest: g.MaxBy(c => c.CreatedAt)!, Challenges: g.Count(), Sessions: g.Sum(c => c.Sessions)))
            .OrderByDescending(p => p.Latest.CreatedAt).ThenByDescending(p => p.Latest.Id)
            .Select(p => new PlayerCreatedPlaylist(p.Latest.Id, p.Latest.PlaylistTitle, p.Challenges, p.Sessions)).ToList();

        var games = db.Set<PlaySession>().AsNoTracking().Where(s => s.PlayerId == playerId)
            .Join(db.Set<Challenge>().AsNoTracking(), s => s.ChallengeId, c => c.Id, (s, c) => new { s.Id, s.StartedAt, s.Status, s.TotalScore, c.PlaylistTitle, c.CreatorId });
        var sessions = await games.CountAsync(ct);
        var atOthers = await games.CountAsync(g => g.CreatorId != playerId, ct);
        var recent = await games.Where(g => g.StartedAt >= since).OrderByDescending(g => g.StartedAt).ThenByDescending(g => g.Id)
            .Select(g => new PlayerPlaylistGame(g.PlaylistTitle, g.CreatorId, g.StartedAt, g.Status, g.TotalScore)).ToListAsync(ct);
        return new PlayerPlaylists(created, sessions, atOthers, recent);
    }
}
