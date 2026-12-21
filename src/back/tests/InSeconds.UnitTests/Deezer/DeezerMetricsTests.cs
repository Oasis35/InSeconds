using System.Diagnostics.Metrics;
using InSeconds.Deezer;
using InSeconds.UnitTests.Support;
using Microsoft.Extensions.Options;

namespace InSeconds.UnitTests.Deezer;

/// <summary>
/// De quoi surveiller le quota de Deezer (piège 16) et la mémoire des adresses (piège 14) : un compteur par issue du budget, un par résultat de la
/// mémoire, et un journal unique quand les adresses n'ont plus de date lisible.
/// </summary>
public class DeezerMetricsTests : IDisposable
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private readonly RecordingMeterFactory _factory = new();
    private readonly DeezerMetrics _metrics;
    private readonly MeterListener _listener = new();
    private readonly List<(string Instrument, string? Tag, double Value)> _measurements = [];

    public DeezerMetricsTests()
    {
        _metrics = new DeezerMetrics(_factory);
        // Les classes de tests tournent en parallèle : on n'écoute que les instruments de cette fabrique (Meter.Scope).
        _listener.InstrumentPublished = (instrument, listener) =>
        {
            if (ReferenceEquals(instrument.Meter.Scope, _factory))
                listener.EnableMeasurementEvents(instrument);
        };
        _listener.SetMeasurementEventCallback<long>((instrument, value, tags, _) => Record(instrument, value, tags));
        _listener.SetMeasurementEventCallback<double>((instrument, value, tags, _) => Record(instrument, value, tags));
        _listener.Start();
    }

    private void Record(Instrument instrument, double value, ReadOnlySpan<KeyValuePair<string, object?>> tags)
    {
        lock (_measurements)
            _measurements.Add((instrument.Name, tags.Length > 0 ? tags[0].Value?.ToString() : null, value));
    }

    private int Count(string instrument, string tag)
    {
        lock (_measurements)
            return _measurements.Count(m => m.Instrument == instrument && m.Tag == tag);
    }

    private static string SignedUrl(DateTimeOffset expiry) => $"https://cdnt-preview.dzcdn.net/a.mp3?hdnea=exp={expiry.ToUnixTimeSeconds()}~hmac=abc";

    private PreviewUrlCache Cache(CapturingLogger<PreviewUrlCache>? logger = null) =>
        new(new DeezerCache(), new FixedOptionsMonitor<DeezerOptions>(new DeezerOptions()), TimeProvider.System, _metrics, logger);

    [Fact]
    public async Task Substitution_UneSerieParIssue()
    {
        var found = new DeezerTrack(2, "A", "T", "https://p/x.mp3", null, null, 1, 1);
        async Task Run(ITrackIsrcLookup isrc, ITrackSearch search, string? code = null) =>
            await new PlayableVersionFinder(isrc, search, _metrics).FindAsync(new PlayableVersionQuery(1, "A", "T", null, code), Ct);

        await Run(new Isrc(new TrackMetadataLookup.Found(found)), new Search(new SearchLookup.Found([])), "FRZ039800212");
        await Run(new Isrc(new TrackMetadataLookup.NotFound()), new Search(new SearchLookup.Found([found])));
        await Run(new Isrc(new TrackMetadataLookup.NotFound()), new Search(new SearchLookup.Found([])));
        await Run(new Isrc(new TrackMetadataLookup.NotFound()), new Search(new SearchLookup.Unavailable()));

        Assert.Equal(1, Count(DeezerMetrics.SubstitutionName, DeezerMetrics.SameIsrc));
        Assert.Equal(1, Count(DeezerMetrics.SubstitutionName, DeezerMetrics.CloseVersion));
        Assert.Equal(1, Count(DeezerMetrics.SubstitutionName, DeezerMetrics.NoneFound));
        Assert.Equal(1, Count(DeezerMetrics.SubstitutionName, DeezerMetrics.Unavailable));
    }

    private sealed class Isrc(TrackMetadataLookup answer) : ITrackIsrcLookup
    {
        public Task<TrackMetadataLookup> GetTrackByIsrcAsync(string isrc, CancellationToken ct = default) => Task.FromResult(answer);
    }

    private sealed class Search(SearchLookup answer) : ITrackSearch
    {
        public Task<SearchLookup> SearchAsync(string query, int limit, CancellationToken ct = default) => Task.FromResult(answer);
    }

    [Fact]
    public void ChaqueSerieExisteAZeroDesLeDemarrage_PourQueLePremierEvenementSoitCompte()
    {
        using var factory = new RecordingMeterFactory();
        var zeros = new List<(string Instrument, string? Tag)>();
        using var listener = new MeterListener
        {
            InstrumentPublished = (instrument, l) =>
            {
                if (ReferenceEquals(instrument.Meter.Scope, factory))
                    l.EnableMeasurementEvents(instrument);
            },
        };
        listener.SetMeasurementEventCallback<long>((instrument, value, tags, _) =>
        {
            if (value == 0)
                zeros.Add((instrument.Name, tags.Length > 0 ? tags[0].Value?.ToString() : null));
        });
        listener.Start();

        _ = new DeezerMetrics(factory);

        Assert.Equal(
            [DeezerMetrics.Passed, DeezerMetrics.Queued, DeezerMetrics.Refused],
            zeros.Where(z => z.Instrument == DeezerMetrics.RequestsName).Select(z => z.Tag));
        Assert.Equal(
            [DeezerMetrics.Hit, DeezerMetrics.Joined, DeezerMetrics.Miss, DeezerMetrics.Stored, DeezerMetrics.NotKept],
            zeros.Where(z => z.Instrument == DeezerMetrics.PreviewCacheName).Select(z => z.Tag));
    }

    [Fact]
    public async Task Budget_CompteChaqueIssue_PasseEnFileOuRefuse()
    {
        const int permits = DeezerOptions.MinRequestsPerWindow;
        const int queue = DeezerOptions.MinMaxQueuedRequests;
        var options = new DeezerOptions { RequestsPerWindow = permits, MaxQueuedRequests = queue, RequestWindowSeconds = 2 };
        using var budget = new DeezerRequestBudget(new FixedOptionsMonitor<DeezerOptions>(options), _metrics);

        for (var i = 0; i < permits; i++)
            Assert.True(await budget.TryAcquireAsync(Ct));
        var queued = Enumerable.Range(0, queue).Select(_ => budget.TryAcquireAsync(Ct).AsTask()).ToList();
        Assert.False(await budget.TryAcquireAsync(Ct));
        Assert.All(await Task.WhenAll(queued).WaitAsync(TimeSpan.FromSeconds(10), Ct), Assert.True);

        Assert.Equal(permits, Count(DeezerMetrics.RequestsName, DeezerMetrics.Passed));
        Assert.Equal(queue, Count(DeezerMetrics.RequestsName, DeezerMetrics.Queued));
        Assert.Equal(1, Count(DeezerMetrics.RequestsName, DeezerMetrics.Refused));
        // L'attente des appels mis en file est mesurée, et elle seule : une mesure par appel en file.
        lock (_measurements)
            Assert.Equal(queue, _measurements.Count(m => m.Instrument == DeezerMetrics.BudgetWaitName));
    }

    [Fact]
    public async Task Memoire_CompteHitMissJoinedEtCeQuiEstGarde()
    {
        var url = SignedUrl(DateTimeOffset.UtcNow.AddMinutes(15));
        var release = new TaskCompletionSource<PreviewLookup>(TaskCreationOptions.RunContinuationsAsynchronously);
        var cache = Cache();

        var first = cache.GetAsync(1, _ => release.Task, Ct);
        var second = cache.GetAsync(1, _ => release.Task, Ct);
        release.SetResult(new PreviewLookup.Found(url));
        await Task.WhenAll(first, second);
        await cache.GetAsync(1, _ => release.Task, Ct);

        Assert.Equal(1, Count(DeezerMetrics.PreviewCacheName, DeezerMetrics.Miss));
        Assert.Equal(1, Count(DeezerMetrics.PreviewCacheName, DeezerMetrics.Joined));
        Assert.Equal(1, Count(DeezerMetrics.PreviewCacheName, DeezerMetrics.Stored));
        Assert.Equal(1, Count(DeezerMetrics.PreviewCacheName, DeezerMetrics.Hit));
        Assert.Equal(0, Count(DeezerMetrics.PreviewCacheName, DeezerMetrics.NotKept));
    }

    [Fact]
    public async Task UneAdresseSansDate_EstCompteeNonGardee_EtJournalSeulementLaPremiereFois()
    {
        var logger = new CapturingLogger<PreviewUrlCache>();
        var cache = Cache(logger);
        Task<PreviewLookup> Fetch(CancellationToken _) => Task.FromResult<PreviewLookup>(new PreviewLookup.Found("https://cdn.example/a.mp3?hdnea=sans-date"));

        await cache.GetAsync(1, Fetch, Ct);
        await cache.GetAsync(2, Fetch, Ct);
        await cache.GetAsync(3, Fetch, Ct);

        Assert.Equal(3, Count(DeezerMetrics.PreviewCacheName, DeezerMetrics.NotKept));
        var warning = Assert.Single(logger.Entries);
        Assert.Equal(1229, warning.EventId.Id);
        Assert.Equal(Microsoft.Extensions.Logging.LogLevel.Warning, warning.Level);
    }

    [Fact]
    public async Task UneAdresseDatee_MaisTropProcheDeSonExpiration_EstNonGardee_SansAlerteDeFormat()
    {
        var logger = new CapturingLogger<PreviewUrlCache>();
        var cache = Cache(logger);

        await cache.GetAsync(1, _ => Task.FromResult<PreviewLookup>(new PreviewLookup.Found(SignedUrl(DateTimeOffset.UtcNow.AddMinutes(5)))), Ct);

        Assert.Equal(1, Count(DeezerMetrics.PreviewCacheName, DeezerMetrics.NotKept));
        Assert.Empty(logger.Entries);
    }

    public void Dispose()
    {
        _listener.Dispose();
        _factory.Dispose();
        GC.SuppressFinalize(this);
    }

    private sealed class RecordingMeterFactory : IMeterFactory
    {
        private readonly List<Meter> _meters = [];

        public Meter Create(MeterOptions options)
        {
            var meter = new Meter(options.Name, options.Version, options.Tags, scope: this);
            _meters.Add(meter);
            return meter;
        }

        public void Dispose()
        {
            foreach (var meter in _meters)
                meter.Dispose();
        }
    }
}
