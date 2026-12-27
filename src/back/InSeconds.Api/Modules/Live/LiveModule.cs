using InSeconds.Api.Infrastructure.Settings;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Live.Application;
using InSeconds.Api.Modules.Live.Domain;
using InSeconds.Api.Modules.Live.Persistence;
using InSeconds.Infrastructure.RateLimiting;
using Microsoft.AspNetCore.Http.Connections;

namespace InSeconds.Api.Modules.Live;

/// <summary>
/// Module Live : un mode de jeu où tous ceux qui sont à bord entendent le même morceau en même temps, chacun pour son propre record. Réservé aux testeurs,
/// fermé par défaut (<c>Live:Enabled</c>). Le train et ses joueurs vivent **en mémoire** : aucune donnée de joueur à effacer ou à exporter, un redéploiement
/// fait repartir le train. En base, seulement les votes : deux compteurs par morceau, sans joueur. S'appuie sur Catalogue, Gameplay, Players et Social par leurs <c>Contracts</c> ; ne voit aucun autre mode.
/// </summary>
public static class LiveModule
{
    public static IServiceCollection AddLive(this IServiceCollection services)
    {
        services.AddOptions<LiveOptions>().BindConfiguration(LiveOptions.Section);
        services.AddHotSettings<LiveOptions>(LiveOptions.Section);
        services.AddSingleton<LiveRules>();
        services.AddSingleton<LiveStation>();
        services.AddSingleton<LiveFriends>();
        services.AddSingleton<LiveDispatcher>();
        services.AddScoped<ILiveVoteStore, EfLiveVoteStore>();
        // L'avis des joueurs pour l'admin de Catalogue, qui ne connaît aucun mode : ajouté, jamais remplacé.
        services.AddScoped<ITrackFeedback, EfLiveVoteStore>();
        services.AddScoped<LiveDraw>();
        services.AddScoped<LiveGate>();
        services.AddScoped<LiveEntryReader>();
        services.AddScoped<LiveBallot>();
        services.AddScoped<LiveStateReader>();
        services.AddSignalR();
        services.AddHostedService<LiveBroadcaster>();
        return services;
    }

    /// <summary>Le hub du direct : WebSocket seulement (le repli est la relecture de l'état), hors des mesures de temps de réponse (il dure des minutes).</summary>
    public static IEndpointRouteBuilder MapLive(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapHub<LiveHub>(LiveHub.Path, options => options.Transports = HttpTransportType.WebSockets)
            .RequireRateLimiting(RateLimitPolicies.LivePlay)
            .DisableHttpMetrics();
        return endpoints;
    }
}
