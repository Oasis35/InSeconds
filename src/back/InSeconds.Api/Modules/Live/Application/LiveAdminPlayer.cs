using InSeconds.Api.Infrastructure.Errors;
using InSeconds.Api.Infrastructure.Time;
using InSeconds.Api.Modules.Live.Domain;
using InSeconds.Api.Modules.Players.Contracts;
using Microsoft.AspNetCore.Mvc;
using Wolverine;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Live.Application;

/// <param name="Stops">Les morceaux passés, sur <see cref="AdminPlayerLiveResponse.StopsPerTrip"/> : moins, la partie n'est pas allée au bout.</param>
public sealed record AdminPlayerTrip(DateTimeOffset StartedAt, int Score, int Stops);

/// <param name="Trips">Ses parties encore gardées, 90 jours au plus.</param>
/// <param name="Record">Son meilleur trajet, gardé avec son compte ; vide sans aucun point.</param>
/// <param name="ActiveDays">Les jours joués sur les sept derniers, aujourd'hui compris.</param>
/// <param name="Games">Ses parties des 30 derniers jours, la plus récente d'abord.</param>
public sealed record AdminPlayerLiveResponse(int Trips, int? Record, int ActiveDays, int StopsPerTrip, IReadOnlyList<AdminPlayerTrip> Games);

/// <summary>Le joueur demandé a-t-il un compte ? L'admin ne lit l'activité que d'un compte, jamais d'un invité.</summary>
public sealed record LiveKnownPlayer(bool HasAccount);

public static class GetAdminPlayerLiveEndpoint
{
    /// <summary>Les jours montrés (aujourd'hui compris), comme pour le Défi du jour.</summary>
    public const int HistoryDays = 30;

    public const int WeekDays = 7;

    public static async Task<LiveKnownPlayer> LoadAsync(Guid playerId, IPlayerDirectory players, CancellationToken ct) =>
        new(await players.HasAccountAsync(playerId, ct));

    public static ProblemDetails Validate(LiveKnownPlayer player) =>
        player.HasAccount ? WolverineContinue.NoProblems : ApiProblem.Of(StatusCodes.Status404NotFound, ErrorCodes.NotFound, "Joueur introuvable.");

    /// <summary>
    /// <c>GET /api/admin/live/players/{playerId}</c> : ses parties au live, son record et ses jours joués, pour sa page dans l'admin. Ni morceau ni réponse.
    /// Une partie en cours n'y compte que ses morceaux déjà répondus ou manqués. 404 pour un invité, un joueur inconnu ou supprimé.
    /// </summary>
    [WolverineGet("/api/admin/live/players/{playerId}", OperationId = "getAdminPlayerLive")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public static async Task<AdminPlayerLiveResponse> Get(Guid playerId, ILivePlayerQueries queries, IGameCalendar calendar, CancellationToken ct)
    {
        var found = await queries.GetAsync(playerId, FirstOf(calendar.Today, WeekDays), ct);
        var since = FirstOf(calendar.Today, HistoryDays);
        return new AdminPlayerLiveResponse(
            found.Trips.Count, found.Record, found.ActiveDays, LiveTrain.StopsPerTrip,
            [.. found.Trips.Where(t => t.StartedAt >= since).Select(t => new AdminPlayerTrip(t.StartedAt, t.Score, t.Stops))]);
    }

    private static DateTimeOffset FirstOf(DateOnly today, int days) => new(today.AddDays(-(days - 1)), TimeOnly.MinValue, TimeSpan.Zero);
}
