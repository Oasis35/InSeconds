using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Live.Application;
using InSeconds.Api.Modules.Live.Domain;
using Microsoft.EntityFrameworkCore;

namespace InSeconds.Api.Modules.Live.Persistence;

public sealed class EfLiveTrackQueries(InSecondsDbContext db) : ILiveTrackQueries
{
    public async Task<IReadOnlyList<LiveTrackCount>> ListMostMissedAsync(int atLeast, int limit, CancellationToken ct) =>
        await db.Set<TrackTally>().Where(t => t.Answers >= atLeast && t.Found < t.Answers)
            .OrderBy(t => (double)t.Found / t.Answers).ThenByDescending(t => t.Answers).ThenBy(t => t.TrackId).Take(limit)
            .Select(t => new LiveTrackCount(t.TrackId, t.Answers - t.Found, t.Answers)).ToListAsync(ct);

    // Un compteur peut passer un instant sous zéro (deux votes qui se croisent) : il se lit zéro.
    public async Task<IReadOnlyList<LiveTrackCount>> ListLeastLikedAsync(int limit, CancellationToken ct) =>
        await db.Set<TrackVotes>().Where(v => v.Less > 0 && v.Less > v.More)
            .OrderByDescending(v => v.Less - v.More).ThenByDescending(v => v.Less).ThenBy(v => v.TrackId).Take(limit)
            .Select(v => new LiveTrackCount(v.TrackId, v.Less, v.Less + (v.More > 0 ? v.More : 0))).ToListAsync(ct);
}
