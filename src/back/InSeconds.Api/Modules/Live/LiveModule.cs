using InSeconds.Api.Infrastructure.Jobs;
using InSeconds.Api.Infrastructure.Settings;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Live.Application;
using InSeconds.Api.Modules.Live.Domain;
using InSeconds.Api.Modules.Live.Persistence;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Infrastructure.RateLimiting;
using Microsoft.AspNetCore.Http.Connections;

namespace InSeconds.Api.Modules.Live;

/// <summary>
/// Module Live : un mode de jeu où tous ceux qui sont à bord entendent le même morceau en même temps, chacun pour son propre record. Réservé aux testeurs,
/// fermé par défaut (<c>Live:Enabled</c>). Le train et ses joueurs vivent **en mémoire** : un redéploiement fait repartir le train.
/// En base : les réponses de chaque joueur (90 jours) et son record, puis des totaux sans joueur, par morceau (votes, trouvés, écoute) et par jour. S'appuie sur Catalogue, Gameplay, Players et Social par leurs <c>Contracts</c> ; ne voit aucun autre mode.
/// </summary>
public static class LiveModule
{
    public static IServiceCollection AddLive(this IServiceCollection services)
    {
        services.AddOptions<LiveOptions>().BindConfiguration(LiveOptions.Section);
        services.AddHotSettings<LiveOptions>(LiveOptions.Section);
        services.AddSingleton<LiveRules>();
        services.AddSingleton<LiveResultQueue>();
        services.AddSingleton<LiveStation>();
        services.AddSingleton<LiveFriends>();
        services.AddSingleton<LiveTrackLists>();
        services.AddSingleton<LiveDispatcher>();
        services.AddScoped<ILiveResultStore, EfLiveResultStore>();
        services.AddScoped<ILiveStandingsQueries, EfLiveResultStore>();
        services.AddScoped<ILiveVoteStore, EfLiveVoteStore>();
        services.AddScoped<ILiveDayStatsStore, EfLiveDayStatsStore>();
        services.AddScoped<ILiveTrackQueries, EfLiveTrackQueries>();
        services.AddScoped<ILivePlayerQueries, EfLivePlayerQueries>();
        // Les jours joués, pour compter les joueurs tous modes. **Ajouté, jamais remplacé** : Players réunit les sources de chaque mode.
        services.AddScoped<IPlayerActivitySource, LiveActivitySource>();
        // L'avis des joueurs pour l'admin de Catalogue, qui ne connaît aucun mode : ajouté, jamais remplacé.
        services.AddScoped<ITrackFeedback, EfLiveVoteStore>();
        services.AddScoped<ITrackDifficulty, EfLiveResultStore>();
        services.AddScoped<LiveDraw>();
        services.AddScoped<LiveGate>();
        services.AddScoped<LiveEntryReader>();
        services.AddScoped<LiveStandingsReader>();
        services.AddScoped<LiveBallot>();
        services.AddScoped<LiveStateReader>();
        services.AddSignalR();
        services.AddHostedService<LiveBroadcaster>();
        services.AddHostedService<LiveResultWriter>();
        services.AddScheduledJob<LiveAnswersPurgeJob>(LiveAnswersPurgeJob.Id, LiveAnswersPurgeJob.DefaultCron);
        return services;
    }

    /// <summary>
    /// La copie et l'effacement de ce que le live garde d'un joueur (ses droits RGPD). Enregistré par <c>ApiComposition.AddPlayerDataContributors</c>,
    /// partagé par l'API et la commande de secours, jamais par <see cref="AddLive"/>.
    /// </summary>
    public static IServiceCollection AddLivePlayerData(this IServiceCollection services) =>
        services.AddScoped<IPlayerDataContributor, LivePlayerData>();

    /// <summary>Le hub du direct : WebSocket seulement (le repli est la relecture de l'état), hors des mesures de temps de réponse (il dure des minutes).</summary>
    public static IEndpointRouteBuilder MapLive(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapHub<LiveHub>(LiveHub.Path, options => options.Transports = HttpTransportType.WebSockets)
            .RequireRateLimiting(RateLimitPolicies.LivePlay)
            .DisableHttpMetrics();
        return endpoints;
    }
}
