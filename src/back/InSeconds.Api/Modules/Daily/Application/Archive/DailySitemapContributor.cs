using InSeconds.Api.Infrastructure.Seo;
using InSeconds.Api.Infrastructure.Time;

namespace InSeconds.Api.Modules.Daily.Application;

/// <summary>
/// Les jours passés publiés, du plus récent au plus ancien, un par ligne du plan du site. <c>lastmod</c> d'un jour : la date de calcul de sa
/// photo figée (<c>daily-close-day</c> à 0 h 05 le lendemain, ou un recalcul de l'admin), aujourd'hui tant qu'il est calculé en direct.
/// </summary>
public sealed class DailySitemapContributor(IDailyStatsQueries stats, IGameCalendar calendar) : ISitemapContributor
{
    public async Task<IReadOnlyList<SitemapEntry>> GetEntriesAsync(CancellationToken ct)
    {
        var published = await ChallengeArchive.PublishedDatesAsync(stats, calendar, ct);
        var frozenAt = await stats.GetSnapshotDatesAsync(ct);
        return published
            .Select(d => new SitemapEntry(
                "/history/daily/" + d.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture),
                frozenAt.TryGetValue(d, out var computedAt) ? DateOnly.FromDateTime(computedAt.UtcDateTime) : calendar.Today))
            .ToList();
    }
}
