using InSeconds.Api.Infrastructure.Errors;
using InSeconds.Api.Infrastructure.Time;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Api.Modules.Playlists.Domain;
using Microsoft.AspNetCore.Mvc;
using Wolverine;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Playlists.Application;

/// <param name="Id">L'identifiant de sa fiche dans l'écran Playlists.</param>
/// <param name="Challenges">Ses tirages : leur somme est <see cref="AdminPlayerPlaylistsResponse.Created"/>.</param>
/// <param name="Sessions">Les parties démarrées dessus, par tout le monde.</param>
public sealed record AdminPlayerPlaylist(int Id, string Title, int Challenges, int Sessions);

/// <param name="CreatorPseudo">Le pseudo de celui qui a fait le défi ; vide quand c'est le joueur lui-même, ou qu'il est introuvable.</param>
/// <param name="Status"><c>Completed</c>, <c>Abandoned</c> ou <c>Pending</c> (en cours). <paramref name="Score"/> vide hors <c>Completed</c>.</param>
public sealed record AdminPlayerPlaylistGame(string Title, string? CreatorPseudo, DateTimeOffset StartedAt, string Status, int? Score);

/// <param name="Created">Les défis qu'il a créés et qui existent encore.</param>
/// <param name="Sessions">Ses parties encore gardées.</param>
/// <param name="AtOthers">Celles jouées sur le défi d'un autre.</param>
/// <param name="Playlists">Ses playlists, la dernière tirée d'abord.</param>
/// <param name="Games">Ses parties des 30 derniers jours, la plus récente d'abord.</param>
public sealed record AdminPlayerPlaylistsResponse(
    int Created, int Sessions, int AtOthers, IReadOnlyList<AdminPlayerPlaylist> Playlists, IReadOnlyList<AdminPlayerPlaylistGame> Games);

/// <summary>Le joueur demandé a-t-il un compte ? L'admin ne lit l'activité que d'un compte, jamais d'un invité.</summary>
public sealed record PlaylistsKnownPlayer(bool HasAccount);

public static class GetAdminPlayerPlaylistsEndpoint
{
    /// <summary>Les jours montrés (aujourd'hui compris), comme pour le Défi du jour.</summary>
    public const int HistoryDays = 30;

    public static async Task<PlaylistsKnownPlayer> LoadAsync(Guid playerId, IPlayerDirectory players, CancellationToken ct) =>
        new(await players.HasAccountAsync(playerId, ct));

    public static ProblemDetails Validate(PlaylistsKnownPlayer player) =>
        player.HasAccount ? WolverineContinue.NoProblems : ApiProblem.Of(StatusCodes.Status404NotFound, ErrorCodes.NotFound, "Joueur introuvable.");

    /// <summary>
    /// <c>GET /api/admin/playlists/players/{playerId}</c> : ce qu'un joueur a créé et joué, pour sa page dans l'admin. Jamais le code d'un lien ni une réponse.
    /// 404 pour un invité, un joueur inconnu ou supprimé.
    /// </summary>
    [WolverineGet("/api/admin/playlists/players/{playerId}", OperationId = "getAdminPlayerPlaylists")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public static async Task<AdminPlayerPlaylistsResponse> Get(
        Guid playerId, IPlayerPlaylistsQueries queries, IPlayerDirectory players, IGameCalendar calendar, CancellationToken ct)
    {
        var since = new DateTimeOffset(calendar.Today.AddDays(-(HistoryDays - 1)), TimeOnly.MinValue, TimeSpan.Zero);
        var found = await queries.GetAsync(playerId, since, ct);
        var pseudos = await players.GetPseudosAsync([.. found.Recent.Select(g => g.CreatorId).Where(id => id != playerId).Distinct()], ct);
        return new AdminPlayerPlaylistsResponse(
            found.Created.Sum(p => p.Challenges), found.Sessions, found.AtOthers,
            [.. found.Created.Select(p => new AdminPlayerPlaylist(p.ChallengeId, p.Title, p.Challenges, p.Sessions))],
            [.. found.Recent.Select(g => new AdminPlayerPlaylistGame(
                g.Title, pseudos.GetValueOrDefault(g.CreatorId), g.StartedAt, g.Status.ToString(), g.Status == PlayStatus.Completed ? g.Score : null))]);
    }
}
