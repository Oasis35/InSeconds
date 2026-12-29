using InSeconds.Infrastructure.Observability;

namespace InSeconds.Api.Infrastructure.Hosting;

/// <summary>
/// Les chemins qui portent un code de lien (invitation d'un groupe, défi sur playlist) : celles de l'API pour les traces, celles du front pour les
/// erreurs et les rapports CSP qu'il remonte. Le code est masqué avant d'entrer dans une trace ou un journal.
/// </summary>
public static class LinkSecrets
{
    public static readonly SecretPaths Paths = new(["/api/social/invitations", "/ranking/join", "/api/playlists", "/p", "/share/playlist"])
    {
        // « /api/playlists/sessions/12/answers » : une partie, pas un code de défi.
        Keep = new HashSet<string>(["sessions"], StringComparer.OrdinalIgnoreCase),
    };
}
