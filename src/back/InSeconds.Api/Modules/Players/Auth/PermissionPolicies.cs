using InSeconds.Api.Modules.Players.Contracts;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.Options;

namespace InSeconds.Api.Modules.Players.Auth;

/// <summary>
/// Réserve une route à un droit (<c>[RequirePermission("module.nom")]</c>) : le joueur doit être connecté et porter ce droit (claim relu
/// en base à chaque requête, cache d'une minute). Anonyme : 401, sans le droit : 403.
/// </summary>
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method, AllowMultiple = true)]
public sealed class RequirePermissionAttribute(string key) : AuthorizeAttribute(PermissionPolicyProvider.Prefix + key);

/// <summary>Fabrique la policy <c>permission:&lt;clé&gt;</c> à la demande : aucune liste de droits à tenir à jour ici.</summary>
public sealed class PermissionPolicyProvider(IOptions<AuthorizationOptions> options) : DefaultAuthorizationPolicyProvider(options)
{
    public const string Prefix = "permission:";

    public override Task<AuthorizationPolicy?> GetPolicyAsync(string policyName)
    {
        if (!policyName.StartsWith(Prefix, StringComparison.Ordinal))
            return base.GetPolicyAsync(policyName);

        var policy = new AuthorizationPolicyBuilder()
            .RequireAuthenticatedUser()
            .RequireClaim(PlayerPermissionKeys.ClaimType, policyName[Prefix.Length..])
            .Build();
        return Task.FromResult<AuthorizationPolicy?>(policy);
    }
}
