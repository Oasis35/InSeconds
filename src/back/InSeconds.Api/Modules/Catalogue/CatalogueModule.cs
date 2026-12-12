using InSeconds.Api.Infrastructure.Jobs;
using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Catalogue.Domain;
using InSeconds.Api.Modules.Catalogue.Persistence;
using InSeconds.Api.Modules.Catalogue.Persistence.Spotify;
using InSeconds.Api.Modules.Players.Contracts;
using Microsoft.Extensions.Options;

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
        services.AddOptions<SuggestionOptions>().BindConfiguration(SuggestionOptions.Section);
        services.AddOptions<ContributionOptions>().BindConfiguration(ContributionOptions.Section);
        services.AddOptions<VoteOptions>().BindConfiguration(VoteOptions.Section);
        services.AddOptions<WaveformOptions>().BindConfiguration(WaveformOptions.Section);
        services.AddOptions<SuggestionIndexOptions>().BindConfiguration(SuggestionIndexOptions.Section);
        services.AddOptions<ClipSearchOptions>().BindConfiguration(ClipSearchOptions.Section);
        // La porte du quota YouTube vit en mémoire tant que l'API tourne ; le cache des vidéos (transitoire) n'est jamais injecté dans un singleton.
        services.AddSingleton<SearchQuotaGate>();
        services.AddScoped<ClipFinder>();
        services.AddSingleton<IPermissionDeclaration, CataloguePermissionDeclaration>();
        services.AddScoped<ICatalogueStore, EfCatalogueStore>();
        services.AddScoped<ICandidateStore, EfCandidateStore>();
        services.AddScoped<IFollowedPlaylistStore, EfFollowedPlaylistStore>();
        // L'index local des suggestions prend sa propre portée à chaque appel : singleton, jamais dans la transaction d'une route.
        services.AddSingleton<ISuggestionIndex, PostgresSuggestionIndex>();
        services.AddScoped<SuggestionSearch>();
        services.AddScoped<ICandidateProposalStore, EfCandidateProposalStore>();
        services.AddScoped<ICandidateVoteStore, EfCandidateVoteStore>();
        services.AddScoped<ICatalogueQueries, EfCatalogueQueries>();
        services.AddScoped<ITrackDirectory, EfTrackDirectory>();
        services.AddScoped<ITrackPreviews, DeezerTrackPreviews>();
        services.AddScoped<DeezerPlaylistSource>();
        services.AddHttpClient<ISpotifyPlaylists, SpotifyEmbedClient>((provider, client) =>
        {
            var spotify = provider.GetRequiredService<IOptionsMonitor<SpotifyOptions>>().CurrentValue;
            client.BaseAddress = spotify.EffectiveAddress();
            client.Timeout = spotify.EffectiveTimeout();
            client.DefaultRequestHeaders.UserAgent.ParseAdd("Mozilla/5.0 (compatible; InSeconds)");
        });
        services.AddScoped<SpotifyPlaylistSource>();
        services.AddScoped<IPlaylistSource, PlaylistSourceRouter>();
        services.AddScoped<EfTrackWaveforms>();
        services.AddScoped<ITrackWaveforms, LoggedTrackWaveforms>();
        services.AddSingleton<CatalogueTelemetry>();
        services.AddScoped<WaveformCalculator>();
        services.AddScoped<IWaveformLock, PostgresWaveformLock>();
        // L'usage des morceaux est fourni par chaque mode (ITrackUsage, ajouté, jamais remplacé) ; Catalogue les réunit.
        services.AddScoped<ITrackPoolUsage, TrackPoolUsage>();
        services.AddScheduledJob<RefreshPreviewsJob>(RefreshPreviewsJob.Id, RefreshPreviewsJob.DefaultCron);
        services.AddScheduledJob<RecheckMissingPreviewsJob>(RecheckMissingPreviewsJob.Id, RecheckMissingPreviewsJob.DefaultCron, signalHealthchecks: false);
        services.AddScheduledJob<SuggestNewTracksJob>(SuggestNewTracksJob.Id, SuggestNewTracksJob.DefaultCron);
        services.AddScheduledJob<FindClipsJob>(FindClipsJob.Id, FindClipsJob.DefaultCron);
        services.AddScheduledJob<CheckClipsJob>(CheckClipsJob.Id, CheckClipsJob.DefaultCron);
        services.AddScheduledJob<PurgeSuggestionIndexJob>(PurgeSuggestionIndexJob.Id, PurgeSuggestionIndexJob.DefaultCron, signalHealthchecks: false);
        services.AddHostedService<YoutubeOptionsStartupCheck>();
        services.AddScheduledJob<RereadArtistFansJob>(RereadArtistFansJob.Id, RereadArtistFansJob.DefaultCron, signalHealthchecks: false);
        services.AddExceptionHandler<TrackConflictExceptionHandler>();
        return services;
    }

    /// <summary>
    /// Catalogue contribue aux droits d'un joueur (ses propositions de morceaux). Enregistré par <c>ApiComposition.AddPlayerDataContributors</c>,
    /// partagé par l'API et la commande de secours, jamais par <see cref="AddCatalogue"/>.
    /// </summary>
    public static IServiceCollection AddCataloguePlayerData(this IServiceCollection services) =>
        services.AddScoped<IPlayerDataContributor, CataloguePlayerData>();
}
