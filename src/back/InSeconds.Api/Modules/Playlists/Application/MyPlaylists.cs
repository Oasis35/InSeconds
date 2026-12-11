using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.Infrastructure.RateLimiting;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Playlists.Application;

/// <summary>
/// Une playlist déjà utilisée par ce créateur. <paramref name="Code"/> est celui de son défi le plus récent : c'est lui qu'on tire de nouveau (« Tirer 5 autres »),
/// ce qui crée un nouveau défi sur la même playlist. Rien qui identifie un morceau (piège 31).
/// </summary>
/// <param name="Kind"><c>deezer</c>, <c>spotify</c> ou <c>hand</c> (faite à la main).</param>
public sealed record MyPlaylistResponse(string Code, string Title, string? CoverUrl, string Kind, DateTimeOffset LastActivityAt);

public sealed record MyPlaylistsResponse(IReadOnlyList<MyPlaylistResponse> Playlists);

/// <param name="Allowed">Le joueur a le droit testeur.</param>
public sealed record MyPlaylistsLoaded(bool Allowed, IReadOnlyList<MyPlaylistRow> Rows);

public static class MyPlaylistsEndpoint
{
    public static async Task<MyPlaylistsLoaded> LoadAsync(ICurrentPlayer current, IPlayerPermissions permissions, IChallengeStore store, CancellationToken ct)
    {
        var playerId = current.PlayerId!.Value;
        if (!await permissions.HasAsync(playerId, PlayerPermissionKeys.Tester, ct))
            return new MyPlaylistsLoaded(false, []);
        return new MyPlaylistsLoaded(true, await store.PlaylistsOfCreatorAsync(playerId, ct));
    }

    public static ProblemDetails Validate(MyPlaylistsLoaded loaded) => loaded.Allowed ? WolverineContinue.NoProblems : PlaylistsProblems.NotAllowed();

    /// <summary>
    /// <c>GET /api/playlists/mine</c> : les playlists que ce créateur a déjà mises en défi, une ligne par playlist (titre, image, origine, dernière activité), de la plus
    /// récente à la moins récente, pour les rejouer sans recoller le lien (droit testeur). 403 <c>playlists.not_allowed</c>.
    /// </summary>
    [Authorize]
    [WolverineGet("/api/playlists/mine", OperationId = "getMyPlaylists")]
    [EnableRateLimiting(RateLimitPolicies.PlaylistsWrite)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    public static MyPlaylistsResponse Get([NotBody] MyPlaylistsLoaded loaded) =>
        new([.. loaded.Rows.Select(r => new MyPlaylistResponse(r.Code, r.Title, r.CoverUrl, r.Kind, r.LastActivityAt))]);
}
