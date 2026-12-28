using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Live.Domain;
using InSeconds.Api.Modules.Players.Contracts;
using Microsoft.EntityFrameworkCore;

namespace InSeconds.Api.Modules.Live.Persistence;

/// <summary>Les jours joués au live : un morceau écouté ou une réponse donnée ce jour-là (la même règle que <see cref="LiveDayStats.Players"/>).</summary>
public sealed class LiveActivitySource(InSecondsDbContext db) : IPlayerActivitySource
{
    public string Mode => "live";

    public int? KeptDays => LiveRetention.Answers.Days;

    public bool CountsEveryArrival => false;

    public async Task<DateOnly?> FindFirstDayAsync(CancellationToken ct) =>
        (await db.Database.SqlQuery<DateOnly?>($"SELECT (min(played_at) AT TIME ZONE 'UTC')::date AS value FROM live.answers WHERE answered OR listened_seconds > 0").ToListAsync(ct)).Single();

    public async Task<IReadOnlyList<PlayerActiveDay>> ListActiveDaysAsync(DateOnly first, DateOnly last, CancellationToken ct) =>
        await db.Database.SqlQuery<PlayerActiveDay>(
            $"""
             SELECT DISTINCT player_id, (played_at AT TIME ZONE 'UTC')::date AS day FROM live.answers
             WHERE (answered OR listened_seconds > 0)
                AND played_at >= {first}::timestamp AT TIME ZONE 'UTC' AND played_at < {last.AddDays(1)}::timestamp AT TIME ZONE 'UTC'
             """).ToListAsync(ct);

    public async Task<IReadOnlyCollection<Guid>> ListPlayersBeforeAsync(IReadOnlyCollection<Guid> players, DateOnly day, CancellationToken ct) =>
        await db.Database.SqlQuery<Guid>($"SELECT DISTINCT player_id AS value FROM live.answers WHERE player_id = ANY({players.ToArray()}) AND (answered OR listened_seconds > 0) AND played_at < {day}::timestamp AT TIME ZONE 'UTC'").ToListAsync(ct);

    public async Task<int> CountPlayersAsync(DateOnly day, CancellationToken ct) =>
        await db.Set<LiveDayStats>().Where(s => s.Date == day).Select(s => (int?)s.Players).FirstOrDefaultAsync(ct) ?? (await ListActiveDaysAsync(day, day, ct)).Count;
}
