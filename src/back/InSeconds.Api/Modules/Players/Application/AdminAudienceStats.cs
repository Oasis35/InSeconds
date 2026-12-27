using InSeconds.Api.Infrastructure.Errors;
using InSeconds.Api.Infrastructure.Time;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Api.Modules.Players.Domain;
using Microsoft.AspNetCore.Mvc;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Players.Application;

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
/// <param name="Previous">Ceux de la période d'avant, de même durée ; vide si le jeu n'existait pas encore à son début, ou si ses parties sont déjà purgées.</param>
/// <param name="Weeks">Les joueurs par semaine, de la plus ancienne à la plus récente (4 semaines au moins, 12 sur 90 jours).</param>
/// <param name="Sources">Les arrivés de la période par groupe de sources, le plus nombreux d'abord, puis <c>other</c> et <c>unknown</c> (sans source notée).</param>
public sealed record StatsResponse(
    int Days, StatsFiguresResponse Current, StatsFiguresResponse? Previous, IReadOnlyList<StatsWeekResponse> Weeks, IReadOnlyList<StatsCohortResponse> Sources);

/// <summary>Codes d'erreur de la page Audience. Ne jamais renommer un code publié.</summary>
public static class AudienceErrorCodes
{
    /// <summary>Une période de statistiques qui n'est ni de 7, ni de 30, ni de 90 jours.</summary>
    public const string InvalidPeriod = "admin.invalid_period";

    /// <summary>Un mode qui n'existe pas.</summary>
    public const string InvalidMode = "admin.invalid_mode";
}

public static class GetAudienceStatsEndpoint
{
    public static readonly IReadOnlyList<int> Periods = [7, 30, 90];

    public static ProblemDetails Validate([FromQuery] int? days, [FromQuery] string? mode, PlayerActivity activity)
    {
        if (days is not null && !Periods.Contains(days.Value))
            return ApiProblem.Of(StatusCodes.Status400BadRequest, AudienceErrorCodes.InvalidPeriod, "La période doit être de 7, 30 ou 90 jours.");
        return string.IsNullOrEmpty(mode) || activity.Modes.Contains(mode)
            ? WolverineContinue.NoProblems
            : ApiProblem.Of(StatusCodes.Status400BadRequest, AudienceErrorCodes.InvalidMode, "Ce mode n'existe pas.");
    }

    /// <summary>
    /// <c>GET /api/admin/players/audience/stats?days=30&amp;mode=daily</c> : la page Audience de l'admin, tous modes réunis sans <c>mode</c>. Combien de joueurs
    /// viennent et reviennent, par semaine, et d'où arrivent les nouveaux. Tout est lu en direct et rendu en comptes : jamais un joueur. Les joueurs effacés n'y
    /// figurent pas.
    /// </summary>
    [WolverineGet("/api/admin/players/audience/stats", OperationId = "getAudienceStats")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    public static async Task<StatsResponse> Get(
        [FromQuery] int? days, [FromQuery] string? mode, PlayerActivity activity, IPlayerDirectory players, IGameCalendar calendar, CancellationToken ct)
    {
        var period = days ?? 30;
        var today = calendar.Today;
        var from = AudienceReport.ReadFrom(period, today);
        var yesterday = today.AddDays(-1);

        var plays = await activity.ReadPlaysAsync(string.IsNullOrEmpty(mode) ? null : mode, from, yesterday, ct);
        var arrivals = await players.ListArrivalsAsync(from, yesterday, ct);
        if (!plays.EveryArrival)
        {
            var played = plays.Days.Select(p => (p.PlayerId, p.Date)).ToHashSet();
            arrivals = arrivals.Where(a => played.Contains((a.PlayerId, a.Day))).ToList();
        }

        var report = AudienceReport.Build(period, today, plays.Launch, plays.KeptDays, plays.Days, arrivals);

        return new StatsResponse(
            period, ToResponse(report.Current), report.Previous is { } previous ? ToResponse(previous) : null,
            report.Weeks.Select(w => new StatsWeekResponse(w.Start, w.Regulars, w.Others, w.Newcomers)).ToList(),
            report.Sources.Select(r => new StatsCohortResponse(r.Key, r.New, r.Day1Eligible, r.Day1Returned, r.Day7Eligible, r.Day7Returned)).ToList());
    }

    private static StatsFiguresResponse ToResponse(AudienceFigures f) => new(f.PlayersPerDay, f.Regulars, f.Stayed.Returned, f.Stayed.Eligible);
}
