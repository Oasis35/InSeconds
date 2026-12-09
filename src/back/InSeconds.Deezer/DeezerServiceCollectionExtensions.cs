using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace InSeconds.Deezer;

public sealed class DeezerOptions
{
    public const string Section = "Deezer";

    public string BaseUrl { get; set; } = "https://api.deezer.com";

    /// <summary>
    /// Fin du nom d'hôte du CDN des extraits : un extrait n'est téléchargé que depuis cet hôte (l'adresse vient d'une réponse de Deezer).
    /// L'hôte de test la met à <c>localhost</c> (son faux Deezer sert le MP3 synthétique).
    /// </summary>
    public string PreviewHostSuffix { get; set; } = ".dzcdn.net";

    /// <summary>
    /// Résilience HTTP (timeout, nouvelles tentatives, coupe-circuit). <c>false</c> dans les tests, par la
    /// configuration de leur environnement : jamais de condition sur l'environnement dans le code.
    /// </summary>
    public bool ResilienceEnabled { get; set; } = true;

    /// <summary>Une entrée du cache (recherches, playlists) est supprimée quand elle n'a pas été lue depuis ce nombre d'heures. Relu à chaud ; hors bornes : le défaut.</summary>
    public double CacheSlidingHours { get; set; } = DefaultCacheSlidingHours;

    /// <summary>Une entrée du cache est supprimée au plus tard ce nombre d'heures après son écriture, même si elle est lue souvent : le contenu se rafraîchit au moins à ce rythme. Relu à chaud ; hors bornes : le défaut.</summary>
    public double CacheMaxHours { get; set; } = DefaultCacheMaxHours;

    public const double DefaultCacheSlidingHours = 14;
    public const double DefaultCacheMaxHours = 48;

    /// <summary>
    /// Les durées effectives : le défaut quand une valeur sort des bornes (1 h à 7 jours pour la durée glissante, au moins la durée glissante et
    /// au plus 30 jours pour le plafond). Un réglage faux ne doit ni vider le cache ni le figer pour des semaines.
    /// </summary>
    public (TimeSpan Sliding, TimeSpan Max) EffectiveCache()
    {
        var sliding = CacheSlidingHours is >= 1 and <= 168 ? CacheSlidingHours : DefaultCacheSlidingHours;
        var max = CacheMaxHours >= sliding && CacheMaxHours <= 720 ? CacheMaxHours : Math.Max(DefaultCacheMaxHours, sliding);
        return (TimeSpan.FromHours(sliding), TimeSpan.FromHours(max));
    }
}

public static class DeezerServiceCollectionExtensions
{
    /// <summary>
    /// Enregistre le client Deezer et ses sept ports, tous le client brut, l'état réel chez Deezer.
    /// <see cref="IPreviewProvider"/> n'a pas de cache : Deezer signe ses adresses d'extrait pour 15 min
    /// seulement (piège 14). La recherche publique demande <see cref="CachedTrackSearch"/>, la lecture d'une playlist par un mode <see cref="CachedTrackListSource"/>. Ce sont des
    /// fabriques : l'API déclare ces types à Wolverine en service location (<c>WolverineSetup</c>).
    /// </summary>
    public static IServiceCollection AddDeezer(this IServiceCollection services, IConfiguration configuration)
    {
        var options = configuration.GetSection(DeezerOptions.Section).Get<DeezerOptions>() ?? new();

        services.Configure<DeezerOptions>(configuration.GetSection(DeezerOptions.Section));
        services.AddSingleton<DeezerCache>();
        var http = services.AddHttpClient<DeezerClient>(client => client.BaseAddress = new Uri(options.BaseUrl));
        if (options.ResilienceEnabled)
        {
            // Timeout court par tentative, nouvelles tentatives exponentielles (429, 5xx) et coupe-circuit :
            // un appel Deezer lent ne doit pas bloquer une requête du joueur (le délai par défaut est de 100 s).
            http.AddStandardResilienceHandler(resilience =>
            {
                resilience.AttemptTimeout.Timeout = TimeSpan.FromSeconds(4);
                resilience.TotalRequestTimeout.Timeout = TimeSpan.FromSeconds(15);
                resilience.CircuitBreaker.SamplingDuration = TimeSpan.FromSeconds(30);
            });
        }

        // Résolution des liens courts : redirections suivies à la main (chaque saut est revérifié), aucun cookie, délai court par requête.
        services.AddHttpClient<ShortLinkResolver>(client => client.Timeout = TimeSpan.FromSeconds(4))
            .ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false });
        services.AddTransient<IShortLinkResolver>(sp => sp.GetRequiredService<ShortLinkResolver>());

        services.AddTransient<ITrackMetadataSource>(sp => sp.GetRequiredService<DeezerClient>());
        services.AddTransient<IAlbumSource>(sp => sp.GetRequiredService<DeezerClient>());
        services.AddTransient<ITrackListSource>(sp => sp.GetRequiredService<DeezerClient>());
        services.AddTransient<IArtistLookup>(sp => sp.GetRequiredService<DeezerClient>());
        services.AddTransient<ITrackSearch>(sp => sp.GetRequiredService<DeezerClient>());
        services.AddTransient<IPreviewProvider>(sp => sp.GetRequiredService<DeezerClient>());
        services.AddTransient<IPreviewAudioSource>(sp => sp.GetRequiredService<DeezerClient>());
        services.AddTransient(sp => new CachedTrackSearch(
            sp.GetRequiredService<DeezerClient>(), sp.GetRequiredService<DeezerCache>().Memory,
            sp.GetRequiredService<IOptionsMonitor<DeezerOptions>>()));
        services.AddTransient(sp => new CachedTrackListSource(
            sp.GetRequiredService<DeezerClient>(), sp.GetRequiredService<DeezerCache>().Memory,
            sp.GetRequiredService<IOptionsMonitor<DeezerOptions>>(), sp.GetService<IPlaylistCacheStore>()));
        return services;
    }

    /// <summary>
    /// Remplace le transport HTTP du client Deezer (l'hôte de test y met son faux). Les tests ne parlent
    /// jamais au vrai Deezer.
    /// </summary>
    public static IServiceCollection ReplaceDeezerHttpHandler(
        this IServiceCollection services, Func<IServiceProvider, HttpMessageHandler> createHandler)
    {
        services.AddHttpClient<DeezerClient>().ConfigurePrimaryHttpMessageHandler(createHandler);
        services.AddHttpClient<ShortLinkResolver>().ConfigurePrimaryHttpMessageHandler(createHandler);
        return services;
    }
}
