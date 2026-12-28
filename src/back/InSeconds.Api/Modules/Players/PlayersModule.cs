using InSeconds.Api.Infrastructure.Jobs;
using InSeconds.Api.Modules.Players.Application;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Api.Modules.Players.Domain;
using InSeconds.Api.Modules.Players.Email;
using InSeconds.Api.Modules.Players.Persistence;

namespace InSeconds.Api.Modules.Players;

/// <summary>
/// Module Players : identité, compte, appareils, connexion, rôle admin. Ses endpoints
/// Wolverine.Http (<c>Application/</c>) sont découverts par Wolverine ; ses tables vivent dans le
/// schéma <c>players</c>.
/// </summary>
public static class PlayersModule
{
    public static IServiceCollection AddPlayers(this IServiceCollection services)
    {
        services.AddScoped<IPlayerStore, EfPlayerStore>();
        services.AddScoped<IPlayerQueries, EfPlayerQueries>();
        services.AddScoped<IPlayerSessions, EfPlayerSessions>();
        services.AddScoped<IPlayerDirectory, EfPlayerDirectory>();
        services.AddScoped<IPlayerDevices, EfPlayerDevices>();
        services.AddScoped<IPlayerPermissionStore, EfPlayerPermissionStore>();
        services.AddScoped<IPlayerPermissions, EfPlayerPermissions>();
        services.AddScoped<Application.PlayerFeatures>();
        // Les droits viennent des déclarations de chaque module (celle de Players ici, les autres dans leur Add<Module>()).
        services.AddSingleton<IPermissionDeclaration, PlayersPermissionDeclaration>();
        services.AddSingleton<PermissionCatalogue>();
        services.AddOptions<PlayersOptions>().BindConfiguration(PlayersOptions.Section);
        services.AddSingleton<IReservedNames, ReservedNames>();
        services.AddScoped<AccountSignIn>();
        services.AddScoped<AccountErasure>();
        services.AddScoped<IDayActivityStore, EfDayActivityStore>();
        services.AddScoped<PlayerActivity>();
        services.AddScoped<PlayerDataExporter>();
        // Compteurs des connexions et des effacements, exportés en OpenTelemetry (tableau Grafana « Activité »).
        services.AddSingleton<PlayersMetrics>();
        services.AddHostedService<Infrastructure.Observability.EagerSingleton<PlayersMetrics>>();
        services.AddSingleton<IEmailComposer<MagicLinkEmail>, MagicLinkEmailComposer>();
        services.AddSingleton<IEmailComposer<ConfirmEmailChangeEmail>, ConfirmEmailChangeEmailComposer>();
        services.AddSingleton<IEmailComposer<EmailChangedNoticeEmail>, EmailChangedNoticeEmailComposer>();
        services.AddSingleton<IEmailComposer<NewSignInEmail>, NewSignInEmailComposer>();
        services.AddScheduledJob<PlayersPurgeJob>(PlayersPurgeJob.Id, PlayersPurgeJob.DefaultCron);
        services.AddExceptionHandler<AccountConflictExceptionHandler>();
        services.AddExceptionHandler<LastAdminExceptionHandler>();
        return services;
    }
}
