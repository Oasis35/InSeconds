using InSeconds.Api.Infrastructure.Jobs;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.Api.Modules.Playlists.Persistence;
using InSeconds.Api.Infrastructure.Settings;

namespace InSeconds.Api.Modules.Playlists;

/// <summary>
/// Module Playlists : un mode de jeu à part du défi du jour. Un compte colle une playlist Deezer publique, cinq de ses morceaux sont tirés et figés
/// dans un défi que n'importe qui joue avec son lien (invité compris), quand il veut. Le défi ne compte pour rien : ni série, ni classement, ni points de groupe.
/// S'appuie sur Catalogue (lire la playlist, par <c>IPlaylistSource</c>), Gameplay (tirage, manche, barème) et Players (le compte et l'accès au mode, l'effacement) par leurs
/// <c>Contracts</c> ; ne voit aucun autre mode. Schéma <c>playlists</c>.
/// </summary>
public static class PlaylistsModule
{
    public static IServiceCollection AddPlaylists(this IServiceCollection services)
    {
        services.AddOptions<PlaylistsOptions>().BindConfiguration(PlaylistsOptions.Section);
        services.AddHotSettings<PlaylistsOptions>(PlaylistsOptions.Section);
        services.AddSingleton<PlaylistsRules>();
        services.AddScoped<PlaylistsAccess>();
        services.AddScoped<IPlayerFeatures>(sp => sp.GetRequiredService<PlaylistsAccess>());
        services.AddScoped<IChallengeStore, EfChallengeStore>();
        services.AddScoped<IPoolAdditionStore, EfPoolAdditionStore>();
        services.AddScoped<IPlaylistImportStore, EfPlaylistImportStore>();
        services.AddScoped<IGroupChallengeStore, EfGroupChallengeStore>();
        services.AddScoped<GroupChallengeViewer>();
        services.AddScoped<IPlaylistSourceStore, EfPlaylistSourceStore>();
        services.AddScoped<IPlaylistSearchListener, PlaylistCountsAfterSearch>();
        services.AddScoped<IPlaylistTitleMasks, EfPlaylistTitleMasks>();
        services.AddHttpClient<IPlaylistCovers, DeezerPlaylistCovers>(client =>
            {
                client.Timeout = DeezerPlaylistCovers.Timeout;
                client.MaxResponseContentBufferSize = DeezerPlaylistCovers.MaxBytes;
            })
            .ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { AllowAutoRedirect = false, UseCookies = false });
        services.AddScoped<IPlaylistDayStatsStore, EfPlaylistDayStatsStore>();
        // Les jours joués, pour compter les joueurs tous modes. **Ajouté, jamais remplacé** : Players réunit les sources de chaque mode.
        services.AddScoped<IPlayerActivitySource, PlaylistActivitySource>();
        services.AddScoped<ISubstitutionUsage, PlaylistSubstitutionUsage>();
        services.AddScoped<IRefreshJournal, EfRefreshJournal>();
        // Les vérifications de playlists en attente, comptées dans toute l'API (plafonnées par Playlists:RefreshQueueMax).
        services.AddSingleton<PlaylistRefreshBacklog>();
        services.AddSingleton<PlaylistsMetrics>();
        services.AddExceptionHandler<PlaylistReportFailedExceptionHandler>();
        services.AddHostedService<Infrastructure.Observability.EagerSingleton<PlaylistsMetrics>>();
        services.AddScoped<IPlaylistAdminQueries, EfPlaylistAdminQueries>();
        services.AddScoped<IPlayerPlaylistsQueries, EfPlayerPlaylistsQueries>();
        services.AddScoped<IPlaySessionStore, EfPlaySessionStore>();
        services.AddScoped<IPlaylistPlayQueries, EfPlaylistPlayQueries>();
        // Les défis sans partie depuis 90 jours. N'appelle pas Deezer : tourne aussi au staging.
        services.AddScheduledJob<PlaylistsPurgeJob>(PlaylistsPurgeJob.Id, PlaylistsPurgeJob.DefaultCron);
        return services;
    }

    /// <summary>
    /// La copie et l'effacement des défis créés par un joueur (ses droits RGPD). Enregistré par <c>ApiComposition.AddPlayerDataContributors</c>,
    /// partagé par l'API et la commande de secours, jamais par <see cref="AddPlaylists"/>.
    /// </summary>
    public static IServiceCollection AddPlaylistsPlayerData(this IServiceCollection services) =>
        services.AddScoped<IPlayerDataContributor, PlaylistsPlayerData>();
}
