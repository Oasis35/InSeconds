using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Api.Modules.Playlists.Domain;
using Microsoft.EntityFrameworkCore;

namespace InSeconds.Api.Modules.Playlists.Persistence;

/// <summary>Les jours joués sur les défis sur playlist : une partie commencée ou une réponse donnée ce jour-là (la même règle que <see cref="PlaylistDayStats.Players"/>).</summary>
public sealed class PlaylistActivitySource(InSecondsDbContext db) : IPlayerActivitySource
{
    public string Mode => "playlists";

    public async Task<DateOnly?> FindFirstDayAsync(CancellationToken ct) =>
        (await db.Database.SqlQuery<DateOnly?>($"SELECT (min(started_at) AT TIME ZONE 'UTC')::date AS value FROM playlists.play_sessions").ToListAsync(ct)).Single();

    public async Task<IReadOnlyList<PlayerActiveDay>> ListActiveDaysAsync(DateOnly first, DateOnly last, CancellationToken ct) =>
        await db.Database.SqlQuery<PlayerActiveDay>(
            $"""
             SELECT player_id, (started_at AT TIME ZONE 'UTC')::date AS day FROM playlists.play_sessions
             WHERE started_at >= {first}::timestamp AT TIME ZONE 'UTC' AND started_at < {last.AddDays(1)}::timestamp AT TIME ZONE 'UTC'
             UNION
             SELECT s.player_id, (a.answered_at AT TIME ZONE 'UTC')::date FROM playlists.play_answers a JOIN playlists.play_sessions s ON s.id = a.session_id
             WHERE a.answered_at >= {first}::timestamp AT TIME ZONE 'UTC' AND a.answered_at < {last.AddDays(1)}::timestamp AT TIME ZONE 'UTC'
             """).ToListAsync(ct);

    public async Task<int> CountPlayersAsync(DateOnly day, CancellationToken ct) =>
        await db.Set<PlaylistDayStats>().Where(s => s.Date == day).Select(s => (int?)s.Players).FirstOrDefaultAsync(ct) ?? (await ListActiveDaysAsync(day, day, ct)).Count;
}
