using InSeconds.Api.Infrastructure.Seo;
using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.Infrastructure.RateLimiting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Playlists.Application;

public static class GetPlaylistShareTitleEndpoint
{
    public static Task<Challenge?> LoadAsync(string code, IChallengeStore store, CancellationToken ct) => GetPlaylistChallengeEndpoint.LoadAsync(code, store, ct);

    public static ProblemDetails Validate(Challenge? challenge) => GetPlaylistChallengeEndpoint.Validate(challenge);

    /// <summary>
    /// <c>GET /api/playlists/{code}/share-title</c> : le titre de l'aperçu du lien (« Années 2000 : tu les reconnais ? »), en balises, lu par nginx quand il
    /// sert la page. Vide pour un titre masqué par l'admin ou réservé, 404 pour un code inconnu : la page garde son titre fixe.
    /// </summary>
    [WolverineGet("/api/playlists/{code}/share-title", OperationId = "getPlaylistShareTitle")]
    [EnableRateLimiting(RateLimitPolicies.PlaylistsPlay)]
    [ExcludeFromDescription]
    public static async Task<string> Get([NotBody] Challenge challenge, IPlaylistTitleMasks masks, CancellationToken ct)
    {
        var shown = await ShownPlaylist.OfAsync(challenge, masks, ct);
        return shown.Title == Challenge.GenericTitle ? ShareTitle.None : ShareTitle.Tags($"{shown.Title} : tu les reconnais ?");
    }
}
