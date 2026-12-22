using InSeconds.Api.Infrastructure.Errors;
using InSeconds.Api.Infrastructure.Time;
using InSeconds.Api.Modules.Daily.Domain;
using InSeconds.Api.Modules.Players.Contracts;
using Microsoft.AspNetCore.Mvc;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Daily.Application;

/// <summary>Un groupe d'arrivés et leur retour (<see cref="CohortRow"/>) : <c>Key</c> est un groupe de <see cref="ArrivalSources"/>.</summary>
public sealed record StatsCohortResponse(string Key, int New, int Day1Eligible, int Day1Returned, int Day7Eligible, int Day7Returned);

/// <summary>Les trois chiffres d'une période (<see cref="AudienceFigures"/>).</summary>
/// <param name="PlayersPerDay">Les joueurs par jour, en moyenne, à une décimale.</param>
/// <param name="Regulars">Les habitués : au moins 4 jours joués sur les 7 derniers de la période.</param>
/// <param name="Stayed">Les nouveaux qui ont rejoué une semaine après leur arrivée.</param>
/// <param name="StayedEligible">Les nouveaux dont ce septième jour tombe dans la période.</param>
public sealed record StatsFiguresResponse(double PlayersPerDay, int Regulars, int Stayed, int StayedEligible);

/// <summary>Sept jours pleins à partir de <c>Start</c> : chaque joueur compte une fois.</summary>
public sealed record StatsWeekResponse(DateOnly Start, int Regulars, int Others, int Newcomers);

/// <param name="Days">La période demandée : les 7, 30 ou 90 derniers jours terminés (aujourd'hui n'y est pas).</param>
/// <param name="Current">Les chiffres de la période.</param>
/// <param name="Previous">Ceux de la période d'avant, de même durée ; vide si le jeu n'existait pas encore à son début.</param>
/// <param name="Weeks">Les joueurs par semaine, de la plus ancienne à la plus récente (4 semaines au moins, 12 sur 90 jours).</param>
/// <param name="Sources">Les arrivés de la période par groupe de sources, le plus nombreux d'abord, puis <c>other</c> et <c>unknown</c> (sans source notée).</param>
public sealed record StatsResponse(
    int Days, StatsFiguresResponse Current, StatsFiguresResponse? Previous, IReadOnlyList<StatsWeekResponse> Weeks, IReadOnlyList<StatsCohortResponse> Sources);

public static class GetStatsEndpoint
{
    public static readonly IReadOnlyList<int> Periods = [7, 30, 90];

    public static ProblemDetails Validate([FromQuery] int? days) =>
        days is null || Periods.Contains(days.Value)
            ? WolverineContinue.NoProblems
            : ApiProblem.Of(StatusCodes.Status400BadRequest, DailyAdminErrorCodes.InvalidPeriod, "La période doit être de 7, 30 ou 90 jours.");

    /// <summary>
    /// <c>GET /api/admin/daily/stats?days=30</c> : la page Audience de l'admin. Combien de joueurs viennent et reviennent, par semaine, et d'où
    /// arrivent les nouveaux. Tout est lu en direct et rendu en comptes : jamais un joueur. Les joueurs effacés n'y figurent pas.
    /// </summary>
    [WolverineGet("/api/admin/daily/stats", OperationId = "getStats")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    public static async Task<StatsResponse> Get(
        [FromQuery] int? days, IDailyStatsQueries stats, IDailyHistoryQueries history, IPlayerDirectory players, IGameCalendar calendar, CancellationToken ct)
    {
        var period = days ?? 30;
        var today = calendar.Today;
        var from = AudienceReport.ReadFrom(period, today);
        var yesterday = today.AddDays(-1);

        var report = AudienceReport.Build(
            period, today, await history.GetFirstChallengeDateAsync(ct),
            await stats.ListPlayedDaysAsync(from, yesterday, ct), await players.ListArrivalsAsync(from, yesterday, ct));

        return new StatsResponse(
            period, ToResponse(report.Current), report.Previous is { } previous ? ToResponse(previous) : null,
            report.Weeks.Select(w => new StatsWeekResponse(w.Start, w.Regulars, w.Others, w.Newcomers)).ToList(),
            report.Sources.Select(r => new StatsCohortResponse(r.Key, r.New, r.Day1Eligible, r.Day1Returned, r.Day7Eligible, r.Day7Returned)).ToList());
    }

    private static StatsFiguresResponse ToResponse(AudienceFigures f) => new(f.PlayersPerDay, f.Regulars, f.Stayed.Returned, f.Stayed.Eligible);
}
