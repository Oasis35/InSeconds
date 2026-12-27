using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Daily.Domain;
using InSeconds.Api.Modules.Players.Contracts;
using Microsoft.EntityFrameworkCore;

namespace InSeconds.Api.Modules.Daily.Persistence;

/// <summary>Les jours joués au Défi du jour : le jour du défi de chaque partie commencée, quel que soit son état (la même règle que l'écran Audience).</summary>
public sealed class DailyActivitySource(InSecondsDbContext db) : IPlayerActivitySource
{
    public string Mode => "daily";

    public Task<DateOnly?> FindFirstDayAsync(CancellationToken ct) => Played().MinAsync(p => (DateOnly?)p.Day, ct);

    public async Task<IReadOnlyList<PlayerActiveDay>> ListActiveDaysAsync(DateOnly first, DateOnly last, CancellationToken ct) =>
        await Played().Where(p => p.Day >= first && p.Day <= last).Select(p => new PlayerActiveDay(p.PlayerId, p.Day)).ToListAsync(ct);

    /// <summary>Le Défi garde toutes ses parties : rien n'est compté d'avance.</summary>
    public Task<int> CountPlayersAsync(DateOnly day, CancellationToken ct) => Played().Where(p => p.Day == day).Select(p => p.PlayerId).Distinct().CountAsync(ct);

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
