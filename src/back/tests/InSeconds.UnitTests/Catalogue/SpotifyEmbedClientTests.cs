using System.Diagnostics.Metrics;
using System.Net;
using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Modules.Catalogue.Persistence.Conversion;
using InSeconds.Api.Modules.Catalogue.Persistence.Spotify;
using InSeconds.Deezer;
using InSeconds.UnitTests.Support;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Time.Testing;

namespace InSeconds.UnitTests.Catalogue;

/// <summary>La lecture de la page Spotify face au réseau : chaque échec se dit « indisponible », se journalise sans le lien et se compte ; une réussite reste en mémoire.</summary>
public sealed class SpotifyEmbedClientTests : IDisposable
{
    private const string Id = "37i9dQZF1DX8a1tdzq5tbM";

    private const string Page =
        """<html><script id="__NEXT_DATA__" type="application/json">{"props":{"pageProps":{"state":{"data":{"entity":{"name":"Mix","trackList":[{"title":"T","subtitle":"A"}]}}}}}}</script></html>""";

    private readonly ServiceProvider _services = new ServiceCollection().AddMetrics().BuildServiceProvider();
    private readonly CapturingLogger<SpotifyEmbedClient> _logger = new();
    private readonly List<string> _failures = [];
    private readonly MeterListener _listener = new();
    private readonly CatalogueTelemetry _telemetry;
    private readonly FakeTimeProvider _time = new(new DateTimeOffset(2026, 3, 4, 5, 6, 0, TimeSpan.Zero));

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    public SpotifyEmbedClientTests()
    {
        var factory = _services.GetRequiredService<IMeterFactory>();
        // Seulement les instruments de cette fabrique : un écouteur voit sinon les mesures des tests parallèles.
        _listener.InstrumentPublished = (instrument, listener) =>
        {
            if (instrument.Meter.Scope == factory && instrument.Name == CatalogueTelemetry.SpotifyFailuresName)
                listener.EnableMeasurementEvents(instrument);
        };
        _listener.SetMeasurementEventCallback<long>((_, value, tags, _) =>
        {
            if (value == 0)
                return;
            foreach (var tag in tags)
                _failures.Add($"{tag.Value}");
        });
        _listener.Start();
        _telemetry = new CatalogueTelemetry(factory, _time);
    }

    public void Dispose()
    {
        _listener.Dispose();
        _services.Dispose();
    }

    [Theory]
    [InlineData(HttpStatusCode.InternalServerError)]
    [InlineData(HttpStatusCode.TooManyRequests)]
    [InlineData(HttpStatusCode.Forbidden)]
    public async Task UneErreurHttp_EstIndisponible_JournaliseeEtComptee(HttpStatusCode status)
    {
        var lookup = await Client(_ => new HttpResponseMessage(status)).ReadAsync(Id, Ct);

        Assert.IsType<SourceLookup.Unavailable>(lookup);
        Assert.Equal(["http"], _failures);
        Assert.Equal(new SpotifyFailureResponse(_time.GetUtcNow(), "http"), _telemetry.LastSpotifyFailure);
        AssertOneWarningWithoutTheId();
    }

    [Fact]
    public async Task Un404_EstIntrouvable_SansJournalNiCompte()
    {
        var lookup = await Client(_ => new HttpResponseMessage(HttpStatusCode.NotFound)).ReadAsync(Id, Ct);

        Assert.IsType<SourceLookup.NotFound>(lookup);
        Assert.Empty(_failures);
        Assert.Empty(_logger.Entries);
    }

    [Fact]
    public async Task UneCoupureReseau_EstIndisponible_JournaliseeEtComptee()
    {
        var lookup = await Client(_ => throw new HttpRequestException($"Connexion refusée pour {Id}")).ReadAsync(Id, Ct);

        Assert.IsType<SourceLookup.Unavailable>(lookup);
        Assert.Equal(["network"], _failures);
        AssertOneWarningWithoutTheId();
    }

    [Fact]
    public async Task UnDelaiDepasse_EstIndisponible_JournaliseEtCompte()
    {
        var lookup = await Client(_ => throw new TaskCanceledException()).ReadAsync(Id, Ct);

        Assert.IsType<SourceLookup.Unavailable>(lookup);
        Assert.Equal(["timeout"], _failures);
        AssertOneWarningWithoutTheId();
    }

    [Fact]
    public async Task LAnnulationParLAppelant_EstRelancee_SansRienCompter()
    {
        using var cancel = new CancellationTokenSource();
        await cancel.CancelAsync();
        var client = Client(_ => new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(Page) });

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => client.ReadAsync(Id, cancel.Token));

        Assert.Empty(_failures);
        Assert.Empty(_logger.Entries);
    }

    [Fact]
    public async Task UnePageSansLaFormeAttendue_EstIndisponible_Comptee()
    {
        var lookup = await Client(_ => new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("<html>autre chose</html>") }).ReadAsync(Id, Ct);

        Assert.IsType<SourceLookup.Unavailable>(lookup);
        Assert.Equal(["unreadable"], _failures);
        AssertOneWarningWithoutTheId();
    }

    [Fact]
    public async Task UneLectureReussie_ResteEnMemoire_UnEchecNon()
    {
        var calls = 0;
        var client = Client(_ => ++calls == 1
            ? throw new HttpRequestException()
            : new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(Page) });

        Assert.IsType<SourceLookup.Unavailable>(await client.ReadAsync(Id, Ct));
        Assert.IsType<SourceLookup.Found>(await client.ReadAsync(Id, Ct));
        Assert.IsType<SourceLookup.Found>(await client.ReadAsync(Id, Ct));

        Assert.Equal(2, calls);
    }

    private SpotifyEmbedClient Client(Func<HttpRequestMessage, HttpResponseMessage> answer)
    {
        var http = new HttpClient(new StubHttpHandler((request, ct) =>
        {
            // Comme le vrai transport : la demande annulée lève.
            ct.ThrowIfCancellationRequested();
            return Task.FromResult(answer(request));
        }))
        { BaseAddress = new Uri("https://spotify.test") };
        return new SpotifyEmbedClient(http, new DeezerCache(), new FixedOptionsMonitor<DeezerOptions>(new DeezerOptions()), _telemetry, _logger);
    }

    private void AssertOneWarningWithoutTheId()
    {
        var entry = Assert.Single(_logger.Entries);
        Assert.Equal(LogLevel.Warning, entry.Level);
        Assert.DoesNotContain(Id, entry.Message, StringComparison.Ordinal);
        Assert.Null(entry.Exception);
    }
}
