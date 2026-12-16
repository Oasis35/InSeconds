using InSeconds.Infrastructure.Http;

namespace InSeconds.Api.Modules.Players.Auth;

/// <summary>
/// Anti-CSRF des routes qui posent un cookie sur un <c>POST</c> (vérification du lien magique,
/// piège 22) : l'<c>Origin</c>, ou à défaut l'autorité exacte du <c>Referer</c>, doit être une origine
/// de confiance. Origines de confiance : <c>Cors:AllowedOrigins</c>
/// (prod, staging) plus <c>Auth:TrustedOrigins</c>, pour les fronts servis par le proxy d'<c>ng serve</c>
/// en développement et en E2E, sans CORS : tous les ports réellement utilisés doivent y être (piège 22).
/// </summary>
public sealed class TrustedOrigins(IConfiguration configuration)
{
    public const string Section = AllowedOrigins.AuthSection;

    public bool IsTrusted(HttpRequest request)
    {
        var origin = request.Headers.Origin.ToString();
        if (!string.IsNullOrEmpty(origin))
            return AllowedOrigins.Contains(configuration, origin);

        // Autorité exacte (schéma, hôte, port), jamais un préfixe : un Referer
        // « https://inseconds.cc.attaquant.com/… » ne passe pas pour « https://inseconds.cc ».
        var referer = request.Headers.Referer.ToString();
        if (!string.IsNullOrEmpty(referer) && Uri.TryCreate(referer, UriKind.Absolute, out var refererUri))
            return AllowedOrigins.Contains(configuration, refererUri.GetLeftPart(UriPartial.Authority));

        // Ni Origin ni Referer : un fetch légitime du front envoie toujours l'un des deux.
        return false;
    }
}
