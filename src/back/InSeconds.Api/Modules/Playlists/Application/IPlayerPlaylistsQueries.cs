using InSeconds.Api.Modules.Playlists.Domain;

namespace InSeconds.Api.Modules.Playlists.Application;

/// <summary>Une playlist déposée par un joueur, avec ce que ses défis ont donné.</summary>
/// <param name="ChallengeId">Son défi le plus récent : l'identifiant de sa fiche dans l'écran Playlists.</param>
/// <param name="Challenges">Ses tirages.</param>
/// <param name="Sessions">Les parties démarrées sur tous ses défis, par tout le monde.</param>
public sealed record PlayerCreatedPlaylist(int ChallengeId, string Title, int Challenges, int Sessions);

/// <summary>Une partie d'un joueur sur un défi, le sien ou celui d'un autre.</summary>
public sealed record PlayerPlaylistGame(string Title, Guid CreatorId, DateTimeOffset StartedAt, PlayStatus Status, int Score);

/// <param name="Created">Ses playlists, la dernière tirée d'abord.</param>
/// <param name="Sessions">Toutes ses parties encore gardées.</param>
/// <param name="AtOthers">Celles jouées sur le défi d'un autre joueur.</param>
/// <param name="Recent">Ses parties de la période demandée, la plus récente d'abord.</param>
public sealed record PlayerPlaylists(IReadOnlyList<PlayerCreatedPlaylist> Created, int Sessions, int AtOthers, IReadOnlyList<PlayerPlaylistGame> Recent);

/// <summary>Ce qu'un joueur a fait des défis sur playlist, pour sa page dans l'admin. Lecture seule.</summary>
public interface IPlayerPlaylistsQueries
{
    Task<PlayerPlaylists> GetAsync(Guid playerId, DateTimeOffset since, CancellationToken ct);
}
