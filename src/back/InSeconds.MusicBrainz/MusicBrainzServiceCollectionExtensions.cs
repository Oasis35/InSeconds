using MetaBrainz.MusicBrainz;
using Microsoft.Extensions.DependencyInjection;

namespace InSeconds.MusicBrainz;

public static class MusicBrainzServiceCollectionExtensions
{
    /// <summary>MusicBrainz exige un <c>User-Agent</c> qui nomme l'application et un contact.</summary>
    public const string UserAgent = "InSeconds/1.0 (contact@inseconds.cc)";

    /// <summary>
    /// MusicBrainz permet une requête par seconde en moyenne et par adresse, et refuse (503) au-delà. À une seconde, la production voyait près d'une
    /// requête sur deux refusée : cette marge tient le rythme sous la limite.
    /// </summary>
    public const double SecondsBetweenRequests = 1.2;

    public static IServiceCollection AddMusicBrainz(this IServiceCollection services)
    {
        // Réglage global de la bibliothèque, commun à tous les appelants du processus.
        Query.DelayBetweenRequests = SecondsBetweenRequests;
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
