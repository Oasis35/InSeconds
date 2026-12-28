using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Daily.Application;
using InSeconds.Api.Modules.Daily.Domain;
using InSeconds.Api.Modules.Players.Contracts;
using Microsoft.EntityFrameworkCore;

namespace InSeconds.Api.Modules.Daily.Persistence;

/// <summary>Les jours joués au Défi du jour : le jour du défi de chaque partie commencée, quel que soit son état (la même règle que l'écran Audience).</summary>
public sealed class DailyActivitySource(InSecondsDbContext db) : IPlayerActivitySource
{
    public string Mode => "daily";

    public int? KeptDays => null;

    public bool CountsEveryArrival => true;

    public Task<DateOnly?> FindFirstDayAsync(CancellationToken ct) => db.Set<DailyChallenge>().MinAsync(c => (DateOnly?)c.Date, ct);

    public async Task<IReadOnlyList<PlayerActiveDay>> ListActiveDaysAsync(DateOnly first, DateOnly last, CancellationToken ct) =>
        await Played().Where(p => p.Day >= first && p.Day <= last).Select(p => new PlayerActiveDay(p.PlayerId, p.Day)).ToListAsync(ct);

    public async Task<IReadOnlyCollection<Guid>> ListPlayersBeforeAsync(IReadOnlyCollection<Guid> players, DateOnly day, CancellationToken ct) =>
        await Played().Where(p => p.Day < day && players.Contains(p.PlayerId)).Select(p => p.PlayerId).Distinct().ToListAsync(ct);

    /// <summary>Un jour figé garde les parties de sa photo (une par joueur) : l'effacement d'un joueur ne la change pas.</summary>
    public async Task<int> CountPlayersAsync(DateOnly day, CancellationToken ct)
    {
        var payload = await (from s in db.Set<DayStatsSnapshot>().AsNoTracking()
                             join c in db.Set<DailyChallenge>().AsNoTracking() on s.ChallengeId equals c.Id
                             where c.Date == day
                             select s.Payload).FirstOrDefaultAsync(ct);
        return payload is not null && DayStatsJson.Read(payload) is { } photo
            ? photo.PlayerCount + photo.PendingCount + photo.AbandonedCount + photo.ExpiredCount
            : await Played().Where(p => p.Day == day).Select(p => p.PlayerId).Distinct().CountAsync(ct);
    }

    private IQueryable<Row> Played() =>
        from s in db.Set<DailySession>().AsNoTracking()
        join c in db.Set<DailyChallenge>().AsNoTracking() on s.ChallengeId equals c.Id
        select new Row { PlayerId = s.PlayerId, Day = c.Date };

    private sealed class Row
    {
        public Guid PlayerId { get; init; }

        public DateOnly Day { get; init; }
    }
}
