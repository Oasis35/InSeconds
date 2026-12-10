using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace InSeconds.YouTube;

public sealed class YouTubeOptions
{
    public const string Section = "YouTube";

    /// <summary>Clé de l'API YouTube Data. Vide : <see cref="IVideoDetailsSource.IsConfigured"/> est faux et aucune requête ne part.</summary>
    public string? ApiKey { get; set; }

    public string BaseUrl { get; set; } = "https://www.googleapis.com/youtube/v3";

    /// <summary>Résilience HTTP (délai, coupe-circuit) ; <c>false</c> dans les tests, par la configuration de leur environnement.</summary>
    public bool ResilienceEnabled { get; set; } = true;
}

public static class YouTubeServiceCollectionExtensions
{
    /// <summary>
    /// Enregistre le client YouTube, ses deux ports et le cache des lectures (magasin singleton, cache transitoire, mémoire seulement). Résilience sans nouvelle tentative (une recherche coûte 100 unités de quota par
    /// jour). Les journaux automatiques du client HTTP sont retirés : ils écriraient l'adresse de chaque requête, et donc la clé d'API
    /// (paramètre <c>key</c>).
    /// </summary>
    public static IServiceCollection AddYouTube(this IServiceCollection services, IConfiguration configuration)
    {
        var options = configuration.GetSection(YouTubeOptions.Section).Get<YouTubeOptions>() ?? new();

        services.Configure<YouTubeOptions>(configuration.GetSection(YouTubeOptions.Section));
        var http = services.AddHttpClient<YouTubeClient>(client => client.BaseAddress = new Uri(options.BaseUrl.TrimEnd('/') + "/"));
        http.RemoveAllLoggers();
        if (options.ResilienceEnabled)
        {
            http.AddStandardResilienceHandler(resilience =>
            {
                // Aucune nouvelle tentative : MaxRetryAttempts refuse 0, on ne retient donc aucun résultat à retenter.
                resilience.Retry.MaxRetryAttempts = 1;
                resilience.Retry.ShouldHandle = _ => ValueTask.FromResult(false);
                resilience.AttemptTimeout.Timeout = TimeSpan.FromSeconds(5);
                resilience.TotalRequestTimeout.Timeout = TimeSpan.FromSeconds(10);
                resilience.CircuitBreaker.SamplingDuration = TimeSpan.FromSeconds(30);
            });
        }

        services.AddTransient<IVideoSearch>(sp => sp.GetRequiredService<YouTubeClient>());
        services.AddTransient<IVideoDetailsSource>(sp => sp.GetRequiredService<YouTubeClient>());
        services.AddSingleton<VideoDetailsStore>();
        services.AddTransient<VideoDetailsCache>();
        return services;
    }

    /// <summary>Remplace le transport HTTP du client YouTube (l'hôte de test y met son faux).</summary>
    public static IServiceCollection ReplaceYouTubeHttpHandler(
        this IServiceCollection services, Func<IServiceProvider, HttpMessageHandler> createHandler)
    {
        services.AddHttpClient<YouTubeClient>().ConfigurePrimaryHttpMessageHandler(createHandler);
        return services;
    }
}
