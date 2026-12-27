using InSeconds.Api.Infrastructure.Auth;
using InSeconds.Api.Infrastructure.Caching;
using InSeconds.Api.Infrastructure.Errors;
using InSeconds.Api.Infrastructure.Health;
using InSeconds.Api.Infrastructure.Jobs;
using InSeconds.Api.Infrastructure.Messaging;
using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Infrastructure.Security;
using InSeconds.Api.Infrastructure.Settings;
using InSeconds.Api.Infrastructure.Time;
using InSeconds.Api.Modules.Catalogue;
using InSeconds.Api.Modules.Daily;
using InSeconds.Api.Modules.Gameplay;
using InSeconds.Api.Modules.Live;
using InSeconds.Api.Modules.Notifications;
using InSeconds.Api.Modules.Players;
using InSeconds.Api.Modules.Players.Auth;
using InSeconds.Api.Modules.Playlists;
using InSeconds.Api.Modules.Social;
using InSeconds.Deezer;
using InSeconds.MusicBrainz;
using InSeconds.YouTube;
using InSeconds.Infrastructure.Email;
using InSeconds.Infrastructure.Http;
using InSeconds.Infrastructure.Networking;
using InSeconds.Infrastructure.Observability;
using InSeconds.Infrastructure.RateLimiting;

namespace InSeconds.Api.Infrastructure.Hosting;

/// <summary>
/// Composition de l'API, partagée par <c>Program</c> et l'hôte de test (<c>InSeconds.Api.Testing</c>),
/// qui n'y ajoute que ses faux et ses routes <c>/api/e2e</c>.
/// </summary>
public static class ApiComposition
{
    public static WebApplicationBuilder AddInSecondsApi(this WebApplicationBuilder builder, string[] args)
    {
        var configuration = builder.Configuration;
        var connectionString = configuration.GetConnectionString("DefaultConnection")
            ?? throw new InvalidOperationException("ConnectionStrings:DefaultConnection manquante.");

        // Réglages lus en base, sauf pour une commande qui ne démarre pas l'API (la CI génère le code
        // Wolverine sans base).
        var startsServer = CommandLine.StartsServer(args);
        if (startsServer)
            builder.AddDatabaseSettings(connectionString);

        builder.AddInSecondsObservability(BuildInfo.BuildUtc ?? "unknown", LinkSecrets.Paths);
        builder.Services.AddInSecondsDatabase(connectionString);
        // Enregistré avant Wolverine et Hangfire : les migrations passent avant leur démarrage.
        builder.Services.AddDatabaseMigrationOnStartup();
        builder.Services.AddGameCalendar();
        builder.Services.AddInSecondsProblemDetails();
        builder.Services.AddInSecondsHealthChecks();
        builder.Services.AddInSecondsDataProtection(configuration, builder.Environment, startsServer);
        builder.Services.AddInSecondsAuth(builder.Environment);
        builder.Services.AddInSecondsForwardedHeaders();
        builder.Services.AddInSecondsCors(configuration);
        // Contrôle d'origine des requêtes qui écrivent : en observation par défaut, relu à chaud (Security:OriginCheck:Mode).
        builder.Services.AddOptions<OriginCheckOptions>().BindConfiguration(OriginCheckOptions.Section);
        builder.Services.AddInSecondsRateLimiting(configuration,
            httpContext => httpContext.User.FindFirst(PlayerClaims.PlayerId)?.Value);
        builder.Services.AddInSecondsEmail(configuration, builder.Environment);
        builder.Services.AddDeezer(configuration);
        builder.Services.AddDeezerHotSettings();
        builder.Services.AddYouTube(configuration);
        builder.Services.AddMusicBrainz();
        builder.Services.AddSingleton<IPlaylistCacheStore, PostgresPlaylistCacheStore>();
        builder.AddInSecondsWolverine(connectionString);
        builder.Services.AddInSecondsJobs(connectionString, configuration);
        AppOptions.AddAppOptions(builder.Services);
        builder.Services.AddPlayers();
        builder.Services.AddCatalogue();
        builder.Services.AddGameplay();
        builder.Services.AddDaily();
        builder.Services.AddSocial();
        builder.Services.AddPlaylists();
        builder.Services.AddLive();
        builder.Services.AddNotifications();
        builder.Services.AddPlayerDataContributors();
        return builder;
    }

    /// <summary>
    /// Ce que chaque mode de jeu contribue aux droits d'un joueur (RGPD) : une ligne par mode. Seul endroit où ils s'enregistrent, partagé
    /// par l'API et par les commandes de secours <c>--export-player</c> / <c>--delete-player</c> : un mode ajouté ici est dans les deux, un
    /// mode oublié n'est dans aucun (et <c>PlayerDataTests</c> le voit).
    /// </summary>
    public static IServiceCollection AddPlayerDataContributors(this IServiceCollection services) =>
        services.AddDailyPlayerData().AddSocialPlayerData().AddCataloguePlayerData().AddPlaylistsPlayerData().AddNotificationsPlayerData().AddLivePlayerData();

    public static WebApplication UseInSecondsApi(this WebApplication app)
    {
        // En premier : tout ce qui suit (rate limiting, journaux) voit l'IP réelle du joueur.
        app.UseForwardedHeaders();
        app.UseInSecondsSecurityHeaders();
        app.UseInSecondsErrorHandling();
        // Après la gestion des erreurs : il rend lui-même le 413 d'un corps trop gros.
        app.UseInSecondsPublicBodyLimit();
        app.UseInSecondsCors();
        // Après le CORS (un OPTIONS passe sans contrôle) et avant l'authentification : une requête d'un autre site n'atteint jamais le cookie.
        app.UseInSecondsOriginCheck();
        app.UseAuthentication();
        app.UseLegacyCookieTransition();
        app.UsePlayerTelemetry();
        app.UseAuthorization();
        app.UseRateLimiter();
        app.MapInSecondsHealth();
        app.MapInSecondsEndpoints();
        app.MapLive();
        app.MapInSecondsJobsDashboard();
        return app;
    }
}
