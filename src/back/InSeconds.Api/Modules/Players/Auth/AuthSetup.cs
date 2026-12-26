using Microsoft.AspNetCore.SignalR;
using InSeconds.Api.Infrastructure.Auth;
using InSeconds.Api.Modules.Players.Contracts;
using Microsoft.AspNetCore.Authentication.Cookies;

namespace InSeconds.Api.Modules.Players.Auth;

/// <summary>
/// Authentification par le cookie standard d'ASP.NET Core. Le ticket ne porte que
/// le joueur et son appareil (<see cref="PlayerClaims"/>) ; à chaque requête, l'appareil est vérifié
/// en base et le rôle admin relu (<see cref="PlayerCookieEvents"/>, cache d'une minute). Les anciens
/// cookies sont repris par <see cref="LegacyCookieTransitionMiddleware"/>.
/// </summary>
public static class AuthSetup
{
    public const string Scheme = CookieAuthenticationDefaults.AuthenticationScheme;

    /// <summary>Durée de vie du cookie, glissante : renouvelé à l'usage.</summary>
    public static readonly TimeSpan CookieLifetime = TimeSpan.FromDays(90);

    /// <summary>
    /// Sûr par défaut : seuls Development et Testing (HTTP local) sortent un cookie sans <c>Secure</c>. Tout
    /// autre environnement (Production, Staging, ou un nom inattendu) est servi en HTTPS derrière Cloudflare
    /// et Caddy, donc le cookie est <c>Secure</c>.
    /// </summary>
    public static bool UsesSecureCookie(IHostEnvironment environment) =>
        !(environment.IsDevelopment() || environment.IsEnvironment(TestingEnvironment));

    /// <summary>Environnement de l'hôte de test et des tests d'intégration (HTTP local).</summary>
    public const string TestingEnvironment = "Testing";

    /// <summary>
    /// <c>__Host-</c> dès que le cookie est <c>Secure</c> (tout environnement sauf Development et Testing) :
    /// cookie limité à l'hôte de l'API, HTTPS seulement, sur tout le site. Le préfixe exige <c>Secure</c> :
    /// sans, en HTTP local.
    /// </summary>
    public static string CookieName(IHostEnvironment environment) =>
        UsesSecureCookie(environment) ? "__Host-inseconds" : "inseconds";

    public static IServiceCollection AddInSecondsAuth(this IServiceCollection services, IHostEnvironment environment)
    {
        var secure = UsesSecureCookie(environment);
        services.AddAuthentication(Scheme)
            .AddCookie(options =>
            {
                options.Cookie.Name = CookieName(environment);
                options.Cookie.HttpOnly = true;
                options.Cookie.Path = "/";
                options.Cookie.SecurePolicy = secure ? CookieSecurePolicy.Always : CookieSecurePolicy.None;
                // Lax quand le cookie est Secure (front et API same-site, piège 23), Strict en HTTP local.
                options.Cookie.SameSite = secure ? SameSiteMode.Lax : SameSiteMode.Strict;
                options.ExpireTimeSpan = CookieLifetime;
                options.SlidingExpiration = true;
                options.EventsType = typeof(PlayerCookieEvents);
            });
        services.AddScoped<PlayerCookieEvents>();
        services.AddScoped<DeviceSessionValidator>();
        services.AddSingleton<DeviceSessionStatusCache>();
        services.AddSingleton<IDeviceSessionValidationCache>(sp => sp.GetRequiredService<DeviceSessionStatusCache>());
        services.AddSingleton<TrustedOrigins>();
        services.AddSingleton<LegacyConversionCache>();

        services.AddAuthorizationBuilder()
            .AddPolicy(AuthorizationPolicies.Admin, policy => policy.RequireAuthenticatedUser().RequireRole(Roles.Admin));

        // Une policy par droit (permission:<clé>), fabriquée à la demande pour [RequirePermission].
        services.AddSingleton<Microsoft.AspNetCore.Authorization.IAuthorizationPolicyProvider, PermissionPolicyProvider>();

        services.AddHttpContextAccessor();
        services.AddScoped<ICurrentPlayer, ClaimsCurrentPlayer>();
        // L'identité des connexions SignalR : le joueur, pour lui envoyer à lui seul.
        services.AddSingleton<IUserIdProvider, PlayerUserIdProvider>();
        services.AddScoped<IPlayerSignIn, PlayerSignIn>();

        // Jeton anti-CSRF des actions du tableau de bord Hangfire (S3), vérifié par Hangfire lui-même.
        services.AddAntiforgery();
        return services;
    }

    /// <summary>Juste après l'authentification : un ancien cookie devient un cookie d'appareil avant l'autorisation.</summary>
    public static IApplicationBuilder UseLegacyCookieTransition(this IApplicationBuilder app) =>
        app.UseMiddleware<LegacyCookieTransitionMiddleware>();

    /// <summary>Après l'authentification et la reprise des anciens cookies : tag de trace et scope de journal du joueur.</summary>
    public static IApplicationBuilder UsePlayerTelemetry(this IApplicationBuilder app) =>
        app.UseMiddleware<PlayerTelemetryMiddleware>();
}
