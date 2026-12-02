using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Daily.Application;
using InSeconds.Api.Modules.Daily.Domain;
using Microsoft.EntityFrameworkCore;

namespace InSeconds.Api.Modules.Daily.Persistence;

/// <summary>
/// Les réponses d'un défi, que lit toute statistique d'un morceau. Celles d'un joueur effacé n'y sont plus : l'effacement supprime ses
/// parties (<c>AccountErasure</c>).
/// </summary>
internal static class ChallengeAnswers
{
    public static IQueryable<SessionAnswer> Of(InSecondsDbContext db, int challengeId, bool completedOnly)
    {
        var sessions = db.Set<DailySession>().AsNoTracking()
            .Where(s => s.ChallengeId == challengeId && (!completedOnly || s.Status == SessionStatus.Completed));
        return db.Set<SessionAnswer>().AsNoTracking().Where(a => sessions.Any(s => s.Id == a.SessionId));
    }
}

public sealed class EfDailyStatsQueries(InSecondsDbContext db) : IDailyStatsQueries
{
    public async Task<IReadOnlyList<ChallengeTrackRef>> GetChallengeTracksAsync(int challengeId, CancellationToken ct) =>
        await db.Set<ChallengeTrack>().AsNoTracking()
            .Where(t => t.ChallengeId == challengeId)
            .OrderBy(t => t.Position)
            .Select(t => new ChallengeTrackRef(t.Position, t.TrackId))
            .ToListAsync(ct);

    public async Task<PlayerSessionRow?> GetPlayerSessionAsync(int challengeId, Guid playerId, CancellationToken ct)
    {
        var session = await db.Set<DailySession>().AsNoTracking()
            .Where(s => s.ChallengeId == challengeId && s.PlayerId == playerId)
            .Select(s => new { s.Id, s.Status, s.TotalScore, s.FreezesUsed, s.FreezeEarned })
            .FirstOrDefaultAsync(ct);
        if (session is null)
            return null;

        var answers = session.Status is SessionStatus.Completed or SessionStatus.Abandoned
            ? await db.Set<SessionAnswer>().AsNoTracking()
                .Where(a => a.SessionId == session.Id)
                .OrderBy(a => a.Position)
                .Select(a => new PlayerAnswerRow(a.Position, a.ArtistCorrect, a.TitleCorrect, a.ListenedSeconds, a.Score))
                .ToListAsync(ct)
            : [];
        return new PlayerSessionRow(session.Status, session.TotalScore, session.FreezesUsed, session.FreezeEarned, answers);
    }

    public async Task<IReadOnlyList<DaySessionRow>> GetSessionsAsync(int challengeId, CancellationToken ct) =>
        await db.Set<DailySession>().AsNoTracking()
            .Where(s => s.ChallengeId == challengeId)
            .OrderBy(s => s.Id)
            .Select(s => new DaySessionRow(s.PlayerId, s.Status, s.TotalScore))
            .ToListAsync(ct);

    public async Task<IReadOnlyList<int>> GetCompletedScoresAsync(int challengeId, CancellationToken ct) =>
        await db.Set<DailySession>().AsNoTracking()
            .Where(s => s.ChallengeId == challengeId && s.Status == SessionStatus.Completed)
            .Select(s => s.TotalScore)
            .ToListAsync(ct);

    public async Task<IReadOnlyDictionary<int, TrackAggregate>> GetTrackAggregatesAsync(int challengeId, bool completedOnly, CancellationToken ct)
    {
        var answers = ChallengeAnswers.Of(db, challengeId, completedOnly);

        var totals = await answers
            .GroupBy(a => a.Position)
            .Select(g => new
            {
                Position = (int)g.Key,
                Total = g.Count(),
                ArtistCorrect = g.Count(a => a.ArtistCorrect),
                TitleCorrect = g.Count(a => a.TitleCorrect),
                Found = g.Count(a => a.ArtistCorrect || a.TitleCorrect),
                Extended = g.Count(a => a.WasExtended),
                ListenedSum = g.Sum(a => a.ListenedSeconds),
                FoundListenedSum = g.Where(a => a.ArtistCorrect || a.TitleCorrect).Sum(a => a.ListenedSeconds),
            })
            .ToListAsync(ct);

        // « En combien de temps les autres ont trouvé » : les réponses trouvées, par palier d'écoute.
        var byDuration = (await answers
                .Where(a => a.ArtistCorrect || a.TitleCorrect)
                .GroupBy(a => new { a.Position, a.ListenedSeconds })
                .Select(g => new { Position = (int)g.Key.Position, Seconds = g.Key.ListenedSeconds, Count = g.Count() })
                .ToListAsync(ct))
            .GroupBy(x => x.Position)
            .ToDictionary(g => g.Key, g => (IReadOnlyDictionary<decimal, int>)g.ToDictionary(x => x.Seconds, x => x.Count));

        return totals.ToDictionary(
            t => t.Position,
            t => new TrackAggregate(
                t.Position, t.Total, t.ArtistCorrect, t.TitleCorrect, t.Found, t.Extended, t.ListenedSum, t.FoundListenedSum,
                byDuration.GetValueOrDefault(t.Position) ?? new Dictionary<decimal, int>()));
    }

