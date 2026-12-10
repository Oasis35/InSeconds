using System.Net;
using System.Text;
using InSeconds.UnitTests.Support;
using InSeconds.YouTube;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace InSeconds.UnitTests.YouTube;

/// <summary>Le client YouTube : recherche, lecture des vidéos par lots, quota, clé absente, et la clé qui ne sort jamais dans un journal.</summary>
public class YouTubeClientTests
{
    private const string Key = "SECRET-API-KEY-123";
    private const string QuotaBody = """{"error":{"code":403,"errors":[{"reason":"quotaExceeded"}]}}""";

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    // ---------- Recherche ----------

    [Fact]
    public async Task Recherche_DonneLesIdentifiants_EtDemandeUneVideoDeMusique()
    {
        var handler = Ok("""{"items":[{"id":{"videoId":"aaaaaaaaaaa"}},{"id":{"videoId":"bbbbbbbbbbb"}},{"id":{"kind":"youtube#channel"}}]}""");

        var lookup = await Create(handler).SearchAsync("daft punk one more time", Ct);

        Assert.Equal(["aaaaaaaaaaa", "bbbbbbbbbbb"], Assert.IsType<VideoSearchLookup.Found>(lookup).VideoIds);
        var query = handler.LastRequest!.RequestUri!.Query;
        Assert.Contains("type=video", query);
        Assert.Contains("videoCategoryId=10", query);
        Assert.Contains("maxResults=5", query);
        Assert.Contains("q=daft%20punk%20one%20more%20time", query);
        Assert.Contains("key=" + Key, query);
    }

    [Fact]
    public async Task Recherche_SansResultat_EstTrouveeVide() =>
        Assert.Empty(Assert.IsType<VideoSearchLookup.Found>(await Create(Ok("""{"items":[]}""")).SearchAsync("x", Ct)).VideoIds);

    [Fact]
    public async Task Recherche_Quota403_DonneQuotaExceeded() =>
        Assert.IsType<VideoSearchLookup.QuotaExceeded>(await Create(Status(HttpStatusCode.Forbidden, QuotaBody)).SearchAsync("x", Ct));

    [Fact]
    public async Task Recherche_LimiteJournaliere403_DonneQuotaExceeded() =>
        Assert.IsType<VideoSearchLookup.QuotaExceeded>(
            await Create(Status(HttpStatusCode.Forbidden, """{"error":{"errors":[{"reason":"dailyLimitExceeded"}]}}""")).SearchAsync("x", Ct));

    [Theory]
    [InlineData(HttpStatusCode.TooManyRequests, "")]
    [InlineData(HttpStatusCode.Forbidden, """{"error":{"errors":[{"reason":"rateLimitExceeded"}]}}""")]
    [InlineData(HttpStatusCode.Forbidden, """{"error":{"errors":[{"reason":"userRateLimitExceeded"}]}}""")]
    public async Task Recherche_DemandeDeRalentir_DonneRateLimited(HttpStatusCode status, string body) =>
        Assert.IsType<VideoSearchLookup.RateLimited>(await Create(Status(status, body)).SearchAsync("x", Ct));

    [Fact]
    public async Task Recherche_CleInvalide400_Indisponible() =>
        Assert.IsType<VideoSearchLookup.Unavailable>(
            await Create(Status(HttpStatusCode.BadRequest, """{"error":{"errors":[{"reason":"keyInvalid"}]}}""")).SearchAsync("x", Ct));

    [Fact]
    public async Task Videos_DemandeDeRalentir_Indisponible() =>
        Assert.IsType<VideoDetailsLookup.Unavailable>(await Create(Status(HttpStatusCode.TooManyRequests, "")).GetVideosAsync(["aaaaaaaaaaa"], Ct));

