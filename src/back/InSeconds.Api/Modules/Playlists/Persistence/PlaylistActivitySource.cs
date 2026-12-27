using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Players.Contracts;
using Microsoft.EntityFrameworkCore;

namespace InSeconds.Api.Modules.Playlists.Persistence;

/// <summary>Les jours joués sur les défis sur playlist : une partie commencée ou une réponse donnée ce jour-là (la même règle que <see cref="Domain.PlaylistDayStats.Players"/>).</summary>
public sealed class PlaylistActivitySource(InSecondsDbContext db) : IPlayerActivitySource
{
    public string Mode => "playlists";

    public async Task<DateOnly?> FindFirstDayAsync(CancellationToken ct) =>
        (await db.Database.SqlQuery<DateOnly?>($"SELECT (min(started_at) AT TIME ZONE 'UTC')::date AS value FROM playlists.play_sessions").ToListAsync(ct)).Single();

    public async Task<IReadOnlyList<PlayerActiveDay>> ListActiveDaysAsync(DateOnly first, DateOnly last, CancellationToken ct) =>
        await db.Database.SqlQuery<PlayerActiveDay>(
            $"""
             SELECT player_id, day FROM (
                SELECT player_id, (started_at AT TIME ZONE 'UTC')::date AS day FROM playlists.play_sessions
                UNION
                SELECT s.player_id, (a.answered_at AT TIME ZONE 'UTC')::date FROM playlists.play_answers a JOIN playlists.play_sessions s ON s.id = a.session_id) played
             WHERE day BETWEEN {first} AND {last}
             """).ToListAsync(ct);
}
