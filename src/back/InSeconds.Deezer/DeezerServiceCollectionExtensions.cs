using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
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
    /// Combien de jours (0 à 90, 0 : jamais) la lecture d'une playlist périmée reste en base après son plafond, pour être servie **en dernier recours**
    /// quand un mode ne doit pas attendre Deezer (le « Jouer » d'un joueur qui revient après plusieurs jours : la liste se rafraîchit à côté). Une entrée
    /// périmée n'est jamais servie par la lecture ordinaire. Relu à chaud ; hors bornes : le défaut.
    /// </summary>
    public int CacheStaleDays { get; set; } = DefaultCacheStaleDays;

    public const int DefaultCacheStaleDays = 30;

    /// <summary>Ce qui s'applique : de 0 à 90 jours, sinon le défaut.</summary>
    public int EffectiveCacheStaleDays => CacheStaleDays is >= 0 and <= 90 ? CacheStaleDays : DefaultCacheStaleDays;

    public TimeSpan EffectiveCacheStale => TimeSpan.FromDays(EffectiveCacheStaleDays);

    /// <summary>
    /// Le budget d'appels à l'API de Deezer (piège 16 : 50 requêtes par 5 s et par IP, la même pour la prod et le staging). <c>false</c> dans
    /// les tests, par la configuration de leur environnement. Relu à chaud : c'est aussi l'interrupteur si le budget gêne.
    /// </summary>
    public bool RequestBudgetEnabled { get; set; } = true;

    /// <summary>Appels autorisés par fenêtre (35 sur 5 s en prod : une marge sous le plafond de Deezer ; le staging en a bien moins ; au moins <see cref="MinRequestsPerWindow"/> : en dessous, la recherche et le jeu s'étouffent). Relu à chaud ; hors bornes : le défaut.</summary>
    public int RequestsPerWindow { get; set; } = DefaultRequestsPerWindow;

    /// <summary>Durée de la fenêtre, en secondes (1 à 60). Relu à chaud ; hors bornes : le défaut.</summary>
    public int RequestWindowSeconds { get; set; } = DefaultRequestWindowSeconds;

    /// <summary>
    /// Appels qui attendent leur tour quand le budget est épuisé (<see cref="MinMaxQueuedRequests"/> à 200) ; au-delà, l'appel échoue tout de suite. Une file vide
    /// ferait échouer le moindre pic. Relu à chaud ; hors bornes : le défaut.
    /// </summary>
    public int MaxQueuedRequests { get; set; } = DefaultMaxQueuedRequests;

    /// <summary>
    /// La part du budget que les lectures en masse (la conversion d'une playlist Spotify, une recherche par morceau) peuvent prendre par fenêtre :
    /// elles attendent leur tour, ensemble, et le reste du budget reste au jeu. Jamais plus des sept dixièmes du budget (sauf le plancher de <see cref="MinRequestsPerWindow"/>) (<see cref="EffectiveBulkRequestsPerWindow"/>). Relu à chaud ; hors bornes : le défaut.
    /// </summary>
    public int BulkRequestsPerWindow { get; set; } = DefaultBulkRequestsPerWindow;

    public const int DefaultBulkRequestsPerWindow = 15;
    public const int DefaultRequestsPerWindow = 35;
    public const int DefaultRequestWindowSeconds = 5;
    public const int DefaultMaxQueuedRequests = 14;
    public const int MinRequestsPerWindow = 5;
    public const int MinMaxQueuedRequests = 5;

    public int EffectiveRequestsPerWindow => RequestsPerWindow is >= MinRequestsPerWindow and <= 1000 ? RequestsPerWindow : DefaultRequestsPerWindow;

    public int EffectiveBulkRequestsPerWindow => Math.Min(
        BulkRequestsPerWindow is >= MinRequestsPerWindow and <= 1000 ? BulkRequestsPerWindow : DefaultBulkRequestsPerWindow,
        Math.Max(MinRequestsPerWindow, EffectiveRequestsPerWindow * 7 / 10));

    public int EffectiveRequestWindowSeconds => RequestWindowSeconds is >= 1 and <= 60 ? RequestWindowSeconds : DefaultRequestWindowSeconds;

    public int EffectiveMaxQueuedRequests => MaxQueuedRequests is >= MinMaxQueuedRequests and <= 200 ? MaxQueuedRequests : DefaultMaxQueuedRequests;

    /// <summary>Garder en mémoire les adresses d'extrait déjà demandées (<see cref="PreviewUrlCache"/>). Relu à chaud : <c>false</c> revient à un appel Deezer par demande.</summary>
    public bool PreviewCacheEnabled { get; set; } = true;

    /// <summary>
    /// Validité restante minimale d'une adresse gardée, en minutes (1 à 14 ; les adresses valent 15 min). Plus elle est grande, moins longtemps
    /// l'adresse est gardée. Relu à chaud ; hors bornes : le défaut.
    /// </summary>
    public int PreviewMinRemainingMinutes { get; set; } = DefaultPreviewMinRemainingMinutes;

    public const int DefaultPreviewMinRemainingMinutes = 12;

    public int EffectivePreviewMinRemainingMinutes => PreviewMinRemainingMinutes is >= 1 and <= 14 ? PreviewMinRemainingMinutes : DefaultPreviewMinRemainingMinutes;

    /// <summary>
    /// Les durées effectives : le défaut quand une valeur sort des bornes (1 h à 7 jours pour la durée glissante, au moins la durée glissante et
    /// au plus 30 jours pour le plafond). Un réglage faux ne doit ni vider le cache ni le figer pour des semaines.
    /// </summary>
    public (TimeSpan Sliding, TimeSpan Max) EffectiveCache() => (TimeSpan.FromHours(EffectiveCacheSlidingHours), TimeSpan.FromHours(EffectiveCacheMaxHours));

    public double EffectiveCacheSlidingHours => CacheSlidingHours is >= 1 and <= 168 ? CacheSlidingHours : DefaultCacheSlidingHours;

    public double EffectiveCacheMaxHours =>
        CacheMaxHours >= EffectiveCacheSlidingHours && CacheMaxHours <= 720 ? CacheMaxHours : Math.Max(DefaultCacheMaxHours, EffectiveCacheSlidingHours);
}

