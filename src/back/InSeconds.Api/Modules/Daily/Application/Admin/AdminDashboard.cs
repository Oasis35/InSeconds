using System.Globalization;
using InSeconds.Api.Infrastructure.Errors;
using InSeconds.Api.Infrastructure.Time;
using InSeconds.Api.Modules.Daily.Domain;
using Microsoft.AspNetCore.Mvc;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Daily.Application;

/// <summary>Parties terminées un jour : un point de l'activité des 30 derniers jours.</summary>
public sealed record DailyActivityResponse(DateOnly Date, int PlayerCount);

/// <summary>Les chiffres d'un jour (<see cref="DayKpis"/>).</summary>
/// <param name="NewPlayersCount">Joueurs dont c'est la toute première partie (aucune partie sur un défi plus ancien).</param>
/// <param name="FirstTimeFinishersCount">Parmi les parties terminées, celles des joueurs dont c'est la toute première partie (le reste : des habitués).</param>
public sealed record DayKpisResponse(
    DateOnly Date, int CompletedCount, int AbandonedCount, int ExpiredCount, int PendingCount, int TotalSessions, double CompletionRate, double? MedianScore,
    int NewPlayersCount, int FirstTimeFinishersCount);

/// <param name="DailyActivity">Parties terminées par jour, les 30 derniers jours (aujourd'hui compris), les jours sans partie à 0.</param>
/// <param name="AvailableDates">Les jours qui ont un défi, du plus récent au plus ancien.</param>
/// <param name="SelectedDayKpis">Vide si le jour demandé n'a pas de défi.</param>
public sealed record DashboardResponse(
    IReadOnlyList<DailyActivityResponse> DailyActivity, IReadOnlyList<DateOnly> AvailableDates, DayKpisResponse? SelectedDayKpis);

public static class GetDashboardEndpoint
{
    public const int ActivityDays = 30;

    public static ProblemDetails Validate([FromQuery] string? date) =>
        string.IsNullOrWhiteSpace(date) || DateOnly.TryParseExact(date, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _)
            ? WolverineContinue.NoProblems
            : ApiProblem.Of(StatusCodes.Status400BadRequest, DailyAdminErrorCodes.InvalidDate, "La date doit être au format aaaa-mm-jj.");

    /// <summary>
    /// <c>GET /api/admin/daily/dashboard?date=aaaa-mm-jj</c> : l'activité du jeu du jour des 30 derniers jours, les jours qui ont un défi et les
    /// chiffres du jour demandé (aujourd'hui par défaut). Tout est lu en direct, jamais dans la photo figée : ce sont des comptes, pas le détail d'un
    /// défi. L'audience (invités, inscrits, actifs, sources d'arrivée, comptes créés) vient de Players (<c>GET /api/admin/players/audience</c>) :
    /// l'admin assemble les deux.
    /// </summary>
    [WolverineGet("/api/admin/daily/dashboard", OperationId = "getDashboard")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    public static async Task<DashboardResponse> Get(
        [FromQuery] string? date, IDailyStatsQueries stats, IGameCalendar calendar, CancellationToken ct)
    {
        var today = calendar.Today;
        var selected = string.IsNullOrWhiteSpace(date)
            ? today
            : DateOnly.ParseExact(date, "yyyy-MM-dd", CultureInfo.InvariantCulture);

        var since = today.AddDays(-(ActivityDays - 1));
        var counts = await stats.GetCompletedCountsByDayAsync(since, ct);
        var activity = Enumerable.Range(0, ActivityDays)
            .Select(i => since.AddDays(i))
            .Select(d => new DailyActivityResponse(d, counts.GetValueOrDefault(d)))
            .ToList();

        var dates = await stats.ListChallengeDatesAsync(ct);

        DayKpisResponse? kpis = null;
        if (await stats.FindChallengeIdAsync(selected, ct) is { } challengeId)
        {
            var k = DayKpisCalculator.Build(selected, await stats.GetSessionsAsync(challengeId, ct), isPast: selected < today);
            var newPlayers = await stats.CountFirstTimePlayersAsync(challengeId, ct);
            var firstTimeFinishers = await stats.CountFirstTimeFinishersAsync(challengeId, ct);
            kpis = new DayKpisResponse(
                k.Date, k.CompletedCount, k.AbandonedCount, k.ExpiredCount, k.PendingCount, k.TotalSessions, k.CompletionRate, k.MedianScore, newPlayers,
                firstTimeFinishers);
        }

        return new DashboardResponse(activity, dates, kpis);
    }
}
