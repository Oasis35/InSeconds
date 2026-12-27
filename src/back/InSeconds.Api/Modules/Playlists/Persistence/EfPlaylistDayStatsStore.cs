using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Playlists.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace InSeconds.Api.Modules.Playlists.Persistence;

internal sealed class PlaylistDayStatsConfiguration : IEntityTypeConfiguration<PlaylistDayStats>
{
    public void Configure(EntityTypeBuilder<PlaylistDayStats> builder)
    {
        builder.ToTable("day_stats", DbSchemas.Playlists);
        builder.HasKey(s => s.Date);
    }
}

public sealed class EfPlaylistDayStatsStore(InSecondsDbContext db) : IPlaylistDayStatsStore
{
    public Task<int> CountUntilAsync(DateOnly lastDay, CancellationToken ct) =>
        db.Database.ExecuteSqlAsync(
            $"""
             WITH created AS (SELECT (created_at AT TIME ZONE 'UTC')::date AS day FROM playlists.playlist_challenges),
             started AS (SELECT (started_at AT TIME ZONE 'UTC')::date AS day, player_id FROM playlists.play_sessions),
             finished AS (SELECT (ended_at AT TIME ZONE 'UTC')::date AS day FROM playlists.play_sessions WHERE status = {(short)PlayStatus.Completed}),
             active AS (
                SELECT day, player_id FROM started
                UNION
                SELECT (a.answered_at AT TIME ZONE 'UTC')::date, s.player_id FROM playlists.play_answers a JOIN playlists.play_sessions s ON s.id = a.session_id),
             first_day AS (
                SELECT coalesce((SELECT max(date) + 1 FROM playlists.day_stats), least((SELECT min(day) FROM created), (SELECT min(day) FROM started))) AS day)
             INSERT INTO playlists.day_stats (date, challenges_created, sessions_started, sessions_finished, players)
             SELECT d.day,
                    (SELECT count(*) FROM created c WHERE c.day = d.day),
                    (SELECT count(*) FROM started s WHERE s.day = d.day),
                    (SELECT count(*) FROM finished f WHERE f.day = d.day),
                    (SELECT count(*) FROM active a WHERE a.day = d.day)
             FROM first_day, LATERAL (SELECT generate_series(first_day.day::timestamp, {lastDay}::timestamp, interval '1 day')::date AS day) d
             ON CONFLICT (date) DO NOTHING
             """, ct);
}