    public async Task<IReadOnlyList<UnfrozenChallenge>> ListUnfrozenChallengesAsync(DateOnly upTo, CancellationToken ct) =>
        await db.Set<DailyChallenge>().AsNoTracking()
            .Where(c => c.Date <= upTo && !db.Set<DayStatsSnapshot>().Any(s => s.ChallengeId == c.Id))
            .OrderBy(c => c.Date)
            .Select(c => new UnfrozenChallenge(c.Id, c.Date))
            .ToListAsync(ct);

    public async Task<IReadOnlyList<RecentChallenge>> ListRecentChallengesAsync(int take, CancellationToken ct) =>
        await ChallengesWithSnapshot(db.Set<DailyChallenge>().AsNoTracking()).Take(take).ToListAsync(ct);

    public async Task<IReadOnlyList<RecentChallenge>> ListChallengesBetweenAsync(DateOnly from, DateOnly to, CancellationToken ct) =>
        await ChallengesWithSnapshot(db.Set<DailyChallenge>().AsNoTracking().Where(c => c.Date >= from && c.Date <= to)).ToListAsync(ct);

    /// <summary>Les défis donnés, du plus récent au plus ancien, chacun avec sa photo figée s'il en a une.</summary>
    private IQueryable<RecentChallenge> ChallengesWithSnapshot(IQueryable<DailyChallenge> challenges) =>
        from c in challenges
        join s in db.Set<DayStatsSnapshot>().AsNoTracking() on c.Id equals s.ChallengeId into snapshots
        from snapshot in snapshots.DefaultIfEmpty()
        orderby c.Date descending
        select new RecentChallenge(c.Id, c.Date, snapshot == null ? null : snapshot.Payload, snapshot == null ? null : snapshot.ComputedAt);

    public async Task<RecentChallenge?> FindChallengeWithSnapshotAsync(DateOnly day, CancellationToken ct) =>
        await (from c in db.Set<DailyChallenge>().AsNoTracking()
               join s in db.Set<DayStatsSnapshot>().AsNoTracking() on c.Id equals s.ChallengeId into snapshots
               from snapshot in snapshots.DefaultIfEmpty()
               where c.Date == day
               select new RecentChallenge(c.Id, c.Date, snapshot == null ? null : snapshot.Payload, snapshot == null ? null : snapshot.ComputedAt))
            .FirstOrDefaultAsync(ct);

    public async Task<IReadOnlyList<ChallengeListRow>> ListChallengesAsync(CancellationToken ct)
    {
        var rows = await db.Set<DailyChallenge>().AsNoTracking()
            .OrderByDescending(c => c.Date)
            .Select(c => new { c.Id, c.Date, Tracks = c.Tracks.OrderBy(t => t.Position).Select(t => new ChallengeTrackRef(t.Position, t.TrackId)).ToList() })
            .ToListAsync(ct);
        return rows.Select(r => new ChallengeListRow(r.Id, r.Date, r.Tracks)).ToList();
    }

    public async Task<IReadOnlyList<DateOnly>> ListChallengeDatesAsync(CancellationToken ct) =>
        await db.Set<DailyChallenge>().AsNoTracking().OrderByDescending(c => c.Date).Select(c => c.Date).ToListAsync(ct);

    public async Task<IReadOnlyDictionary<DateOnly, DateTimeOffset>> GetSnapshotDatesAsync(CancellationToken ct) =>
        await (from c in db.Set<DailyChallenge>().AsNoTracking()
               join s in db.Set<DayStatsSnapshot>().AsNoTracking() on c.Id equals s.ChallengeId
               select new { c.Date, s.ComputedAt })
            .ToDictionaryAsync(r => r.Date, r => r.ComputedAt, ct);

    public async Task<int?> FindChallengeIdAsync(DateOnly day, CancellationToken ct) =>
        await db.Set<DailyChallenge>().AsNoTracking().Where(c => c.Date == day).Select(c => (int?)c.Id).FirstOrDefaultAsync(ct);

    public Task<int> CountFirstTimePlayersAsync(int challengeId, CancellationToken ct) =>
        FirstTimeSessions(challengeId).CountAsync(ct);

    public Task<int> CountFirstTimeFinishersAsync(int challengeId, CancellationToken ct) =>
        FirstTimeSessions(challengeId).CountAsync(s => s.Status == SessionStatus.Completed, ct);

