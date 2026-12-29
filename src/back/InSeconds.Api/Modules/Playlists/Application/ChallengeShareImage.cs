using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.Infrastructure.RateLimiting;
using InSeconds.ShareImages;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Playlists.Application;

/// <summary>L'image prête à partir ; vide si le défi n'existe pas, si sa playlist n'a pas d'image à montrer, ou si Deezer ne la donne pas.</summary>
public sealed record PlaylistShareImageLoad(byte[]? Image);

public static class GetPlaylistShareImageEndpoint
{
    public static async Task<PlaylistShareImageLoad> LoadAsync(string code, IChallengeStore store, IPlaylistTitleMasks masks, IPlaylistCovers covers, CancellationToken ct)
    {
        if (await GetPlaylistChallengeEndpoint.LoadAsync(code, store, ct) is not { } challenge)
            return new(null);
        var cover = await covers.ReadAsync((await ShownPlaylist.OfAsync(challenge, masks, ct)).CoverUrl, ct);
        return new(cover is null ? null : PlaylistShareImage.Compose(cover));
    }

    public static ProblemDetails Validate(PlaylistShareImageLoad load) => load.Image is null ? PlayChallenge.NotFound() : WolverineContinue.NoProblems;

    /// <summary>
    /// <c>GET /api/playlists/{code}/share-image</c> : l'image de l'aperçu du lien, la pochette de la playlist dans le cadre du jeu, fabriquée à chaque demande.
    /// <c>no-store</c> : ni l'API, ni Cloudflare, ni le navigateur n'en gardent de copie (piège 47). 404 sans image à montrer : nginx sert l'image fixe.
    /// </summary>
    [WolverineGet("/api/playlists/{code}/share-image", OperationId = "getPlaylistShareImage")]
    [EnableRateLimiting(RateLimitPolicies.PlaylistsPlay)]
    [ExcludeFromDescription]
    public static async Task Get([NotBody] PlaylistShareImageLoad load, HttpResponse response, CancellationToken ct)
    {
        response.ContentType = PlaylistShareImage.ContentType;
        response.ContentLength = load.Image!.Length;
        response.Headers.CacheControl = "no-store";
        await response.Body.WriteAsync(load.Image, ct);
    }
}
