using InSeconds.Api.Infrastructure.Errors;
using InSeconds.Api.Infrastructure.Time;
using InSeconds.Api.Modules.Daily.Domain;
using InSeconds.Api.Modules.Players.Contracts;
using Microsoft.AspNetCore.Mvc;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Daily.Application;

/// <summary>Ce que le défi du jour sait d'un compte : ses parties et sa série. L'identité (pseudo, email, rôle) vient de Players.</summary>
/// <param name="GamesPlayed">Parties terminées.</param>
/// <param name="CurrentStreak">Série **effective** (0 si cassée), pas la valeur stockée qui reste figée tant que le joueur ne rejoue pas.</param>
/// <param name="StreakFreezes">Gels en stock, déduction faite de ceux déjà engagés sur les jours manqués d'une série protégée.</param>
/// <param name="StreakProtected">Des jours manqués sont couverts par les gels.</param>
public sealed record AdminPlayerDailyStats(Guid PlayerId, int GamesPlayed, int CurrentStreak, int StreakFreezes, bool StreakProtected);

/// <param name="NextDayReturnRate">
/// Part des joueurs d'un jour (invités compris) qui ont aussi joué le lendemain, en %, cumulée sur les 30 jours dont le défi du lendemain
/// n'est plus jouable (de J-31 à J-2 : le défi d'hier est fini, aucune fenêtre de grâce, piège 18) ; vide si personne n'a joué sur la période.
/// </param>
public sealed record AdminPlayersDailyStatsResponse(IReadOnlyList<AdminPlayerDailyStats> Players, double? NextDayReturnRate);

public static class ListPlayerDailyStatsEndpoint
{
    /// <summary>Les jours dont on regarde le lendemain pour <see cref="AdminPlayersDailyStatsResponse.NextDayReturnRate"/>.</summary>
    public const int ReturnDays = 30;

    /// <summary>
    /// <c>GET /api/admin/daily/players/stats</c> : les parties et la série de chaque compte inscrit (les mêmes comptes que
    /// <c>GET /api/admin/players</c> de Players, que le front assemble par identifiant). Daily ne lit de Players que les identifiants, par son contrat.
    /// La série est celle d'**aujourd'hui** (<see cref="DailyStreak.Compute"/>).
    /// </summary>
    [WolverineGet("/api/admin/daily/players/stats", OperationId = "listPlayerDailyStats")]
    public static async Task<AdminPlayersDailyStatsResponse> Get(
        IPlayerDirectory players, IDailyStatsQueries stats, DailyRules rules, IGameCalendar calendar, CancellationToken ct)
    {
        var ids = (await players.ListAccountsAsync(ct)).Select(a => a.PlayerId).ToList();
        var games = await stats.GetCompletedCountsByPlayerAsync(ids, ct);
        var streaks = await stats.GetStreaksAsync(ids, ct);
        var today = calendar.Today;

        var result = ids.Select(id =>
        {
            var row = streaks.GetValueOrDefault(id);
            var view = row is null
                ? DailyStreak.None(today, isLinked: true, rules.Streak)
                : DailyStreak.Compute(row.CurrentStreak, row.LastPlayedDate, row.Freezes, today, isLinked: true, rules.Streak);
            return new AdminPlayerDailyStats(id, games.GetValueOrDefault(id), view.Streak, view.Freezes, view.Status == StreakStatus.Protected);
        }).ToList();

        var returns = await stats.GetNextDayReturnAsync(today.AddDays(-ReturnDays - 1), today.AddDays(-2), ct);
        double? returnRate = returns.Players == 0 ? null : Math.Round(100.0 * returns.Returned / returns.Players, 1);

        return new AdminPlayersDailyStatsResponse(result, returnRate);
    }
}

/// <summary>
/// Une partie du joueur. <paramref name="Status"/> : <c>Completed</c>, <c>Pending</c> (en cours, aujourd'hui), <c>Abandoned</c> (bouton) ou
/// <c>Expired</c> (en cours sur un jour passé : le joueur n'est jamais revenu). <paramref name="Score"/> vide hors <c>Completed</c>.
/// </summary>
public sealed record AdminPlayerGame(DateOnly Date, string Status, int? Score, int FreezesUsed, bool FreezeEarned);

public sealed record AdminPlayerHistoryResponse(IReadOnlyList<AdminPlayerGame> Games);

/// <summary>Le joueur demandé existe-t-il (non supprimé) ?</summary>
public sealed record KnownPlayer(bool Exists);

public static class GetPlayerHistoryEndpoint
{
    /// <summary>Les jours montrés (aujourd'hui compris).</summary>
    public const int HistoryDays = 30;

    public static async Task<KnownPlayer> LoadAsync(Guid playerId, IPlayerDirectory players, CancellationToken ct) =>
        new(await players.ExistsAsync(playerId, ct));

    public static ProblemDetails Validate(KnownPlayer player) =>
        player.Exists ? WolverineContinue.NoProblems : ApiProblem.Of(StatusCodes.Status404NotFound, ErrorCodes.NotFound, "Joueur introuvable.");

    /// <summary>
    /// <c>GET /api/admin/daily/players/{playerId}/history</c> : les parties des 30 derniers jours,
    /// la plus récente d'abord. Lu à l'ouverture d'une ligne de l'onglet Joueurs. 404 pour un joueur inconnu ou supprimé.
    /// </summary>
    [WolverineGet("/api/admin/daily/players/{playerId}/history", OperationId = "getPlayerHistory")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public static async Task<AdminPlayerHistoryResponse> Get(
        Guid playerId, IDailyStatsQueries stats, IGameCalendar calendar, CancellationToken ct)
    {
        var today = calendar.Today;
        var rows = await stats.GetPlayerHistoryAsync(playerId, today.AddDays(-(HistoryDays - 1)), ct);

        return new AdminPlayerHistoryResponse(rows.Select(r =>
        {
            // Un jour passé n'a plus de partie « en cours » : celle-là n'a jamais été reprise.
            var status = r.Status == SessionStatus.Pending && r.Date < today ? SessionStatus.Expired : r.Status;
            return new AdminPlayerGame(r.Date, status.ToString(), status == SessionStatus.Completed ? r.TotalScore : null, r.FreezesUsed, r.FreezeEarned);
        }).ToList());
    }
}
