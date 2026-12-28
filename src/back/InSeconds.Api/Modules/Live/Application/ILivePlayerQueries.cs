using InSeconds.Api.Modules.Live.Domain;

namespace InSeconds.Api.Modules.Live.Application;

/// <summary>Une partie d'un joueur au live : un trajet dont il a écouté ou répondu au moins un morceau.</summary>
/// <param name="Stops">Les morceaux passés, cinq pour une partie finie (<see cref="LiveTrain.StopsPerTrip"/>).</param>
public sealed record PlayerTrip(DateTimeOffset StartedAt, int Score, int Stops);

/// <param name="Record">Son meilleur trajet ; vide sans aucun point.</param>
/// <param name="Trips">Ses parties encore gardées (<see cref="LiveRetention.Answers"/>), la plus récente d'abord.</param>
/// <param name="ActiveDays">Les jours joués (jours UTC) de la période demandée.</param>
public sealed record LivePlayerActivity(int? Record, IReadOnlyList<PlayerTrip> Trips, int ActiveDays);

/// <summary>Ce qu'un joueur a fait au live, pour sa page dans l'admin. Lecture seule.</summary>
public interface ILivePlayerQueries
{
    Task<LivePlayerActivity> GetAsync(Guid playerId, DateTimeOffset activeSince, CancellationToken ct);
}
