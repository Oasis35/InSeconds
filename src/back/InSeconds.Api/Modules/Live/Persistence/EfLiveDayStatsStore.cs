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
    /// <summary>Les jours pas encore comptés, jusqu'au jour <c>{0}</c> compris : la nuit les écrit, l'écran de l'admin les lit. Une seule requête pour les deux : le même jour donne les mêmes chiffres.</summary>
    private const string UncountedDays =
        """
        WITH played AS (SELECT (played_at AT TIME ZONE 'UTC')::date AS day, player_id, answered FROM live.answers WHERE answered OR listened_seconds > 0),
        trips AS (SELECT (min(played_at) AT TIME ZONE 'UTC')::date AS day FROM live.answers WHERE answered OR listened_seconds > 0 GROUP BY player_id, trip_id),
        first_day AS (SELECT coalesce((SELECT max(date) + 1 FROM live.day_stats), (SELECT (min(played_at) AT TIME ZONE 'UTC')::date FROM live.answers)) AS day)
        SELECT d.day AS date,
               (SELECT count(DISTINCT p.player_id) FROM played p WHERE p.day = d.day)::int AS players,
               (SELECT count(*) FROM trips t WHERE t.day = d.day)::int AS trips,
               (SELECT count(*) FROM played p WHERE p.day = d.day AND p.answered)::int AS answers
        FROM first_day, LATERAL (SELECT generate_series(first_day.day::timestamp, {0}::timestamp, interval '1 day')::date AS day) d
        """;

    public Task<int> CountUntilAsync(DateOnly lastDay, CancellationToken ct) =>
        db.Database.ExecuteSqlRawAsync("INSERT INTO live.day_stats (date, players, trips, answers)\n" + UncountedDays + "\nON CONFLICT (date) DO NOTHING", [lastDay], ct);

    public async Task<IReadOnlyList<LiveDayStats>> ListUntilAsync(DateOnly today, CancellationToken ct)
    {
        // Les jours en attente d'abord : si la nuit compte entre les deux lectures, un jour est lu deux fois (et dédoublonné) plutôt que manquant.
        var uncounted = await db.Set<LiveDayStats>().FromSqlRaw(UncountedDays, today).AsNoTracking().ToListAsync(ct);
        var counted = await db.Set<LiveDayStats>().AsNoTracking().ToListAsync(ct);
        return [.. counted.Concat(uncounted).DistinctBy(s => s.Date).OrderBy(s => s.Date)];
    }
}
