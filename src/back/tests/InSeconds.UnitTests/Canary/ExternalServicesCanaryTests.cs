using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Modules.Catalogue.Persistence.AppleMusic;
using InSeconds.Api.Modules.Catalogue.Persistence.Conversion;
using InSeconds.Api.Modules.Catalogue.Persistence.Spotify;
using InSeconds.Deezer;
using InSeconds.MusicBrainz;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace InSeconds.UnitTests.Canary;

/// <summary>
/// La veille des services externes : les <b>vrais</b> Spotify, Apple Music, Deezer et MusicBrainz répondent-ils encore dans la forme que le code sait lire ? Jamais lancés avec
/// les autres tests (<c>Explicit</c>) : seul le workflow hebdomadaire <c>veille.yml</c> les demande. Ils ne téléchargent ni audio ni image et ne gardent rien.
/// Une panne passagère est rejouée deux fois avant d'échouer ; un échec qui reste est à regarder (service en panne, bloqué pour le runner, ou forme changée).
/// </summary>
public sealed class ExternalServicesCanaryTests
{
    /// <summary>« Today's Top Hits », playlist publique tenue par Spotify.</summary>
    private const string SpotifyPlaylistId = "37i9dQZF1DXcBWIGoYBM5M";

    /// <summary>« Tubes du moment », playlist publique tenue par Apple Music.</summary>
    private const string AppleMusicPlaylistId = "pl.f4d106fed2bd41149aaacabb233eb5eb";

    /// <summary>Daft Punk, « Harder, Better, Faster, Stronger » chez Deezer.</summary>
    private const long DeezerTrackId = 3135556;

    /// <summary>L'ISRC d'un enregistrement de Daft Punk connu de MusicBrainz (« Get Lucky »).</summary>
    private const string Isrc = "USQX91300108";

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact(Explicit = true)]
    public async Task Spotify_RendEncoreLesMorceauxDUnePlaylist()
    {
        await using var services = Services();
        var client = services.GetRequiredService<ISpotifyPlaylists>();

        var lookup = await Retry(() => client.ReadFreshAsync(SpotifyPlaylistId, Ct), r => r is SourceLookup.Unavailable);

        var playlist = Assert.IsType<SourceLookup.Found>(lookup).Playlist;
        Assert.NotEmpty(playlist.Title);
        Assert.NotEmpty(playlist.Tracks);
        Assert.NotNull(playlist.CoverUrl);
    }

    [Fact(Explicit = true)]
    public async Task AppleMusic_RendEncoreLesMorceauxDUnePlaylist()
    {
        await using var services = Services();
        var client = services.GetRequiredService<IAppleMusicPlaylists>();

        var lookup = await Retry(() => client.ReadFreshAsync(AppleMusicPlaylistId, Ct), r => r is SourceLookup.Unavailable);

        var playlist = Assert.IsType<SourceLookup.Found>(lookup).Playlist;
        Assert.NotEmpty(playlist.Title);
        Assert.NotEmpty(playlist.Tracks);
        Assert.NotNull(playlist.CoverUrl);
    }

    [Fact(Explicit = true)]
    public async Task Deezer_RendEncoreUnMorceauSonExtraitEtUneRecherche()
    {
        await using var services = Services();
        var deezer = services.GetRequiredService<DeezerClient>();

        var track = await Retry(() => deezer.GetTrackAsync(DeezerTrackId, Ct), r => r is TrackMetadataLookup.Unavailable);
        var preview = await Retry(() => deezer.GetPreviewAsync(DeezerTrackId, Ct), r => r is PreviewLookup.Unavailable);
        var search = await Retry(() => deezer.SearchAsync("daft punk", 5, Ct), r => r is SearchLookup.Unavailable);

        Assert.IsType<TrackMetadataLookup.Found>(track);
        Assert.IsType<PreviewLookup.Found>(preview);
        Assert.NotEmpty(Assert.IsType<SearchLookup.Found>(search).Tracks);
    }

    [Fact(Explicit = true)]
    public async Task MusicBrainz_RendEncoreUnEnregistrementParSonIsrc()
    {
        await using var services = Services();
        var lookup = services.GetRequiredService<IRecordingLookup>();

        var recording = await Retry(() => lookup.LookupAsync(Isrc, Ct), r => r is RecordingLookup.Unavailable);

        Assert.NotNull(Assert.IsType<RecordingLookup.Found>(recording).Year);
    }

    /// <summary>Les clients tels que l'application les compose (Spotify et Apple Music : la même adresse et le même <c>User-Agent</c> que <c>CatalogueModule</c>).</summary>
    private static ServiceProvider Services()
    {
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddDeezer(new ConfigurationBuilder().Build());
        services.AddMusicBrainz();
        services.AddSingleton<CatalogueTelemetry>();
        services.AddHttpClient<ISpotifyPlaylists, SpotifyEmbedClient>(client =>
        {
            client.BaseAddress = new Uri(SpotifyOptions.DefaultAddress);
            client.Timeout = TimeSpan.FromSeconds(SpotifyOptions.DefaultTimeoutSeconds);
            client.DefaultRequestHeaders.UserAgent.ParseAdd("Mozilla/5.0 (compatible; InSeconds)");
        });
        services.AddHttpClient<IAppleMusicPlaylists, AppleMusicPageClient>(client =>
        {
            client.BaseAddress = new Uri(AppleMusicOptions.DefaultAddress);
            client.Timeout = TimeSpan.FromSeconds(AppleMusicOptions.DefaultTimeoutSeconds);
            client.MaxResponseContentBufferSize = AppleMusicPageClient.MaxPageBytes;
            client.DefaultRequestHeaders.UserAgent.ParseAdd("Mozilla/5.0 (compatible; InSeconds)");
        });
        return services.BuildServiceProvider();
    }

    private static async Task<T> Retry<T>(Func<Task<T>> call, Func<T, bool> failed)
    {
        var result = await call();
        for (var attempt = 1; attempt < 3 && failed(result); attempt++)
        {
            await Task.Delay(TimeSpan.FromSeconds(10 * attempt), Ct);
            result = await call();
        }

        return result;
    }
}
