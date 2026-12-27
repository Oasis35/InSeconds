using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Live.Domain;
using Microsoft.EntityFrameworkCore;

namespace InSeconds.Api.Modules.Live.Persistence;

public sealed class EfLivePlayerQueries(InSecondsDbContext db) : ILivePlayerQueries
{
    public async Task<LivePlayerActivity> GetAsync(Guid playerId, DateTimeOffset activeSince, CancellationToken ct)
    {
        var record = await db.Set<LiveRecord>().Where(r => r.PlayerId == playerId).Select(r => (int?)r.Score).FirstOrDefaultAsync(ct);
        var answers = db.Set<LiveAnswer>().AsNoTracking().Where(a => a.PlayerId == playerId);
        // La même règle que les compteurs du live : un trajet où il n'a rien écouté ni répondu n'est pas une partie.
        var trips = await answers.GroupBy(a => a.TripId).Where(g => g.Any(a => a.Answered || a.ListenedSeconds > 0))
            .Select(g => new { StartedAt = g.Min(a => a.PlayedAt), Score = g.Sum(a => a.Score), Stops = g.Count() })
            .OrderByDescending(t => t.StartedAt).ToListAsync(ct);
        var days = await answers.Where(a => a.PlayedAt >= activeSince && (a.Answered || a.ListenedSeconds > 0))
            .Select(a => a.PlayedAt.UtcDateTime.Date).Distinct().CountAsync(ct);
        return new LivePlayerActivity(record, [.. trips.Select(t => new PlayerTrip(t.StartedAt, t.Score, t.Stops))], days);
    }
}
