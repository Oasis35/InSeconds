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
    /// <summary>Les jours pas encore comptés, jusqu'au jour <c>{0}</c> compris : la nuit les écrit, l'écran de l'admin les lit. Une seule requête pour les deux : le même jour donne les mêmes chiffres.</summary>
    private const string UncountedDays =
        """
        WITH created AS (SELECT (created_at AT TIME ZONE 'UTC')::date AS day FROM playlists.playlist_challenges),
        started AS (SELECT (started_at AT TIME ZONE 'UTC')::date AS day, player_id FROM playlists.play_sessions),
        finished AS (SELECT (ended_at AT TIME ZONE 'UTC')::date AS day FROM playlists.play_sessions WHERE status = {1}),
        active AS (
           SELECT day, player_id FROM started
           UNION
           SELECT (a.answered_at AT TIME ZONE 'UTC')::date, s.player_id FROM playlists.play_answers a JOIN playlists.play_sessions s ON s.id = a.session_id),
        first_day AS (
           SELECT coalesce((SELECT max(date) + 1 FROM playlists.day_stats), least((SELECT min(day) FROM created), (SELECT min(day) FROM started))) AS day)
        SELECT d.day AS date,
               (SELECT count(*) FROM created c WHERE c.day = d.day)::int AS challenges_created,
               (SELECT count(*) FROM started s WHERE s.day = d.day)::int AS sessions_started,
               (SELECT count(*) FROM finished f WHERE f.day = d.day)::int AS sessions_finished,
               (SELECT count(*) FROM active a WHERE a.day = d.day)::int AS players
        FROM first_day, LATERAL (SELECT generate_series(first_day.day::timestamp, {0}::timestamp, interval '1 day')::date AS day) d
        """;

    public Task<int> CountUntilAsync(DateOnly lastDay, CancellationToken ct) =>
        db.Database.ExecuteSqlRawAsync(
            "INSERT INTO playlists.day_stats (date, challenges_created, sessions_started, sessions_finished, players)\n" + UncountedDays + "\nON CONFLICT (date) DO NOTHING",
            [lastDay, (short)PlayStatus.Completed], ct);

    public async Task<IReadOnlyList<PlaylistDayStats>> ListUntilAsync(DateOnly today, CancellationToken ct)
    {
        // Les jours en attente d'abord : si la nuit compte entre les deux lectures, un jour est lu deux fois (et dédoublonné) plutôt que manquant.
        var uncounted = await db.Set<PlaylistDayStats>().FromSqlRaw(UncountedDays, today, (short)PlayStatus.Completed).AsNoTracking().ToListAsync(ct);
        var counted = await db.Set<PlaylistDayStats>().AsNoTracking().ToListAsync(ct);
        return [.. counted.Concat(uncounted).DistinctBy(s => s.Date).OrderBy(s => s.Date)];
    }
}
