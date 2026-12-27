using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Live.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace InSeconds.Api.Modules.Live.Persistence;

internal sealed class LiveDayStatsConfiguration : IEntityTypeConfiguration<LiveDayStats>
{
    public void Configure(EntityTypeBuilder<LiveDayStats> builder)
    {
        builder.ToTable("day_stats", DbSchemas.Live);
        builder.HasKey(s => s.Date);
    }
}

public sealed class EfLiveDayStatsStore(InSecondsDbContext db) : ILiveDayStatsStore
{
    public Task<int> CountUntilAsync(DateOnly lastDay, CancellationToken ct) =>
        db.Database.ExecuteSqlAsync(
            $"""
             WITH played AS (SELECT (played_at AT TIME ZONE 'UTC')::date AS day, player_id, answered FROM live.answers WHERE answered OR listened_seconds > 0),
             trips AS (SELECT (min(played_at) AT TIME ZONE 'UTC')::date AS day FROM live.answers WHERE answered OR listened_seconds > 0 GROUP BY player_id, trip_id),
             first_day AS (SELECT coalesce((SELECT max(date) + 1 FROM live.day_stats), (SELECT (min(played_at) AT TIME ZONE 'UTC')::date FROM live.answers)) AS day)
             INSERT INTO live.day_stats (date, players, trips, answers)
             SELECT d.day,
                    (SELECT count(DISTINCT p.player_id) FROM played p WHERE p.day = d.day),
                    (SELECT count(*) FROM trips t WHERE t.day = d.day),
                    (SELECT count(*) FROM played p WHERE p.day = d.day AND p.answered)
             FROM first_day, LATERAL (SELECT generate_series(first_day.day::timestamp, {lastDay}::timestamp, interval '1 day')::date AS day) d
             ON CONFLICT (date) DO NOTHING
             """, ct);
}
