using InSeconds.Api.Modules.Playlists.Domain;
using Microsoft.AspNetCore.Mvc;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Playlists.Application;

/// <summary>La playlist d'un défi, par son identifiant dans l'écran de l'admin ; <c>null</c> si le défi n'existe pas.</summary>
public sealed record TitleMaskTarget(long? PlaylistId)
{
    public ProblemDetails Check() => PlaylistId is null ? PlaylistsProblems.ChallengeNotFound() : WolverineContinue.NoProblems;
}

public static class MaskAdminPlaylistTitleEndpoint
{
    public static async Task<TitleMaskTarget> LoadAsync(int id, IPlaylistAdminQueries queries, CancellationToken ct) => new(await queries.PlaylistIdOfAsync(id, ct));

    public static ProblemDetails Validate(TitleMaskTarget target) => target.Check();

    /// <summary>
    /// <c>PUT /api/admin/playlists/{id}/title-mask</c> : cache aux joueurs le titre et l'image de cette playlist (tous ses liens, ses défis de groupe et « Tes playlists », chez tous ses
    /// créateurs) ; ils lisent le titre générique. Le vrai titre reste en base et dans l'admin. 204, déjà masqué compris ; 404 <c>playlists.challenge_not_found</c>.
    /// </summary>
    [WolverinePut("/api/admin/playlists/{id}/title-mask", OperationId = "maskAdminPlaylistTitle")]
    [EmptyResponse]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public static Task Put([NotBody] TitleMaskTarget target, IPlaylistTitleMasks masks, TimeProvider time, CancellationToken ct) =>
        masks.MaskAsync(target.PlaylistId!.Value, time.GetUtcNow(), ct);
}

public static class UnmaskAdminPlaylistTitleEndpoint
{
    public static async Task<TitleMaskTarget> LoadAsync(int id, IPlaylistAdminQueries queries, CancellationToken ct) => new(await queries.PlaylistIdOfAsync(id, ct));

    public static ProblemDetails Validate(TitleMaskTarget target) => target.Check();

    /// <summary><c>DELETE /api/admin/playlists/{id}/title-mask</c> : rend aux joueurs le vrai titre et l'image. 204, pas masqué compris ; 404 <c>playlists.challenge_not_found</c>.</summary>
    [WolverineDelete("/api/admin/playlists/{id}/title-mask", OperationId = "unmaskAdminPlaylistTitle")]
    [EmptyResponse]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public static Task Delete([NotBody] TitleMaskTarget target, IPlaylistTitleMasks masks, CancellationToken ct) => masks.UnmaskAsync(target.PlaylistId!.Value, ct);
}
