using System.Globalization;
using InSeconds.Api.Infrastructure.Time;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Api.Modules.Players.Domain;
using Microsoft.AspNetCore.Mvc;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Players.Application;

/// <summary>Les joueurs non supprimés : invités, comptes, et ceux vus récemment (invités compris).</summary>
public sealed record PlayerBreakdownResponse(int TotalGuests, int TotalRegistered, int ActiveLast7Days, int ActiveLast30Days);

/// <summary>Les joueurs arrivés par une source (<c>instagram</c>, <c>share</c>, <c>direct</c>, un domaine, <c>other</c>).</summary>
public sealed record ArrivalResponse(string Source, int Count);

/// <param name="Mode">Le nom du mode : <c>daily</c>, <c>playlists</c>, <c>live</c>.</param>
public sealed record ModePlayersResponse(string Mode, int Players);

/// <param name="Players">Les joueurs différents du jour, tous modes : chacun compte une fois.</param>
/// <param name="Modes">Ceux de chaque mode ; ils ne s'additionnent pas.</param>
public sealed record DayPlayersResponse(int Players, IReadOnlyList<ModePlayersResponse> Modes);

/// <param name="Breakdown">Invités, comptes et joueurs actifs d'aujourd'hui.</param>
/// <param name="Arrivals">Joueurs créés les 30 derniers jours (aujourd'hui compris), par source d'arrivée, la plus fréquente d'abord.</param>
/// <param name="AccountsCreatedOnDay">Comptes créés le jour demandé (jour UTC) et toujours présents.</param>
/// <param name="DayArrivals">Joueurs créés le jour demandé (jour UTC), par source d'arrivée, la plus fréquente d'abord.</param>
/// <param name="DayPlayers">Qui a joué le jour demandé, tous modes et par mode.</param>
public sealed record AdminAudienceResponse(
    PlayerBreakdownResponse Breakdown, IReadOnlyList<ArrivalResponse> Arrivals, int AccountsCreatedOnDay, IReadOnlyList<ArrivalResponse> DayArrivals, DayPlayersResponse DayPlayers);

public static class GetAudienceEndpoint
{
    public const int ArrivalDays = 30;

    public static ProblemDetails Validate([FromQuery] string? date) =>
        string.IsNullOrWhiteSpace(date) || DateOnly.TryParseExact(date, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _)
            ? WolverineContinue.NoProblems
            : PlayersProblems.InvalidDate();

    /// <summary>
    /// <c>GET /api/admin/players/audience?date=aaaa-mm-jj</c> : l'audience, qui ne dépend d'aucun mode : invités, inscrits, actifs sur 7 et 30
    /// jours, sources d'arrivée des 30 derniers jours et du jour demandé (aujourd'hui par défaut), comptes créés et joueurs de ce jour-là, tous modes et par mode. Des
    /// comptes, jamais un joueur. Tout est lu en direct, sans les joueurs effacés, sauf <see cref="AdminAudienceResponse.DayPlayers"/> : un jour que la nuit a compté garde son chiffre. Le tableau de bord de l'admin l'assemble avec
    /// l'activité de chaque mode (<c>/api/admin/daily/dashboard</c>).
    /// </summary>
    [WolverineGet("/api/admin/players/audience", OperationId = "getAudience")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    public static async Task<AdminAudienceResponse> Get([FromQuery] string? date, IPlayerDirectory players, PlayerActivity activity, IDayActivityStore dayActivity, IGameCalendar calendar, CancellationToken ct)
    {
        var today = calendar.Today;
        var selected = string.IsNullOrWhiteSpace(date) ? today : DateOnly.ParseExact(date, "yyyy-MM-dd", CultureInfo.InvariantCulture);

        var breakdown = await players.GetBreakdownAsync(calendar.Now, ct);
        var arrivals = await players.CountArrivalsBySourceAsync(today.AddDays(-(ArrivalDays - 1)), today, ct);
        var accounts = await players.CountAccountsCreatedOnAsync(selected, ct);
        var dayArrivals = await players.CountArrivalsBySourceAsync(selected, selected, ct);
        return new AdminAudienceResponse(
            new PlayerBreakdownResponse(breakdown.Guests, breakdown.Registered, breakdown.ActiveLast7Days, breakdown.ActiveLast30Days),
            ToResponse(arrivals), accounts, ToResponse(dayArrivals),
            await activity.CountDayAsync(selected, dayActivity, ct));
    }

    private static List<ArrivalResponse> ToResponse(IReadOnlyList<ArrivalCount> arrivals) =>
        arrivals.Select(a => new ArrivalResponse(a.Source, a.Count)).ToList();
}