    /// <summary>Les parties de ce défi qui sont la toute première de leur joueur (aucune partie sur un défi d'une date antérieure).</summary>
    private IQueryable<DailySession> FirstTimeSessions(int challengeId)
    {
        var challenges = db.Set<DailyChallenge>().AsNoTracking();
        var sessions = db.Set<DailySession>().AsNoTracking();
        return from s in sessions
               join c in challenges on s.ChallengeId equals c.Id
               where s.ChallengeId == challengeId
               where !(from earlier in sessions
                       join ec in challenges on earlier.ChallengeId equals ec.Id
                       where earlier.PlayerId == s.PlayerId && ec.Date < c.Date
                       select earlier.Id).Any()
               select s;
    }

    public async Task<NextDayReturn> GetNextDayReturnAsync(DateOnly first, DateOnly last, CancellationToken ct)
    {
        var challenges = db.Set<DailyChallenge>().AsNoTracking();
        var sessions = db.Set<DailySession>().AsNoTracking();
        var played = from s in sessions
                     join c in challenges on s.ChallengeId equals c.Id
                     where c.Date >= first && c.Date <= last
                     select new
                     {
                         Returned = (from next in sessions
                                     join nc in challenges on next.ChallengeId equals nc.Id
                                     where next.PlayerId == s.PlayerId && nc.Date == c.Date.AddDays(1)
                                     select next.Id).Any(),
                     };
        var counts = await played
            .GroupBy(_ => 1)
            .Select(g => new { Players = g.Count(), Returned = g.Count(x => x.Returned) })
            .FirstOrDefaultAsync(ct);
        return new NextDayReturn(counts?.Players ?? 0, counts?.Returned ?? 0);
    }

