using InSeconds.Api.Infrastructure.Jobs;
using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Catalogue.Domain;
using InSeconds.Api.Modules.Catalogue.Persistence;
using InSeconds.Api.Modules.Catalogue.Persistence.AppleMusic;
using InSeconds.Api.Modules.Catalogue.Persistence.Conversion;
using InSeconds.Api.Modules.Catalogue.Persistence.Spotify;
using InSeconds.Api.Modules.Players.Contracts;
using Microsoft.Extensions.Options;
using InSeconds.Api.Infrastructure.Settings;

namespace InSeconds.Api.Modules.Catalogue;

/// <summary>
/// Module Catalogue : les morceaux du pool, leurs métadonnées Deezer (année, rang), l'état de
/// leur extrait, le pool admin. Ses endpoints Wolverine.Http (<c>Application/</c>) sont découverts par Wolverine ;
/// sa table vit dans le schéma <c>catalogue</c>. Le client Deezer (<c>AddDeezer</c>) est enregistré à part,
/// comme les autres adaptateurs.
/// </summary>
public static class CatalogueModule
{
    public static IServiceCollection AddCatalogue(this IServiceCollection services)
    {
        services.AddOptions<CatalogueOptions>().BindConfiguration(CatalogueOptions.Section);
        services.AddOptions<RefreshOptions>().BindConfiguration(RefreshOptions.Section);
        services.AddOptions<SpotifyOptions>().BindConfiguration(SpotifyOptions.Section);
        services.AddOptions<AppleMusicOptions>().BindConfiguration(AppleMusicOptions.Section);
        services.AddOptions<MusicBrainzOptions>().BindConfiguration(MusicBrainzOptions.Section);
        services.AddOptions<SuggestionOptions>().BindConfiguration(SuggestionOptions.Section);
        services.AddOptions<ContributionOptions>().BindConfiguration(ContributionOptions.Section);
        services.AddOptions<VoteOptions>().BindConfiguration(VoteOptions.Section);
        services.AddOptions<WaveformOptions>().BindConfiguration(WaveformOptions.Section);
        services.AddOptions<SuggestionIndexOptions>().BindConfiguration(SuggestionIndexOptions.Section);
        services.AddOptions<ClipSearchOptions>().BindConfiguration(ClipSearchOptions.Section);
        services.AddOptions<SubstitutionOptions>().BindConfiguration(SubstitutionOptions.Section);
        // Les réglages que l'écran Réglages de l'admin peut modifier (annotations `[HotSetting]` des classes d'options).
        services.AddHotSettings<RefreshOptions>(RefreshOptions.Section);
        services.AddHotSettings<WaveformOptions>(WaveformOptions.Section);
        services.AddHotSettings<ContributionOptions>(ContributionOptions.Section);
        services.AddHotSettings<VoteOptions>(VoteOptions.Section);
        services.AddHotSettings<SuggestionOptions>(SuggestionOptions.Section);
        services.AddSingleton<IHotSettingsCheck<SuggestionOptions>, SuggestionHotSettingsCheck>();
        services.AddHotSettings<SuggestionIndexOptions>(SuggestionIndexOptions.Section);
        services.AddHotSettings<ClipSearchOptions>(ClipSearchOptions.Section);
        services.AddHotSettings<SubstitutionOptions>(SubstitutionOptions.Section);
        services.AddHotSettings<SpotifyOptions>(SpotifyOptions.Section);
        services.AddHotSettings<AppleMusicOptions>(AppleMusicOptions.Section);
        // La porte du quota YouTube vit en mémoire tant que l'API tourne ; le cache des vidéos (transitoire) n'est jamais injecté dans un singleton.
        services.AddSingleton<SearchQuotaGate>();
        services.AddSingleton<LastSuggestionRun>();
        services.AddScoped<ClipFinder>();
        services.AddSingleton<IPermissionDeclaration, CataloguePermissionDeclaration>();
        services.AddScoped<ICatalogueStore, EfCatalogueStore>();
        services.AddScoped<ICandidateStore, EfCandidateStore>();
        services.AddScoped<IFollowedPlaylistStore, EfFollowedPlaylistStore>();
        services.AddScoped<ISubstitutionStore, EfSubstitutionStore>();
        services.AddScoped<IReleaseYearStore, EfReleaseYearStore>();
        services.AddSingleton<ReleaseYearRequests>();
        services.AddScoped<ITrackReleaseYears, TrackReleaseYears>();
        services.AddScoped<ISubstitutionReview, EfSubstitutionReview>();
        services.AddSingleton<SubstitutionAttempts>();
        services.AddSingleton<SubstitutionActivity>();
        services.AddScoped<SubstitutionResolver>();
        services.AddScoped<ITrackSubstitutions, TrackSubstitutions>();
        // L'index local des suggestions prend sa propre portée à chaque appel : singleton, jamais dans la transaction d'une route.
        services.AddSingleton<ISuggestionIndex, PostgresSuggestionIndex>();
        services.AddScoped<SuggestionSearch>();
        services.AddScoped<ICandidateProposalStore, EfCandidateProposalStore>();
        services.AddScoped<ICandidateVoteStore, EfCandidateVoteStore>();
        services.AddScoped<ICatalogueQueries, EfCatalogueQueries>();
        services.AddScoped<ITrackDirectory, EfTrackDirectory>();
        services.AddScoped<ITrackPreviews, DeezerTrackPreviews>();
        services.AddScoped<IPlaylistCovers, DeezerPlaylistCovers>();
        services.AddScoped<DeezerPlaylistSource>();
        services.AddHttpClient<ISpotifyPlaylists, SpotifyEmbedClient>((provider, client) =>
        {
            var spotify = provider.GetRequiredService<IOptionsMonitor<SpotifyOptions>>().CurrentValue;
            client.BaseAddress = spotify.EffectiveAddress();
            client.Timeout = spotify.EffectiveTimeout();
            client.DefaultRequestHeaders.UserAgent.ParseAdd("Mozilla/5.0 (compatible; InSeconds)");
        })
        // Le journal HTTP de la plateforme écrit l'adresse complète de chaque appel : retiré, quel que soit le niveau de journalisation (piège 36).
        .RemoveAllLoggers();
        services.AddHttpClient<IAppleMusicPlaylists, AppleMusicPageClient>((provider, client) =>
        {
            var apple = provider.GetRequiredService<IOptionsMonitor<AppleMusicOptions>>().CurrentValue;
            client.BaseAddress = apple.EffectiveAddress();
            client.Timeout = apple.EffectiveTimeout();
            client.MaxResponseContentBufferSize = AppleMusicPageClient.MaxPageBytes;
            client.DefaultRequestHeaders.UserAgent.ParseAdd("Mozilla/5.0 (compatible; InSeconds)");
        })
        .ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler
        {
            AutomaticDecompression = System.Net.DecompressionMethods.All,
            MaxAutomaticRedirections = 3,
            UseCookies = false,
            PooledConnectionLifetime = TimeSpan.FromMinutes(2),
        })
        // Comme pour Spotify : l'adresse complète de chaque appel ne va dans aucun journal (piège 36).
        .RemoveAllLoggers();
        services.AddScoped<ConvertedPlaylistCache>();
        services.AddSingleton<ConversionProgressTracker>();
        services.AddScoped<PlaylistConverter>();
        services.AddScoped<IPlaylistConversions, PlaylistConversions>();
        services.AddScoped<IPlaylistSourceAdapter>(p => p.GetRequiredService<DeezerPlaylistSource>());
        services.AddConvertedService<SpotifyService>();
        services.AddConvertedService<AppleMusicService>();
        services.AddScoped<IPlaylistSource, PlaylistSourceRouter>();
        services.AddScoped<EfTrackWaveforms>();
        services.AddScoped<ITrackWaveforms, LoggedTrackWaveforms>();
        services.AddSingleton<CatalogueTelemetry>();
        // Les compteurs de Spotify et d'Apple Music partent de zéro au démarrage, pas à la première lecture ratée.
        services.AddHostedService<Infrastructure.Observability.EagerSingleton<CatalogueTelemetry>>();
        services.AddScoped<WaveformCalculator>();
        services.AddScoped<IWaveformLock, PostgresWaveformLock>();
        // L'usage des morceaux est fourni par chaque mode (ITrackUsage, ajouté, jamais remplacé) ; Catalogue les réunit.
        services.AddScoped<ITrackPoolUsage, TrackPoolUsage>();
        // L'avis des joueurs, recueilli par chaque mode (ITrackFeedback, ajouté, jamais remplacé) ; Catalogue les additionne pour l'admin.
        services.AddScoped<TrackFeedbackTotals>();
        // Ce que chaque mode qui garde des playlists dit à la revue des remplacements (ISubstitutionUsage, ajouté, jamais remplacé) ; Catalogue les réunit.
        services.AddScoped<SubstitutionPlaylistLinks>();
        services.AddScheduledJob<RefreshPreviewsJob>(RefreshPreviewsJob.Id, RefreshPreviewsJob.DefaultCron);
        services.AddScoped<FindClipsRunner>();
        services.AddScoped<CheckClipsRunner>();
        services.AddScheduledJob<YoutubeClipsJob>(YoutubeClipsJob.Id, YoutubeClipsJob.DefaultCron);
        services.AddScheduledJob<PurgeSuggestionIndexJob>(PurgeSuggestionIndexJob.Id, PurgeSuggestionIndexJob.DefaultCron);
        services.AddHostedService<YoutubeOptionsStartupCheck>();
        services.AddExceptionHandler<TrackConflictExceptionHandler>();
        return services;
    }

    /// <summary>Un service dont les playlists se convertissent : ses liens et ses pages, et l'adaptateur du registre qui s'en sert.</summary>
    private static void AddConvertedService<TService>(this IServiceCollection services)
        where TService : class, IConvertedService
    {
        services.AddScoped<TService>();
        services.AddScoped<IConvertedService>(p => p.GetRequiredService<TService>());
        services.AddScoped<IPlaylistSourceAdapter>(p => new ConvertedPlaylistSource(p.GetRequiredService<TService>(), p.GetRequiredService<PlaylistConverter>()));
    }

    /// <summary>
    /// Catalogue contribue aux droits d'un joueur (ses propositions de morceaux). Enregistré par <c>ApiComposition.AddPlayerDataContributors</c>,
    /// partagé par l'API et la commande de secours, jamais par <see cref="AddCatalogue"/>.
    /// </summary>
    public static IServiceCollection AddCataloguePlayerData(this IServiceCollection services) =>
        services.AddScoped<IPlayerDataContributor, CataloguePlayerData>();
}