    [Fact]
    public async Task Videos_DureeAbsurdeEtDateIllisible_UneVideoMalFormeNeFaitPasTomberLaReponse()
    {
        var handler = Ok("""
            {"items":[
              {"id":"aaaaaaaaaaa","snippet":{"title":"T","channelTitle":"C","publishedAt":"pas une date"},"contentDetails":{"duration":"P99999999999D"},"status":{"embeddable":true}},
              {"id":"bbbbbbbbbbb","snippet":{"title":"T","channelTitle":"C"},"contentDetails":{"duration":"PT10S"},"status":{"embeddable":true}}
            ]}
            """);

        var videos = Assert.IsType<VideoDetailsLookup.Found>(await Create(handler).GetVideosAsync(["aaaaaaaaaaa", "bbbbbbbbbbb"], Ct)).Videos;

        Assert.Equal(2, videos.Count);
        Assert.Null(videos[0].DurationSeconds);
        Assert.Null(videos[0].PublishedAt);
        Assert.Equal(10, videos[1].DurationSeconds);
    }

    [Fact]
    public void ParseDuration_Debordement_EstVide() => Assert.Null(YouTubeClient.ParseDuration("P99999999999D"));

    [Theory]
    [InlineData(HttpStatusCode.Forbidden, """{"error":{"errors":[{"reason":"forbidden"}]}}""")]
    [InlineData(HttpStatusCode.ServiceUnavailable, "")]
    [InlineData(HttpStatusCode.BadRequest, """{"error":{"errors":[{"reason":"badRequest"}]}}""")]
    [InlineData(HttpStatusCode.OK, "pas du json")]
    public async Task Recherche_AutreEchec_Indisponible(HttpStatusCode status, string body) =>
        Assert.IsType<VideoSearchLookup.Unavailable>(await Create(Status(status, body)).SearchAsync("x", Ct));

    [Fact]
    public async Task Recherche_Delai_Indisponible()
    {
        var handler = new StubHttpHandler((_, _) => throw new TaskCanceledException("délai"));

        Assert.IsType<VideoSearchLookup.Unavailable>(await Create(handler).SearchAsync("x", Ct));
    }

