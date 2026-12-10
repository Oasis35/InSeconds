using InSeconds.YouTube;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;

namespace InSeconds.UnitTests.YouTube;

/// <summary>Le cache des lectures de vidéos : 24 h, un seul appel groupé, valeur périmée servie seulement en panne, vidéo disparue retirée.</summary>
public class VideoDetailsCacheTests
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private static VideoDetails Video(string id) => new(id, "t", "c", 10, 200, null, true);

    private sealed class FakeSource : IVideoDetailsSource
    {
        public int Calls { get; private set; }

        public List<IReadOnlyCollection<string>> Requests { get; } = [];

        public HashSet<string> Missing { get; } = [];

        public VideoDetailsLookup? Forced { get; set; }

        public bool IsConfigured => true;

        public Task<VideoDetailsLookup> GetVideosAsync(IReadOnlyCollection<string> videoIds, CancellationToken ct = default)
        {
            Calls++;
            Requests.Add(videoIds);
            VideoDetailsLookup result = Forced
                ?? new VideoDetailsLookup.Found([.. videoIds.Where(id => !Missing.Contains(id)).Select(Video)]);
            return Task.FromResult(result);
        }
    }

    private static (VideoDetailsCache Cache, FakeSource Source, FakeTimeProvider Time) Create()
    {
        var source = new FakeSource();
        var time = new FakeTimeProvider(new DateTimeOffset(2026, 12, 1, 12, 0, 0, TimeSpan.Zero));
        return (new VideoDetailsCache(new VideoDetailsStore(), source, time), source, time);
    }

    [Fact]
    public async Task ParLeConteneur_LaSourceNEstPasFigee_EtLesEntreesSontPartagees()
    {
        var config = new Microsoft.Extensions.Configuration.ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { ["YouTube:ResilienceEnabled"] = "false" }).Build();
        var services = new Microsoft.Extensions.DependencyInjection.ServiceCollection();
        services.AddSingleton<TimeProvider>(new FakeTimeProvider());
        services.AddYouTube(config);
        await using var provider = services.BuildServiceProvider();

        var first = provider.GetRequiredService<VideoDetailsCache>();
        var second = provider.GetRequiredService<VideoDetailsCache>();
        Assert.NotSame(first, second);
        Assert.NotSame(provider.GetRequiredService<IVideoDetailsSource>(), provider.GetRequiredService<IVideoDetailsSource>());
        Assert.Same(provider.GetRequiredService<VideoDetailsStore>(), provider.GetRequiredService<VideoDetailsStore>());

        first.Prime([Video("a")]);
        var result = await second.GetAsync(["a"], Ct);
        Assert.Equal("a", result.Videos["a"].Details.VideoId);
    }

    [Fact]
    public async Task Relire_ForceLAppel_MemeSiLeCacheEstFrais()
    {
        var (cache, source, _) = Create();
        await cache.GetAsync(["a"], Ct);

        var result = await cache.RefreshAsync(["a"], Ct);

        Assert.Equal(2, source.Calls);
        Assert.False(result.Videos["a"].Stale);
    }

    [Fact]
    public async Task Relire_UneVideoDisparue_SortDuCache_EtLaLectureSuivanteLaRedemande()
    {
        var (cache, source, _) = Create();
        await cache.GetAsync(["a", "b"], Ct);
        source.Missing.Add("a");

        var refreshed = await cache.RefreshAsync(["a", "b"], Ct);
        var next = await cache.GetAsync(["a", "b"], Ct);

        Assert.False(refreshed.Videos.ContainsKey("a"));
        Assert.True(refreshed.Videos.ContainsKey("b"));
        Assert.Equal(3, source.Calls);
        Assert.False(next.Videos.ContainsKey("a"));
        Assert.Equal(["a"], source.Requests[^1]);
    }

    [Fact]
    public async Task Relire_EnPanneOuQuotaEpuise_NeChangeRienAuCache_EtNeSertRien()
    {
        var (cache, source, _) = Create();
        await cache.GetAsync(["a"], Ct);

        source.Forced = new VideoDetailsLookup.QuotaExceeded();
        var quota = await cache.RefreshAsync(["a"], Ct);
        source.Forced = new VideoDetailsLookup.Unavailable();
        var down = await cache.RefreshAsync(["a"], Ct);
        source.Forced = null;
        var calls = source.Calls;
        var after = await cache.GetAsync(["a"], Ct);

        Assert.True(quota.QuotaExceeded);
        Assert.Empty(quota.Videos);
        Assert.True(down.Unavailable);
        Assert.Empty(down.Videos);
        Assert.Equal(calls, source.Calls);
        Assert.True(after.Videos.ContainsKey("a"));
    }

    [Fact]
    public async Task Relire_SansIdentifiant_NAppellePersonne()
    {
        var (cache, source, _) = Create();

        var result = await cache.RefreshAsync([], Ct);

        Assert.Empty(result.Videos);
        Assert.Equal(0, source.Calls);
    }

    [Fact]
    public async Task DeuxLecturesDeSuite_UnSeulAppel()
    {
        var (cache, source, _) = Create();

        await cache.GetAsync(["a"], Ct);
        var second = await cache.GetAsync(["a"], Ct);

        Assert.Equal(1, source.Calls);
        Assert.False(second.Videos["a"].Stale);
    }

    [Fact]
    public async Task QuaranteIdentifiantsManquants_UnSeulAppelGroupe()
    {
        var (cache, source, _) = Create();
        var ids = Enumerable.Range(0, 40).Select(i => $"id{i}").ToList();

        var result = await cache.GetAsync(ids, Ct);

        Assert.Equal(1, source.Calls);
        Assert.Equal(40, source.Requests[0].Count);
        Assert.Equal(40, result.Videos.Count);
    }

    [Fact]
    public async Task SeulsLesManquantsSontDemandes()
    {
        var (cache, source, _) = Create();
        await cache.GetAsync(["a"], Ct);

        await cache.GetAsync(["a", "b"], Ct);

        Assert.Equal(["b"], source.Requests[1]);
    }

    [Fact]
    public async Task Apres24Heures_UnNouvelAppel()
    {
        var (cache, source, time) = Create();
        await cache.GetAsync(["a"], Ct);

        time.Advance(TimeSpan.FromHours(24) + TimeSpan.FromSeconds(1));
        var result = await cache.GetAsync(["a"], Ct);

        Assert.Equal(2, source.Calls);
        Assert.False(result.Videos["a"].Stale);
    }

    [Fact]
    public async Task Prime_EviteLAppel()
    {
        var (cache, source, _) = Create();
        cache.Prime([Video("a")]);

        var result = await cache.GetAsync(["a"], Ct);

        Assert.Equal(0, source.Calls);
        Assert.Equal("a", result.Videos["a"].Details.VideoId);
    }

    [Fact]
    public async Task PanneAvecValeurDe30Heures_ServieEnPerimee_AvecSaDateDeLecture()
    {
        var (cache, source, time) = Create();
        await cache.GetAsync(["a"], Ct);
        var readAt = time.GetUtcNow();
        time.Advance(TimeSpan.FromHours(30));
        source.Forced = new VideoDetailsLookup.Unavailable();

        var result = await cache.GetAsync(["a"], Ct);

        Assert.True(result.Unavailable);
        Assert.True(result.Videos["a"].Stale);
        Assert.Equal(readAt, result.Videos["a"].ReadAt);
    }

    [Fact]
    public async Task QuotaAtteintAvecValeurPerimee_ServieEnPerimee()
    {
        var (cache, source, time) = Create();
        await cache.GetAsync(["a"], Ct);
        time.Advance(TimeSpan.FromHours(30));
        source.Forced = new VideoDetailsLookup.QuotaExceeded();

        var result = await cache.GetAsync(["a"], Ct);

        Assert.True(result.QuotaExceeded);
        Assert.False(result.Unavailable);
        Assert.True(result.Videos["a"].Stale);
    }

    [Fact]
    public async Task PanneAvecValeurDe8Jours_Absente()
    {
        var (cache, source, time) = Create();
        await cache.GetAsync(["a"], Ct);
        time.Advance(TimeSpan.FromDays(8));
        source.Forced = new VideoDetailsLookup.Unavailable();

        var result = await cache.GetAsync(["a"], Ct);

        Assert.Empty(result.Videos);
        Assert.True(result.Unavailable);
    }

    [Fact]
    public async Task VideoDisparue_AbsenteDuResultat_EtRetireeDuCache()
    {
        var (cache, source, time) = Create();
        await cache.GetAsync(["a"], Ct);
        time.Advance(TimeSpan.FromHours(25));
        source.Missing.Add("a");

        var result = await cache.GetAsync(["a"], Ct);
        Assert.Empty(result.Videos);

        // Retirée du cache : une panne ne ressort pas l'ancienne valeur.
        source.Missing.Clear();
        source.Forced = new VideoDetailsLookup.Unavailable();
        var afterOutage = await cache.GetAsync(["a"], Ct);
        Assert.Empty(afterOutage.Videos);
    }

    [Fact]
    public async Task QuotaEtPanne_SontRapportes()
    {
        var (cache, source, _) = Create();
        source.Forced = new VideoDetailsLookup.QuotaExceeded();
        var quota = await cache.GetAsync(["a"], Ct);
        source.Forced = new VideoDetailsLookup.Unavailable();
        var down = await cache.GetAsync(["b"], Ct);

        Assert.True(quota.QuotaExceeded);
        Assert.False(quota.Unavailable);
        Assert.True(down.Unavailable);
        Assert.False(down.QuotaExceeded);
    }

    [Fact]
    public async Task PanneNonCachee_AucunePanneNEstMemorisee()
    {
        var (cache, source, _) = Create();
        source.Forced = new VideoDetailsLookup.Unavailable();
        await cache.GetAsync(["a"], Ct);
        source.Forced = null;

        var result = await cache.GetAsync(["a"], Ct);

        Assert.Equal(2, source.Calls);
        Assert.True(result.Videos.ContainsKey("a"));
    }
}