public static class DeezerServiceCollectionExtensions
{
    /// <summary>
    /// Enregistre le client Deezer et ses sept ports, tous le client brut, l'état réel chez Deezer.
    /// <see cref="IPreviewProvider"/> garde les adresses d'extrait en mémoire selon leur expiration (<see cref="PreviewUrlCache"/>, piège 14) : Deezer
    /// les signe pour 15 min. Tous les appels à l'API passent par le budget (<see cref="DeezerRequestBudget"/>, piège 16). La recherche publique demande <see cref="CachedTrackSearch"/>, la lecture d'une playlist par un mode <see cref="CachedTrackListSource"/>. Ce sont des
    /// fabriques : l'API déclare ces types à Wolverine en service location (<c>WolverineSetup</c>).
    /// </summary>
    public static IServiceCollection AddDeezer(this IServiceCollection services, IConfiguration configuration)
    {
        var options = configuration.GetSection(DeezerOptions.Section).Get<DeezerOptions>() ?? new();

        services.Configure<DeezerOptions>(configuration.GetSection(DeezerOptions.Section));
        services.TryAddSingleton(TimeProvider.System);
        services.AddMetrics();
        services.AddSingleton<DeezerMetrics>();
        services.AddSingleton<DeezerCache>();
        services.AddSingleton<DeezerRequestBudget>();
        services.AddSingleton<PreviewUrlCache>();
        services.AddTransient<DeezerRequestBudgetHandler>();
        var http = services.AddHttpClient<DeezerClient>(client => client.BaseAddress = new Uri(options.BaseUrl))
            // Jamais de redirection suivie : le téléchargement d'un extrait contrôle l'hôte de l'adresse demandée, une redirection l'aurait contourné avant
            // le contrôle de l'adresse finale. Le CDN et l'API n'en font pas (une réponse 3xx est un « indisponible »).
            .ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { AllowAutoRedirect = false, PooledConnectionLifetime = TimeSpan.FromMinutes(2) })
            // Le journal HTTP de la plateforme écrit l'adresse complète de chaque appel, avec le texte d'une recherche (piège 36) : retiré, quel que soit le
            // niveau de journalisation de l'environnement (comme YouTube).
            .RemoveAllLoggers();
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

        // Le budget d'appels vient après la résilience (donc plus près du réseau) : un nouvel essai compte aussi, et son refus n'est jamais réessayé.
        // Un appel en file attend au plus quelques secondes, dans le délai de 4 s par tentative : au-delà c'est un « indisponible » comme un autre.
        http.AddHttpMessageHandler<DeezerRequestBudgetHandler>();

        // Résolution des liens courts : redirections suivies à la main (chaque saut est revérifié), aucun cookie, délai court par requête.
        services.AddHttpClient<ShortLinkResolver>(client => client.Timeout = TimeSpan.FromSeconds(4))
            .ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false });
        services.AddTransient<IShortLinkResolver>(sp => sp.GetRequiredService<ShortLinkResolver>());

        services.AddTransient<ITrackMetadataSource>(sp => sp.GetRequiredService<DeezerClient>());
        services.AddTransient<IAlbumSource>(sp => sp.GetRequiredService<DeezerClient>());
        services.AddTransient<ITrackListSource>(sp => sp.GetRequiredService<DeezerClient>());
        services.AddTransient<IArtistLookup>(sp => sp.GetRequiredService<DeezerClient>());
        services.AddTransient<ITrackIsrcLookup>(sp => sp.GetRequiredService<DeezerClient>());
        // Le client brut, jamais la recherche en cache : la requête `artist:"…" track:"…"` est rarement répétée, et le résultat doit refléter les extraits d'aujourd'hui.
        services.AddTransient<IPlayableVersionFinder>(sp => new PlayableVersionFinder(
            sp.GetRequiredService<DeezerClient>(), sp.GetRequiredService<DeezerClient>(), sp.GetRequiredService<DeezerMetrics>()));
        services.AddTransient<ITrackSearch>(sp => sp.GetRequiredService<DeezerClient>());
        services.AddTransient<IPreviewProvider>(sp => new CachedPreviewProvider(sp.GetRequiredService<DeezerClient>(), sp.GetRequiredService<PreviewUrlCache>()));
        services.AddTransient<IPreviewAudioSource>(sp => sp.GetRequiredService<DeezerClient>());
        services.AddTransient<IPlaylistImageSource>(sp => sp.GetRequiredService<DeezerClient>());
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
