using Microsoft.AspNetCore.Authentication;

namespace InSeconds.Api.Modules.Players.Auth;

/// <summary>Pose ou retire le cookie d'un appareil (création d'invité, reprise d'un ancien cookie, connexion, déconnexion).</summary>
public interface IPlayerSignIn
{
    /// <param name="permissions">Les droits connus du joueur pour la suite de cette requête ; vide quand la route qui connecte n'en a pas
    /// besoin : la validation du cookie les relit en base à la requête suivante.</param>
    Task SignInAsync(Guid playerId, int deviceSessionId, bool isAdmin, IReadOnlyList<string> permissions);

    /// <summary>Supprime le cookie ; la suite de la requête est anonyme. La session se révoque à part.</summary>
    Task SignOutAsync();
}

public sealed class PlayerSignIn(IHttpContextAccessor accessor) : IPlayerSignIn
{
    public async Task SignInAsync(Guid playerId, int deviceSessionId, bool isAdmin, IReadOnlyList<string> permissions)
    {
        var httpContext = accessor.HttpContext
            ?? throw new InvalidOperationException("Pas de requête HTTP en cours pour poser le cookie.");
        // Le ticket ne porte que le joueur et son appareil : le rôle, relu en base à chaque requête, n'y
        // est jamais écrit. Persistant : le cookie survit à la fermeture du navigateur, 90 jours glissants.
        await httpContext.SignInAsync(
            AuthSetup.Scheme,
            PlayerClaims.Create(playerId, deviceSessionId, isAdmin: false, permissions: []),
            new AuthenticationProperties { IsPersistent = true });
        // La suite de la requête voit déjà ce joueur, rôle compris.
        httpContext.User = PlayerClaims.Create(playerId, deviceSessionId, isAdmin, permissions);
    }

    public async Task SignOutAsync()
    {
        var httpContext = accessor.HttpContext
            ?? throw new InvalidOperationException("Pas de requête HTTP en cours pour retirer le cookie.");
        await httpContext.SignOutAsync(AuthSetup.Scheme);
        httpContext.User = new System.Security.Claims.ClaimsPrincipal(new System.Security.Claims.ClaimsIdentity());
    }
}
