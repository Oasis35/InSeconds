using Microsoft.Extensions.Configuration;

namespace InSeconds.Infrastructure.Http;

/// <summary>
/// Les origines de confiance du front : <c>Cors:AllowedOrigins</c> (prod, staging) plus <c>Auth:TrustedOrigins</c> (fronts servis par le proxy
/// d'<c>ng serve</c> en développement et en E2E, sans CORS : tous les ports réellement utilisés doivent y être, piège 22). Une seule liste pour le
/// lien magique et pour le contrôle d'origine des requêtes qui écrivent.
/// </summary>
public static class AllowedOrigins
{
    public const string AuthSection = "Auth:TrustedOrigins";

    /// <summary>Relue à chaque appel : quelques entrées, et la configuration peut être rechargée.</summary>
    public static string[] From(IConfiguration configuration)
    {
        ArgumentNullException.ThrowIfNull(configuration);
        return
        [
            .. configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [],
            .. configuration.GetSection(AuthSection).Get<string[]>() ?? [],
        ];
    }

    /// <summary>L'origine est exactement l'une des origines de confiance (schéma, hôte et port, jamais un préfixe).</summary>
    public static bool Contains(IConfiguration configuration, string origin) =>
        From(configuration).Contains(origin, StringComparer.OrdinalIgnoreCase);
}
