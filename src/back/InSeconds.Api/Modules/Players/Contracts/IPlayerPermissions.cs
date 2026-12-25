namespace InSeconds.Api.Modules.Players.Contracts;

/// <summary>
/// Les droits qu'un compte peut avoir en plus de son rôle (table <c>players.account_permissions</c>) : une clé <c>module.nom</c>, en minuscules.
/// Players ne connaît aucun droit d'un autre module : chaque module déclare les siens (<see cref="IPermissionDeclaration"/>).
/// </summary>
public static class PlayerPermissionKeys
{
    /// <summary>Le testeur : accès aux modes qui ne sont pas encore ouverts à tous (le prochain mode en test).</summary>
    public const string Tester = "players.tester";

    /// <summary>La policy qui réserve une route aux testeurs (<c>[Authorize(…)]</c>) : connecté et porteur du droit, sinon 401 ou 403.</summary>
    public const string TesterPolicy = "permission:" + Tester;

    /// <summary>
    /// L'admin : accès à l'administration et à <c>/jobs</c> (policy Admin). Sensible, et que l'écran ne donne pas (l'octroi reste du SQL à la main, piège 5) :
    /// il le retire seulement, et jamais au dernier admin (409 <c>players.last_admin</c>).
    /// </summary>
    public const string Admin = "players.admin";

    /// <summary>Le claim qui porte chaque droit du joueur de la requête (relu en base, jamais écrit dans le cookie).</summary>
    public const string ClaimType = "permission";
}

/// <summary>Un droit que l'admin peut donner.</summary>
/// <param name="Key">Clé stable <c>module.nom</c> ; le libellé du front est <c>permissions.&lt;clé&gt;</c>.</param>
/// <param name="Sensitive">Octroi et retrait demandent une confirmation à l'écran.</param>
/// <param name="Grantable">L'écran de l'admin peut le donner (sinon, retrait seulement).</param>
public sealed record PermissionDefinition(string Key, bool Sensitive = false, bool Grantable = true);

/// <summary>Les droits qu'un module déclare ; chaque module en enregistre une implémentation (comme <see cref="IPlayerDataContributor"/>).</summary>
public interface IPermissionDeclaration
{
    IReadOnlyList<PermissionDefinition> Permissions { get; }
}

/// <summary>Lecture des droits des comptes. Un invité n'en a jamais.</summary>
public interface IPlayerPermissions
{
    Task<bool> HasAsync(Guid playerId, string key, CancellationToken ct);

    /// <summary>Ses droits, par ordre alphabétique.</summary>
    Task<IReadOnlyList<string>> ListAsync(Guid playerId, CancellationToken ct);

    /// <summary>Les droits de plusieurs joueurs en une requête ; un joueur sans droit n'a pas d'entrée.</summary>
    Task<IReadOnlyDictionary<Guid, IReadOnlyList<string>>> ListForAsync(IReadOnlyCollection<Guid> playerIds, CancellationToken ct);

    /// <summary>Les joueurs qui ont ce droit.</summary>
    Task<IReadOnlyCollection<Guid>> ListPlayersWithAsync(string key, CancellationToken ct);
}
