using InSeconds.Api.Modules.Live.Domain;

namespace InSeconds.Api.Modules.Live.Application;

/// <summary>Les parties gardées, lues pour les classements de fin de partie.</summary>
public interface ILiveStandingsQueries
{
    /// <summary>La meilleure partie entière de chaque joueur, parmi celles finies depuis ce moment ; un joueur qui n'en a pas est absent.</summary>
    /// <param name="players">Ces joueurs seulement ; <c>null</c> : tous.</param>
    Task<IReadOnlyList<BestTrip>> ListBestTripsAsync(DateTimeOffset since, IReadOnlyCollection<Guid>? players, CancellationToken ct);
}
