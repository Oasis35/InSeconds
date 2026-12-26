using InSeconds.Api.Modules.Players.Contracts;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Players.Application;

/// <param name="IsGuest">Vrai tant que le joueur n'a pas de compte.</param>
/// <param name="Permissions">Ses droits (<see cref="IPlayerPermissions"/>) et les accès ouverts par les modules (<see cref="IPlayerFeatures"/>), vide pour un invité.</param>
public sealed record PlayerMeResponse(Guid PlayerId, bool IsGuest, string? Email, string? Pseudo, bool IsAdmin, IReadOnlyList<string> Permissions);

/// <summary>Lectures du module Players, en projections directes.</summary>
public interface IPlayerQueries
{
    /// <summary>Le joueur et son compte éventuel ; rien s'il n'existe pas ou a été supprimé.</summary>
    Task<PlayerMeResponse?> FindMeAsync(Guid playerId, CancellationToken ct);

    /// <summary>Ses appareils encore connectés, le plus récemment vu d'abord.</summary>
    Task<IReadOnlyList<DeviceResponse>> ListDevicesAsync(Guid playerId, int? currentDeviceSessionId, CancellationToken ct);

    /// <summary>Ce que Players garde de ce joueur, pour la copie de ses données ; rien s'il n'existe pas ou a été supprimé.</summary>
    Task<PlayerRecordExport?> ExportAsync(Guid playerId, CancellationToken ct);
}

public static class GetMeEndpoint
{
    /// <summary>
    /// <c>GET /api/players/me</c> : lecture seule, 204 sans identité. Ne crée jamais de joueur :
    /// le front appelle d'abord <c>POST /api/players/guest</c> quand il lui en faut un.
    /// </summary>
    [WolverineGet("/api/players/me", OperationId = "getMe")]
    [NoContentIfMissing]
    public static async Task<PlayerMeResponse?> Get(ICurrentPlayer current, IPlayerQueries queries, PlayerFeatures features, CancellationToken ct) =>
        current.PlayerId is { } playerId && await queries.FindMeAsync(playerId, ct) is { } me ? await features.AddToAsync(me, ct) : null;
}
