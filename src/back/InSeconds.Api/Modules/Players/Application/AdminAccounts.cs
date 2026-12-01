using InSeconds.Api.Modules.Players.Contracts;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Players.Application;

/// <summary>Un compte vu par l'admin : l'identité seule. Les colonnes de jeu viennent de chaque mode, par identifiant.</summary>
/// <param name="LastSeenAt">Dernière visite sur le site (cookie), pas seulement le dernier lien magique ; vide si jamais vu.</param>
/// <param name="Permissions">Ses droits (<see cref="IPlayerPermissions"/>), par ordre alphabétique.</param>
public sealed record AdminAccount(
    Guid Id, string Pseudo, string Email, DateTimeOffset CreatedAt, DateTimeOffset? LastSeenAt, bool IsAdmin, IReadOnlyList<string> Permissions);

public sealed record AdminAccountsResponse(IReadOnlyList<AdminAccount> Players);

public static class ListRegisteredPlayersEndpoint
{
    /// <summary>
    /// <c>GET /api/admin/players</c> : les comptes inscrits (les invités et les joueurs supprimés n'y figurent pas), les plus récemment vus
    /// d'abord, jamais vus en dernier. Players ne sert que l'identité ; chaque mode sert ses colonnes par identifiant
    /// (<c>/api/admin/daily/players/stats</c>) et le front assemble.
    /// </summary>
    [WolverineGet("/api/admin/players", OperationId = "listRegisteredPlayers")]
    public static async Task<AdminAccountsResponse> Get(IPlayerDirectory players, IPlayerPermissions permissions, CancellationToken ct)
    {
        var accounts = await players.ListAccountsAsync(ct);
        // Une seule requête pour les droits de tous les comptes, pas une par droit ni par compte.
        var granted = await permissions.ListForAsync([.. accounts.Select(a => a.PlayerId)], ct);
        return new AdminAccountsResponse(accounts
            .Select(a => new AdminAccount(a.PlayerId, a.Pseudo, a.Email, a.CreatedAt, a.LastSeenAt, a.IsAdmin, granted.GetValueOrDefault(a.PlayerId) ?? []))
            .ToList());
    }
}
