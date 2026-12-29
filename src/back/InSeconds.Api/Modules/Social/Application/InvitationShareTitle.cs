using InSeconds.Api.Infrastructure.Seo;
using InSeconds.Api.Modules.Social.Domain;
using InSeconds.Infrastructure.RateLimiting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Social.Application;

public static class GetInvitationShareTitleEndpoint
{
    public static Task<InvitationView?> LoadAsync(string code, ISocialQueries queries, CancellationToken ct) =>
        GroupInviteCode.Normalize(code) is { } normalized ? queries.FindInvitationAsync(normalized, null, ct) : Task.FromResult<InvitationView?>(null);

    public static ProblemDetails Validate(InvitationView? invitation) => GetInvitationEndpoint.Validate(invitation);

    /// <summary>
    /// <c>GET /api/social/invitations/{code}/share-title</c> : le titre de l'aperçu du lien (« Rejoins « Les copains » »), en balises, lu par nginx quand il
    /// sert la page. Rien de plus que l'invitation elle-même : le nom du groupe, jamais ses membres. Un code inconnu répond 404, et la page garde son titre fixe.
    /// </summary>
    [WolverineGet("/api/social/invitations/{code}/share-title", OperationId = "getInvitationShareTitle")]
    [EnableRateLimiting(RateLimitPolicies.SocialInvitation)]
    [ExcludeFromDescription]
    public static string Get([NotBody] InvitationView invitation) => ShareTitle.Tags($"Rejoins « {invitation.Name} »");
}
