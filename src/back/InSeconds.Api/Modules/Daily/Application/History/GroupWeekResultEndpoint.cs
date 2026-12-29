using InSeconds.Api.Infrastructure.Time;
using InSeconds.Api.Modules.Daily.Domain;
using InSeconds.Api.Modules.Players.Contracts;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Daily.Application;

/// <summary>Les résultats de ses groupes sur la semaine passée.</summary>
/// <param name="WeekStart">Le lundi de cette semaine : le navigateur s'en sert pour savoir ce qu'il a déjà lu.</param>
/// <param name="Groups">Une ligne par groupe classé, vide sans groupe (ou sans avoir joué).</param>
public sealed record GroupWeekResponse(DateOnly WeekStart, IReadOnlyList<GroupWeekLine> Groups);

public static class GetGroupWeekEndpoint
{
    /// <summary>
    /// <c>GET /api/daily/group-week</c> : le rang du joueur de la requête dans chacun de ses groupes la semaine passée, et qui a gagné
    /// (la nouvelle de la cloche). 401.
    /// </summary>
    [Authorize]
    [WolverineGet("/api/daily/group-week", OperationId = "getGroupWeek")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    public static async Task<GroupWeekResponse> Get(
        ICurrentPlayer current, GroupWeekResults results, IGameCalendar calendar, CancellationToken ct)
    {
        var playerId = current.PlayerId!.Value;
        var lines = (await results.GetAsync([playerId], ct)).GetValueOrDefault(playerId) ?? [];
        return new GroupWeekResponse(WeekReview.StartOfLastWeek(calendar.Today), lines);
    }
}