    public async Task<IReadOnlyDictionary<DateOnly, int>> GetCompletedCountsByDayAsync(DateOnly since, CancellationToken ct) =>
        await (from s in db.Set<DailySession>().AsNoTracking()
               join c in db.Set<DailyChallenge>().AsNoTracking() on s.ChallengeId equals c.Id
               where c.Date >= since && s.Status == SessionStatus.Completed
               group s by c.Date into g
               select new { Date = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.Date, x => x.Count, ct);

    public async Task<IReadOnlyDictionary<Guid, int>> GetCompletedCountsByPlayerAsync(IReadOnlyCollection<Guid> playerIds, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(playerIds);
        if (playerIds.Count == 0)
            return new Dictionary<Guid, int>();

        var ids = playerIds.Distinct().ToList();
        return await db.Set<DailySession>().AsNoTracking()
            .Where(s => s.Status == SessionStatus.Completed && ids.Contains(s.PlayerId))
            .GroupBy(s => s.PlayerId)
            .Select(g => new { PlayerId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.PlayerId, x => x.Count, ct);
    }

    public async Task<IReadOnlyList<DaySessionCounts>> GetSessionCountsByDayAsync(DateOnly since, CancellationToken ct)
    {
        var challenges = db.Set<DailyChallenge>().AsNoTracking();
        var sessions = db.Set<DailySession>().AsNoTracking();
        var rows = await (from s in sessions
                          join c in challenges on s.ChallengeId equals c.Id
                          where c.Date >= since
                          select new
                          {
                              c.Date,
                              s.Status,
                              First = !(from earlier in sessions
                                        join ec in challenges on earlier.ChallengeId equals ec.Id
                                        where earlier.PlayerId == s.PlayerId && ec.Date < c.Date
                                        select earlier.Id).Any(),
                          })
            .GroupBy(x => x.Date)
            .Select(g => new
            {
                Date = g.Key,
                Completed = g.Count(x => x.Status == SessionStatus.Completed),
                Abandoned = g.Count(x => x.Status == SessionStatus.Abandoned),
                Expired = g.Count(x => x.Status == SessionStatus.Expired),
                Players = g.Count(),
                First = g.Count(x => x.First),
            })
            .ToListAsync(ct);
        return rows.OrderBy(r => r.Date).Select(r => new DaySessionCounts(r.Date, r.Completed, r.Abandoned, r.Expired, r.Players, r.First)).ToList();
    }

    public async Task<IReadOnlyList<DayScore>> GetCompletedScoresSinceAsync(DateOnly since, CancellationToken ct) =>
        await (from s in db.Set<DailySession>().AsNoTracking()
               join c in db.Set<DailyChallenge>().AsNoTracking() on s.ChallengeId equals c.Id
               where c.Date >= since && s.Status == SessionStatus.Completed
               select new DayScore(c.Date, s.TotalScore))
            .ToListAsync(ct);

    public async Task<int> CountPlayersSinceAsync(DateOnly since, CancellationToken ct) =>
        await (from s in db.Set<DailySession>().AsNoTracking()
               join c in db.Set<DailyChallenge>().AsNoTracking() on s.ChallengeId equals c.Id
               where c.Date >= since
               select s.PlayerId)
            .Distinct()
            .CountAsync(ct);

    public async Task<AnswerTotals> GetAnswerTotalsSinceAsync(DateOnly since, CancellationToken ct)
    {
        var answers = from a in db.Set<SessionAnswer>().AsNoTracking()
                      join s in db.Set<DailySession>().AsNoTracking() on a.SessionId equals s.Id
                      join c in db.Set<DailyChallenge>().AsNoTracking() on s.ChallengeId equals c.Id
                      where c.Date >= since
                      select a;
        var totals = await answers
            .GroupBy(_ => 1)
            .Select(g => new
            {
                Total = g.Count(),
                ArtistFound = g.Count(a => a.ArtistCorrect),
                TitleFound = g.Count(a => a.TitleCorrect),
            })
            .SingleOrDefaultAsync(ct);
        var byListened = await answers
            .GroupBy(a => a.ListenedSeconds)
            .Select(g => new { Seconds = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.Seconds, x => x.Count, ct);
        return new AnswerTotals(totals?.Total ?? 0, totals?.ArtistFound ?? 0, totals?.TitleFound ?? 0, byListened);
    }

    public async Task<IReadOnlyDictionary<Guid, IReadOnlyList<DateOnly>>> GetPlayedDatesAsync(
        IReadOnlyCollection<Guid> playerIds, DateOnly first, DateOnly last, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(playerIds);
        if (playerIds.Count == 0)
            return new Dictionary<Guid, IReadOnlyList<DateOnly>>();

        var ids = playerIds.Distinct().ToList();
        var rows = await (from s in db.Set<DailySession>().AsNoTracking()
                          join c in db.Set<DailyChallenge>().AsNoTracking() on s.ChallengeId equals c.Id
                          where c.Date >= first && c.Date <= last && ids.Contains(s.PlayerId)
                          select new { s.PlayerId, c.Date })
            .ToListAsync(ct);
        return rows
            .GroupBy(r => r.PlayerId)
            .ToDictionary(g => g.Key, g => (IReadOnlyList<DateOnly>)g.Select(r => r.Date).ToList());
    }

    public async Task<int?> GetBestScoreAsync(Guid playerId, CancellationToken ct) =>
        await db.Set<DailySession>().AsNoTracking()
            .Where(s => s.PlayerId == playerId && s.Status == SessionStatus.Completed)
            .MaxAsync(s => (int?)s.TotalScore, ct);

    public async Task<IReadOnlyDictionary<Guid, StreakRow>> GetStreaksAsync(IReadOnlyCollection<Guid> playerIds, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(playerIds);
        if (playerIds.Count == 0)
            return new Dictionary<Guid, StreakRow>();

        var ids = playerIds.Distinct().ToList();
        return await db.Set<DailyStreak>().AsNoTracking()
            .Where(s => ids.Contains(s.PlayerId))
            .Select(s => new { s.PlayerId, Row = new StreakRow(s.CurrentStreak, s.LastPlayedDate, s.Freezes) })
            .ToDictionaryAsync(x => x.PlayerId, x => x.Row, ct);
    }

    public async Task<IReadOnlyList<PlayerHistoryRow>> GetPlayerHistoryAsync(Guid playerId, DateOnly since, CancellationToken ct) =>
        await (from s in db.Set<DailySession>().AsNoTracking()
               join c in db.Set<DailyChallenge>().AsNoTracking() on s.ChallengeId equals c.Id
               where s.PlayerId == playerId && c.Date >= since
               orderby c.Date descending
               select new PlayerHistoryRow(c.Date, s.Status, s.TotalScore, s.FreezesUsed, s.FreezeEarned))
            .ToListAsync(ct);

    public async Task<AnswerSpeedHistory> GetAnswerSpeedHistoryAsync(DateOnly since, DateOnly before, CancellationToken ct)
    {
        var answers = from a in db.Set<SessionAnswer>().AsNoTracking()
                      join s in db.Set<DailySession>().AsNoTracking() on a.SessionId equals s.Id
                      join c in db.Set<DailyChallenge>().AsNoTracking() on s.ChallengeId equals c.Id
                      where s.Status == SessionStatus.Completed && c.Date >= since && c.Date < before
                      select a;

        var total = await answers.CountAsync(ct);
        var found = (await answers
                .Where(a => a.ArtistCorrect || a.TitleCorrect)
                .GroupBy(a => a.ListenedSeconds)
                .Select(g => new { Seconds = g.Key, Count = g.Count() })
                .ToListAsync(ct))
            .ToDictionary(x => x.Seconds, x => x.Count);
        return new AnswerSpeedHistory(total, found);
    }
}
