using InSeconds.Api.Infrastructure.Settings;
using InSeconds.Api.Modules.Live.Application;

namespace InSeconds.Api.Modules.Live;

/// <summary>
/// Module Live : un mode de jeu où tous ceux qui sont à bord entendent le même morceau en même temps, chacun pour son propre record. Réservé aux testeurs,
/// fermé par défaut (<c>Live:Enabled</c>). Tout vit **en mémoire** : ni table, ni schéma, ni donnée de joueur à effacer ou à exporter ; un redéploiement fait
/// repartir le train. S'appuie sur Catalogue, Gameplay et Players par leurs <c>Contracts</c> ; ne voit aucun autre mode.
/// </summary>
public static class LiveModule
{
    public static IServiceCollection AddLive(this IServiceCollection services)
    {
        services.AddOptions<LiveOptions>().BindConfiguration(LiveOptions.Section);
        services.AddHotSettings<LiveOptions>(LiveOptions.Section);
        services.AddSingleton<LiveRules>();
        services.AddSingleton<LiveStation>();
        services.AddSingleton<LiveDispatcher>();
        services.AddScoped<LiveDraw>();
        services.AddScoped<LiveGate>();
        services.AddScoped<LiveStateReader>();
        return services;
    }
}
