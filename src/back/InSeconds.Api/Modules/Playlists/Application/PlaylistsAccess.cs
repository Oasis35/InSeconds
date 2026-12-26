using InSeconds.Api.Modules.Players.Contracts;

namespace InSeconds.Api.Modules.Playlists.Application;

/// <summary>
/// Qui peut créer et gérer des défis sur playlist : un compte, soit que le mode est ouvert à tous (<c>Playlists:OpenToAll</c>, à chaud), soit qu'il a
/// le droit testeur. Un invité, jamais (il joue par le lien). Le front le sait par le droit <see cref="Key"/> de <c>GET /api/players/me</c>.
/// </summary>
public sealed class PlaylistsAccess(PlaylistsRules rules, IPlayerPermissions permissions, IPlayerDirectory players) : IPlayerFeatures
{
    public const string Key = "playlists.access";

    public Task<bool> AllowsAsync(Guid playerId, CancellationToken ct) =>
        rules.OpenToAll ? players.HasAccountAsync(playerId, ct) : permissions.HasAsync(playerId, PlayerPermissionKeys.Tester, ct);

    public async Task<IReadOnlyList<string>> GrantedAsync(Guid playerId, CancellationToken ct) =>
        await AllowsAsync(playerId, ct) ? [Key] : [];
}