    [Fact]
    public async Task Recherche_AnnulationDeLAppelant_EstRelancee()
    {
        using var cts = new CancellationTokenSource();
        await cts.CancelAsync();
        var handler = new StubHttpHandler((_, ct) => throw new OperationCanceledException(ct));

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => Create(handler).SearchAsync("x", cts.Token));
    }

    // ---------- Vidéos ----------

    [Fact]
    public async Task Videos_LitLesDetails_DureeVuesEtIntegration()
    {
        var handler = Ok("""
            {"items":[
              {"id":"aaaaaaaaaaa","snippet":{"title":"One More Time","channelTitle":"Daft Punk","publishedAt":"2014-06-10T14:00:00Z"},
               "statistics":{"viewCount":"123456789"},"contentDetails":{"duration":"PT3M33S"},"status":{"embeddable":true}},
              {"id":"bbbbbbbbbbb","snippet":{"title":"Autre","channelTitle":"Chaîne"},
               "statistics":{},"contentDetails":{"duration":"PT1H2M3S"},"status":{"embeddable":false}}
            ]}
            """);

        var lookup = await Create(handler).GetVideosAsync(["aaaaaaaaaaa", "bbbbbbbbbbb"], Ct);

        var videos = Assert.IsType<VideoDetailsLookup.Found>(lookup).Videos;
        Assert.Equal(new VideoDetails("aaaaaaaaaaa", "One More Time", "Daft Punk", 123456789, 213, new DateTimeOffset(2014, 6, 10, 14, 0, 0, TimeSpan.Zero), true), videos[0]);
        Assert.Equal(("bbbbbbbbbbb", null, 3723, false), (videos[1].VideoId, videos[1].Views, videos[1].DurationSeconds, videos[1].Embeddable));
        Assert.Null(videos[1].PublishedAt);
        var query = handler.LastRequest!.RequestUri!.Query;
        Assert.Contains("id=aaaaaaaaaaa,bbbbbbbbbbb", Uri.UnescapeDataString(query));
        Assert.Contains("part=snippet", query);
        Assert.Contains("key=" + Key, query);
    }

    [Fact]
    public async Task Videos_UneVideoAbsenteDeLaReponse_EstAbsenteDuResultat()
    {
        var handler = Ok("""{"items":[{"id":"aaaaaaaaaaa","snippet":{"title":"T","channelTitle":"C"},"contentDetails":{"duration":"PT10S"},"status":{"embeddable":true}}]}""");

        var lookup = await Create(handler).GetVideosAsync(["aaaaaaaaaaa", "zzzzzzzzzzz"], Ct);

        Assert.Equal(["aaaaaaaaaaa"], Assert.IsType<VideoDetailsLookup.Found>(lookup).Videos.Select(v => v.VideoId));
    }

    [Fact]
    public async Task Videos_DureeInexploitable_EstVide()
    {
        var handler = Ok("""{"items":[{"id":"aaaaaaaaaaa","snippet":{"title":"T","channelTitle":"C"},"contentDetails":{"duration":"P0D"},"status":{"embeddable":true}}]}""");

        var lookup = await Create(handler).GetVideosAsync(["aaaaaaaaaaa"], Ct);

        Assert.Null(Assert.IsType<VideoDetailsLookup.Found>(lookup).Videos[0].DurationSeconds);
    }

    [Fact]
    public async Task Videos_CentVingtIdentifiants_TroisAppels()
    {
        var calls = 0;
        var handler = new StubHttpHandler((_, _) =>
        {
            Interlocked.Increment(ref calls);
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("""{"items":[]}""", Encoding.UTF8, "application/json") });
        });
        var ids = Enumerable.Range(0, 120).Select(i => $"id{i:D9}").ToList();

        var lookup = await Create(handler).GetVideosAsync(ids, Ct);

        Assert.Empty(Assert.IsType<VideoDetailsLookup.Found>(lookup).Videos);
        Assert.Equal(3, calls);
    }

    [Fact]
    public async Task Videos_UnLotEnQuota_TouteLaLectureEstEnQuota()
    {
        var calls = 0;
        var handler = new StubHttpHandler((_, _) =>
        {
            var first = Interlocked.Increment(ref calls) == 1;
            return Task.FromResult(new HttpResponseMessage(first ? HttpStatusCode.OK : HttpStatusCode.Forbidden)
            {
                Content = new StringContent(first ? """{"items":[]}""" : QuotaBody, Encoding.UTF8, "application/json"),
            });
        });
        var ids = Enumerable.Range(0, 60).Select(i => $"id{i:D9}").ToList();

        Assert.IsType<VideoDetailsLookup.QuotaExceeded>(await Create(handler).GetVideosAsync(ids, Ct));
    }

    [Theory]
    [InlineData(HttpStatusCode.InternalServerError)]
    [InlineData(HttpStatusCode.Forbidden)]
    public async Task Videos_Echec_Indisponible(HttpStatusCode status) =>
        Assert.IsType<VideoDetailsLookup.Unavailable>(await Create(Status(status, "{}")).GetVideosAsync(["aaaaaaaaaaa"], Ct));

    [Fact]
    public async Task Videos_AucunIdentifiant_AucunAppel()
    {
        var handler = Ok("""{"items":[]}""");

        Assert.Empty(Assert.IsType<VideoDetailsLookup.Found>(await Create(handler).GetVideosAsync([], Ct)).Videos);
        Assert.Null(handler.LastRequest);
    }

    // ---------- Clé absente ----------

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public async Task CleAbsente_NonConfigure_EtAucunAppelReseau(string? key)
    {
        var handler = Ok("""{"items":[]}""");
        var client = Create(handler, key);

        Assert.False(client.IsConfigured);
        Assert.IsType<VideoSearchLookup.Unavailable>(await client.SearchAsync("x", Ct));
        Assert.IsType<VideoDetailsLookup.Unavailable>(await client.GetVideosAsync(["aaaaaaaaaaa"], Ct));
        Assert.Null(handler.LastRequest);
    }

    [Fact]
    public void CleRenseignee_EstConfigure() => Assert.True(Create(Ok("{}")).IsConfigured);

    // ---------- Nouvelles tentatives et journaux (par le vrai enregistrement) ----------

    [Fact]
    public async Task Recherche_EnPanne_AucuneNouvelleTentative()
    {
        var calls = 0;
        using var provider = Build(resilience: true, _ => new StubHttpHandler((_, _) =>
        {
            Interlocked.Increment(ref calls);
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.ServiceUnavailable));
        }), new LogSink());

        var lookup = await provider.GetRequiredService<IVideoSearch>().SearchAsync("x", Ct);

        Assert.IsType<VideoSearchLookup.Unavailable>(lookup);
        Assert.Equal(1, calls);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task LaCleNeSortJamaisDansUnJournal(bool resilience)
    {
        var sink = new LogSink();
        using var provider = Build(resilience, request => request.RequestUri!.AbsolutePath.EndsWith("/search", StringComparison.Ordinal)
            ? new StubHttpHandler((_, _) => throw new HttpRequestException("échec réseau"))
            : new StubHttpHandler((_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.ServiceUnavailable))), sink);

        // Un échec de transport, puis un 503, puis un succès : chaque chemin du client et du pipeline HTTP journalise.
        await provider.GetRequiredService<IVideoSearch>().SearchAsync("recherche", Ct);
        await provider.GetRequiredService<IVideoDetailsSource>().GetVideosAsync(["aaaaaaaaaaa"], Ct);

        Assert.NotEmpty(sink.Texts);
        Assert.DoesNotContain(sink.Texts, t => t.Contains(Key, StringComparison.Ordinal));
    }

    // ---------- Outils ----------

    private static YouTubeClient Create(StubHttpHandler handler, string? key = Key) =>
        new(new HttpClient(handler) { BaseAddress = new Uri("https://www.googleapis.com/youtube/v3/") },
            new CapturingLogger<YouTubeClient>(), Options.Create(new YouTubeOptions { ApiKey = key }));

    private static StubHttpHandler Ok(string body) => Status(HttpStatusCode.OK, body);

    private static StubHttpHandler Status(HttpStatusCode status, string body) =>
        new((_, _) => Task.FromResult(new HttpResponseMessage(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") }));

    private static ServiceProvider Build(bool resilience, Func<HttpRequestMessage, HttpMessageHandler> handlerFor, LogSink sink)
    {
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["YouTube:ApiKey"] = Key,
            ["YouTube:ResilienceEnabled"] = resilience ? "true" : "false",
        }).Build();
        var services = new ServiceCollection();
        services.AddLogging(b => b.SetMinimumLevel(LogLevel.Trace).AddProvider(sink));
        services.AddYouTube(configuration);
        services.ReplaceYouTubeHttpHandler(_ => new RoutingHandler(handlerFor));
        return services.BuildServiceProvider();
    }

    /// <summary>Choisit le faux transport selon la requête (le transport remplacé est créé une fois, avant la requête).</summary>
    private sealed class RoutingHandler(Func<HttpRequestMessage, HttpMessageHandler> handlerFor) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            new Invoker(handlerFor(request)).SendAsync(request, cancellationToken);

        private sealed class Invoker(HttpMessageHandler inner) : HttpMessageInvoker(inner);
    }

    /// <summary>Garde chaque message, chaque exception (texte complet) et chaque portée journalisés.</summary>
    private sealed class LogSink : ILoggerProvider
    {
        private readonly System.Collections.Concurrent.ConcurrentQueue<string> _texts = new();

        public IReadOnlyCollection<string> Texts => _texts;

        public ILogger CreateLogger(string categoryName) => new Sink(_texts);

        public void Dispose()
        {
        }

        private sealed class Sink(System.Collections.Concurrent.ConcurrentQueue<string> texts) : ILogger
        {
            public IDisposable? BeginScope<TState>(TState state) where TState : notnull
            {
                texts.Enqueue(state.ToString() ?? string.Empty);
                return null;
            }

            public bool IsEnabled(LogLevel logLevel) => true;

            public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
            {
                texts.Enqueue(formatter(state, exception));
                if (state is IEnumerable<KeyValuePair<string, object?>> pairs)
                    texts.Enqueue(string.Join(";", pairs.Select(p => $"{p.Key}={p.Value}")));
                if (exception is not null)
                    texts.Enqueue(exception.ToString());
            }
        }
    }
}
