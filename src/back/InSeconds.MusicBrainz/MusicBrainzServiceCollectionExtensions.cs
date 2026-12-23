using Microsoft.Extensions.DependencyInjection;

namespace InSeconds.MusicBrainz;

public static class MusicBrainzServiceCollectionExtensions
{
    /// <summary>MusicBrainz exige un <c>User-Agent</c> qui nomme l'application et un contact.</summary>
    public const string UserAgent = "InSeconds/1.0 (contact@inseconds.cc)";

    public static IServiceCollection AddMusicBrainz(this IServiceCollection services)
    {
        services.AddHttpClient<IRecordingLookup, MusicBrainzClient>(client =>
        {
            client.Timeout = TimeSpan.FromSeconds(10);
            client.DefaultRequestHeaders.UserAgent.ParseAdd(UserAgent);
        })
        // Des centaines d'appels par nuit : le journal HTTP de la plateforme noierait ceux du contrôle.
        .RemoveAllLoggers();
        return services;
    }

    /// <summary>Remplace le transport HTTP (l'hôte de test y met son faux).</summary>
    public static IServiceCollection ReplaceMusicBrainzHttpHandler(
        this IServiceCollection services, Func<IServiceProvider, HttpMessageHandler> createHandler)
    {
        services.AddHttpClient<IRecordingLookup, MusicBrainzClient>().ConfigurePrimaryHttpMessageHandler(createHandler);
        return services;
    }
}
