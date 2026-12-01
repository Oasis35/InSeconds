using InSeconds.Api.Infrastructure.Errors;
using InSeconds.Api.Modules.Players.Auth;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Api.Modules.Players.Domain;
using Microsoft.AspNetCore.Mvc;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Players.Application;

/// <summary>Les droits de Players : le testeur, et l'admin (sensible, retrait seulement depuis l'écran).</summary>
public sealed class PlayersPermissionDeclaration : IPermissionDeclaration
{
    public IReadOnlyList<PermissionDefinition> Permissions { get; } = [new(PlayerPermissionKeys.Tester), new(PlayerPermissionKeys.Admin, Sensitive: true, Grantable: false)];
}

/// <summary>
/// L'ensemble des droits connus, réunis depuis les déclarations de chaque module. Une clé déclarée deux fois est une erreur de
/// composition : refusée plutôt que masquée.
/// </summary>
public sealed class PermissionCatalogue
{
    private readonly Dictionary<string, PermissionDefinition> _byKey;

    public PermissionCatalogue(IEnumerable<IPermissionDeclaration> declarations)
    {
        _byKey = new Dictionary<string, PermissionDefinition>(StringComparer.Ordinal);
        foreach (var definition in declarations.SelectMany(d => d.Permissions))
            _byKey.Add(definition.Key, definition);
    }

    public IReadOnlyList<PermissionDefinition> All => [.. _byKey.Values.OrderBy(d => d.Key, StringComparer.Ordinal)];

    public PermissionDefinition? Find(string key) => _byKey.GetValueOrDefault(key);
}

public sealed record PermissionDefinitionResponse(string Key, bool Sensitive, bool Grantable);

public sealed record PermissionDefinitionsResponse(IReadOnlyList<PermissionDefinitionResponse> Permissions);

public static class ListPermissionDefinitionsEndpoint
{
    /// <summary><c>GET /api/admin/accounts/permission-definitions</c> : les droits que l'écran des joueurs montre.</summary>
    [WolverineGet("/api/admin/accounts/permission-definitions", OperationId = "listPermissionDefinitions")]
    public static PermissionDefinitionsResponse Get(PermissionCatalogue catalogue) =>
        new([.. catalogue.All.Select(d => new PermissionDefinitionResponse(d.Key, d.Sensitive, d.Grantable))]);
}

/// <summary>Le compte visé est-il un compte (un invité, un joueur inconnu ou supprimé n'a pas de droits) et a-t-il déjà le droit ?</summary>
/// <param name="Holders">Combien de comptes ont ce droit, pour le droit admin seulement (lu sous verrou, 0 pour un autre) : la garde du dernier admin.</param>
public sealed record PermissionTarget(bool IsAccount, AccountPermission? Existing, int Holders = 0);

internal static class PermissionSteps
{
    public static async Task<PermissionTarget> LoadAsync(Guid playerId, string key, IPlayerDirectory players, IPlayerPermissionStore store, CancellationToken ct) =>
        new(await players.HasAccountAsync(playerId, ct), await store.FindAsync(playerId, key, ct));

    public static ProblemDetails NotAccount() => ApiProblem.Of(StatusCodes.Status404NotFound, ErrorCodes.NotFound, "Compte introuvable.");
}

public static class GrantPermissionEndpoint
{
    public static Task<PermissionTarget> LoadAsync(Guid playerId, string key, IPlayerDirectory players, IPlayerPermissionStore store, CancellationToken ct) =>
        PermissionSteps.LoadAsync(playerId, key, players, store, ct);

    public static ProblemDetails Validate(string key, PermissionTarget target, PermissionCatalogue catalogue) => catalogue.Find(key) switch
    {
        null => PlayersProblems.UnknownPermission(),
        { Grantable: false } => PlayersProblems.PermissionNotGrantable(),
        _ when !target.IsAccount => PermissionSteps.NotAccount(),
        _ => WolverineContinue.NoProblems,
    };

    /// <summary>
    /// <c>PUT /api/admin/accounts/{playerId}/permissions/{key}</c> : donne ce droit au compte. Idempotent (déjà donné : rien ne change, la date
    /// d'origine reste). Droit inconnu ou que l'écran ne donne pas : 400 ; invité ou joueur inconnu : 404 <c>common.not_found</c>. Les sessions
    /// du joueur voient le droit tout de suite (cache d'appareil vidé).
    /// </summary>
    [WolverinePut("/api/admin/accounts/{playerId}/permissions/{key}", OperationId = "grantPermission")]
    [EmptyResponse]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public static void Put(
        Guid playerId, string key, [NotBody] PermissionTarget target, IPlayerPermissionStore store, IDeviceSessionValidationCache cache,
        TimeProvider time, ILogger<PermissionTarget> logger)
    {
        if (target.Existing is not null)
            return;
        store.Add(AccountPermission.Grant(playerId, key, time.GetUtcNow()));
        cache.ForgetPlayer(playerId);
        PlayersLog.PermissionGranted(logger, playerId, key);
    }
}

public static class RevokePermissionEndpoint
{
    public static async Task<PermissionTarget> LoadAsync(Guid playerId, string key, IPlayerDirectory players, IPlayerPermissionStore store, CancellationToken ct)
    {
        // Retirer l'admin se décide sous le verrou des admins : deux retraits simultanés se suivent, le second voit le premier.
        var holders = key == PlayerPermissionKeys.Admin ? await store.LockAndCountAdminsAsync(ct) : 0;
        var target = await PermissionSteps.LoadAsync(playerId, key, players, store, ct);
        return target with { Holders = holders };
    }

    public static ProblemDetails Validate(string key, PermissionTarget target, PermissionCatalogue catalogue) => catalogue.Find(key) switch
    {
        null => PlayersProblems.UnknownPermission(),
        _ when !target.IsAccount => PermissionSteps.NotAccount(),
        _ when key == PlayerPermissionKeys.Admin && target.Existing is not null && target.Holders <= 1 => PlayersProblems.LastAdmin(),
        _ => WolverineContinue.NoProblems,
    };

    /// <summary><c>DELETE /api/admin/accounts/{playerId}/permissions/{key}</c> : retire ce droit. Idempotent. Mêmes refus que l'octroi, sauf un droit non accordable : le retrait reste permis. Le dernier admin ne se retire pas : 409 <c>players.last_admin</c>.</summary>
    [WolverineDelete("/api/admin/accounts/{playerId}/permissions/{key}", OperationId = "revokePermission")]
    [EmptyResponse]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public static void Delete(
        Guid playerId, string key, [NotBody] PermissionTarget target, IPlayerPermissionStore store, IDeviceSessionValidationCache cache,
        ILogger<PermissionTarget> logger)
    {
        if (target.Existing is null)
            return;
        store.Remove(target.Existing);
        cache.ForgetPlayer(playerId);
        PlayersLog.PermissionRevoked(logger, playerId, key);
    }
}
