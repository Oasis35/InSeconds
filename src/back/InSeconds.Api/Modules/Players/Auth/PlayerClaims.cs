using Microsoft.AspNetCore.SignalR;
using System.Globalization;
using System.Security.Claims;
using InSeconds.Api.Infrastructure.Auth;
using InSeconds.Api.Modules.Players.Contracts;

namespace InSeconds.Api.Modules.Players.Auth;

/// <summary>
/// Contenu du ticket du cookie : le joueur et son appareil, rien d'autre. Le rôle
/// admin et les droits n'y sont ni écrits ni lus : la validation les relit en base à chaque requête et ne les ajoute
/// qu'au joueur de la requête.
/// </summary>
public static class PlayerClaims
{
    public const string PlayerId = "player_id";
    public const string DeviceSessionId = "device_session_id";

    public static ClaimsPrincipal Create(Guid playerId, int deviceSessionId, bool isAdmin, IReadOnlyList<string> permissions)
    {
        var claims = new List<Claim>
        {
            new(PlayerId, playerId.ToString()),
            new(DeviceSessionId, deviceSessionId.ToString(CultureInfo.InvariantCulture)),
        };
        if (isAdmin)
            claims.Add(new Claim(ClaimTypes.Role, Roles.Admin));
        claims.AddRange(permissions.Select(key => new Claim(PlayerPermissionKeys.ClaimType, key)));
        return new ClaimsPrincipal(new ClaimsIdentity(claims, AuthSetup.Scheme));
    }

    public static bool TryRead(ClaimsPrincipal? principal, out Guid playerId, out int deviceSessionId)
    {
        deviceSessionId = 0;
        return Guid.TryParse(principal?.FindFirstValue(PlayerId), out playerId)
            && int.TryParse(principal?.FindFirstValue(DeviceSessionId), NumberStyles.None, CultureInfo.InvariantCulture, out deviceSessionId);
    }
}

/// <summary>Le joueur de la requête, d'après le cookie validé (ou la reprise d'un ancien cookie).</summary>
public sealed class ClaimsCurrentPlayer(IHttpContextAccessor accessor) : ICurrentPlayer
{
    private ClaimsPrincipal? User =>
        accessor.HttpContext?.User is { Identity.IsAuthenticated: true } user ? user : null;

    public Guid? PlayerId => Guid.TryParse(User?.FindFirstValue(PlayerClaims.PlayerId), out var id) ? id : null;

    public int? DeviceSessionId =>
        int.TryParse(User?.FindFirstValue(PlayerClaims.DeviceSessionId), NumberStyles.None, CultureInfo.InvariantCulture, out var id)
            ? id
            : null;

    public bool IsAdmin => User?.IsInRole(Roles.Admin) == true;
}

/// <summary>L'utilisateur d'une connexion SignalR est le joueur : <c>Clients.User(playerId.ToString())</c> ne parle qu'à lui.</summary>
public sealed class PlayerUserIdProvider : IUserIdProvider
{
    public string? GetUserId(HubConnectionContext connection)
    {
        ArgumentNullException.ThrowIfNull(connection);
        return Guid.TryParse(connection.User?.FindFirstValue(PlayerClaims.PlayerId), out var id) ? id.ToString() : null;
    }
}
