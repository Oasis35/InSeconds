using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Live.Application;
using InSeconds.Api.Modules.Live.Domain;
using Microsoft.EntityFrameworkCore;

namespace InSeconds.Api.Modules.Live.Persistence;

public sealed class EfLivePlayerQueries(InSecondsDbContext db) : ILivePlayerQueries
{
    public async Task<LivePlayerActivity> GetAsync(Guid playerId, DateTimeOffset activeSince, CancellationToken ct)
    {
        var record = await db.Set<LiveRecord>().Where(r => r.PlayerId == playerId).Select(r => (int?)r.Score).FirstOrDefaultAsync(ct);
        var answers = db.Set<LiveAnswer>().AsNoTracking().Where(a => a.PlayerId == playerId);
        var played = answers.Where(LiveAnswer.WasPlayed);
        // Un trajet dont il n'a joué aucun morceau n'est pas une partie ; des autres, tous les morceaux passés comptent.
        var trips = await answers.Where(a => played.Any(p => p.TripId == a.TripId)).GroupBy(a => a.TripId)
            .Select(g => new { StartedAt = g.Min(a => a.PlayedAt), Score = g.Sum(a => a.Score), Stops = g.Count() })
            .OrderByDescending(t => t.StartedAt).ToListAsync(ct);
        var days = await played.Where(a => a.PlayedAt >= activeSince)
            .Select(a => a.PlayedAt.UtcDateTime.Date).Distinct().CountAsync(ct);
        return new LivePlayerActivity(record, [.. trips.Select(t => new PlayerTrip(t.StartedAt, t.Score, t.Stops))], days);
    }
}
