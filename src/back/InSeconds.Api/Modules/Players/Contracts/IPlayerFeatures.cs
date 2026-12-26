namespace InSeconds.Api.Modules.Players.Contracts;

/// <summary>
/// Les accès qu'un module ouvre à un compte sans ligne en base (selon un réglage, par exemple) ; chaque module en enregistre une implémentation.
/// Rendus avec les droits par <c>GET /api/players/me</c>, jamais pour un invité : de quoi montrer un écran, chaque route vérifiant elle-même.
/// </summary>
public interface IPlayerFeatures
{
    Task<IReadOnlyList<string>> GrantedAsync(Guid playerId, CancellationToken ct);
}
