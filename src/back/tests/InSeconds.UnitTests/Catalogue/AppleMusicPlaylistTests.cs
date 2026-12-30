using System.Diagnostics.Metrics;
using System.Net;
using System.Text.Json;
using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Catalogue.Persistence;
using InSeconds.Api.Modules.Catalogue.Persistence.AppleMusic;
using InSeconds.Api.Modules.Catalogue.Persistence.Conversion;
using InSeconds.Api.Modules.Catalogue.Persistence.Spotify;
using InSeconds.Deezer;
using InSeconds.UnitTests.Support;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Time.Testing;

namespace InSeconds.UnitTests.Catalogue;

/// <summary>Lire une playlist Apple Music collée par un créateur : le lien, la page, les pannes et l'interrupteur. La conversion est celle de Spotify (<see cref="SpotifyPlaylistTests"/>).</summary>
public sealed class AppleMusicPlaylistTests : IDisposable
{
    private const string Id = "pl.u-KVXBBJWsmgB1L9";

    private readonly ServiceProvider _services = new ServiceCollection().AddMetrics().BuildServiceProvider();
    private readonly CapturingLogger<AppleMusicPageClient> _logger = new();
    private readonly CatalogueTelemetry _telemetry;
    private readonly FakeTimeProvider _time = new(new DateTimeOffset(2026, 3, 4, 5, 6, 0, TimeSpan.Zero));

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    public AppleMusicPlaylistTests() => _telemetry = new CatalogueTelemetry(_services.GetRequiredService<IMeterFactory>(), _time);

    public void Dispose() => _services.Dispose();

    [Theory]
    [InlineData("https://music.apple.com/fr/playlist/lingtape/pl.u-KVXBBJWsmgB1L9")]
    [InlineData("https://music.apple.com/us/playlist/ling%2Ftape/pl.u-KVXBBJWsmgB1L9?l=en-US")]
    [InlineData("https://music.apple.com/playlist/pl.u-KVXBBJWsmgB1L9")]
    [InlineData("https://embed.music.apple.com/fr/playlist/lingtape/pl.u-KVXBBJWsmgB1L9")]
    [InlineData("https://geo.music.apple.com/fr/playlist/lingtape/pl.u-KVXBBJWsmgB1L9?itscg=1")]
    [InlineData("  HTTPS://Music.Apple.com/fr/playlist/lingtape/pl.u-KVXBBJWsmgB1L9/ ")]
    public void Link_AnIdIsReadFromEveryUsualForm(string input)
    {
        Assert.True(AppleMusicPlaylistLink.LooksLikeAppleMusic(input));
        Assert.Equal(Id, AppleMusicPlaylistLink.TryGetId(input));
        Assert.False(AppleMusicPlaylistLink.IsLibraryLink(input));
    }

    [Fact]
    public void Link_AnEditorialPlaylistIsReadToo() =>
        Assert.Equal("pl.f4d106fed2bd41149aaacabb233eb5eb", AppleMusicPlaylistLink.TryGetId("https://music.apple.com/fr/playlist/tubes-du-moment/pl.f4d106fed2bd41149aaacabb233eb5eb"));

    [Theory]
    [InlineData("https://music.apple.com/fr/album/discovery/697194953")]
    [InlineData("https://music.apple.com/fr/playlist/lingtape")]
    [InlineData("https://music.apple.com/fr/playlist/lingtape/pl.u-<script>")]
    [InlineData("https://music.apple.com/fr/library/playlist/p.AWXodVXt5BXl0B")]
    public void Link_AnotherAppleMusicPage_IsRecognizedButNotAPlaylist(string input)
    {
        Assert.True(AppleMusicPlaylistLink.LooksLikeAppleMusic(input));
        Assert.Null(AppleMusicPlaylistLink.TryGetId(input));
    }

    [Theory]
    [InlineData("https://music.apple.com.pirate.test/fr/playlist/x/pl.u-KVXBBJWsmgB1L9")]
    [InlineData("https://open.spotify.com/playlist/37i9dQZF1DX8a1tdzq5tbM")]
    [InlineData("ftp://music.apple.com/fr/playlist/x/pl.u-KVXBBJWsmgB1L9")]
    [InlineData("pl.u-KVXBBJWsmgB1L9")]
    [InlineData("123456")]
    public void Link_AnythingElseIsNotAppleMusic(string input)
    {
        Assert.False(AppleMusicPlaylistLink.LooksLikeAppleMusic(input));
        Assert.Null(AppleMusicPlaylistLink.TryGetId(input));
    }

    [Theory]
    [InlineData("https://music.apple.com/fr/library/playlist/p.AWXodVXt5BXl0B", true)]
    [InlineData("https://music.apple.com/library/playlist/p.AWXodVXt5BXl0B?l=fr", true)]
    [InlineData("https://music.apple.com/fr/library/albums", false)]
    public void Link_OneOfTheOwnersLibrary_IsRecognized(string input, bool library) => Assert.Equal(library, AppleMusicPlaylistLink.IsLibraryLink(input));

    [Fact]
    public void Link_TheStableIdIsNegative_AndNeverTheOneOfSpotify()
    {
        Assert.Equal(Id, AppleMusicPlaylistLink.TryGetId(AppleMusicPlaylistLink.CanonicalLink(Id)));
        Assert.True(AppleMusicPlaylistLink.StableId(Id) < 0);
        Assert.Equal(AppleMusicPlaylistLink.StableId(Id), AppleMusicPlaylistLink.StableId(Id));
        Assert.NotEqual(SpotifyPlaylistLink.StableId(Id), AppleMusicPlaylistLink.StableId(Id));
    }

    private static object Track(string title, string artistName, params string[] artists) =>
        new { title, artistName, subtitleLinks = artists.Select(a => new { title = a }) };

    private static object Header(string title = "Lingtape", object? trackCount = null, string cover = "https://is1-ssl.mzstatic.com/image/thumb/abc/{w}x{h}bb.{f}") =>
        new { itemKind = "containerDetailHeaderLockup", items = new[] { new { title, trackCount, artwork = new { dictionary = new { url = cover } } } } };

    private static object Tracks(params object[] items) => new { itemKind = "trackLockup", items };

    private static string Page(params object[] sections) => Html(JsonSerializer.Serialize(new { data = new[] { new { data = new { sections } } } }));

    private static string Html(string json) => $"""<html><script type="application/json" id="serialized-server-data">{json}</script><script>autre()</script></html>""";

    [Fact]
    public void Parse_TheTitle_TheCover_AndEveryTrack_ArtistsSeparatedByCommas()
    {
        var html = Page(Header(trackCount: 3), new { itemKind = "autre", items = new[] { new { title = "Pub" } } }, Tracks(
            Track("Jet Lag", "Tiakola & Jorja Smith", "Tiakola", "Jorja Smith"),
            Track("Jolene", "Dolly Parton"),
            Track("Sans artiste", "")));

        var playlist = Assert.IsType<SourceLookup.Found>(AppleMusicPageClient.Parse(Id, html)).Playlist;

        Assert.Equal((Id, "Lingtape", "https://is1-ssl.mzstatic.com/image/thumb/abc/300x300bb.jpg"), (playlist.Id, playlist.Title, playlist.CoverUrl));
        Assert.Equal([new SourceTrack("Tiakola, Jorja Smith", "Jet Lag"), new SourceTrack("Dolly Parton", "Jolene")], playlist.Tracks);
    }

    [Fact]
    public void Parse_AListAtTheRoot_IsReadToo()
    {
        var html = Html(JsonSerializer.Serialize(new[] { new { data = new { sections = new[] { Header(trackCount: 1), Tracks(Track("T", "A")) } } } }));

        Assert.Single(Assert.IsType<SourceLookup.Found>(AppleMusicPageClient.Parse(Id, html)).Playlist.Tracks);
    }

    [Fact]
    public void Parse_NeverMoreThanTheThreeHundred()
    {
        var html = Page(Header(trackCount: 400), Tracks([.. Enumerable.Range(1, 400).Select(i => Track($"T{i}", "A"))]));

        Assert.Equal(300, Assert.IsType<SourceLookup.Found>(AppleMusicPageClient.Parse(Id, html)).Playlist.Tracks.Count);
    }

    [Theory]
    [InlineData("http://is1-ssl.mzstatic.com/image/{w}x{h}bb.{f}")]
    [InlineData("https://mzstatic.com.pirate.test/image/{w}x{h}bb.{f}")]
    [InlineData("https://is1-ssl.mzstatic.com/image/{inconnu}.{f}")]
    [InlineData("pas une adresse")]
    [InlineData("")]
    public void Parse_ACoverThatIsNotOneOfApple_IsDropped(string cover)
    {
        var html = Page(Header(trackCount: 1, cover: cover), Tracks(Track("T", "A")));

        Assert.Null(Assert.IsType<SourceLookup.Found>(AppleMusicPageClient.Parse(Id, html)).Playlist.CoverUrl);
    }

    [Fact]
    public void Parse_AnEmptyPlaylist_IsEmpty_OnlyWhenAppleSaysSo()
    {
        Assert.Empty(Assert.IsType<SourceLookup.Found>(AppleMusicPageClient.Parse(Id, Page(Header(trackCount: 0)))).Playlist.Tracks);
        Assert.IsType<SourceLookup.Unavailable>(AppleMusicPageClient.Parse(Id, Page(Header(trackCount: 12))));
        Assert.IsType<SourceLookup.Unavailable>(AppleMusicPageClient.Parse(Id, Page(Header())));
    }

    [Fact]
    public void Piege16_Parse_APageThatChangedShape_IsUnavailable_NeverNotFound()
    {
        string[] pages = ["<html>autre chose</html>", Html("{pas du json"), Html("{}"), Html("[]"), Html("""{"data":[{"data":{"sections":"?"}}]}"""), Page(Tracks(Track("T", "A")))];

        Assert.All(pages, html => Assert.IsType<SourceLookup.Unavailable>(AppleMusicPageClient.Parse(Id, html)));
    }

    [Theory]
    [InlineData(12, 250, false)]
    [InlineData(124, 250, false)]
    [InlineData(125, 250, true)]
    [InlineData(150, 900, true)]
    public void Piege16_Parse_FarFewerTracksThanAnnounced_IsAPageThatChangedShape(int read, int announced, bool readable)
    {
        var html = Page(Header(trackCount: announced), Tracks([.. Enumerable.Range(1, read).Select(i => Track($"T{i}", "A"))]));

        Assert.Equal(readable, AppleMusicPageClient.Parse(Id, html) is SourceLookup.Found);
    }

    [Fact]
    public void Piege16_Parse_ATextCutInTheMiddleOfAnEmoji_IsUnavailable_NotAnError()
    {
        var html = Page(Header(trackCount: 1), Tracks(Track("COUPE", "A"))).Replace("COUPE", """\ud83d""", StringComparison.Ordinal);

        Assert.IsType<SourceLookup.Unavailable>(AppleMusicPageClient.Parse(Id, html));
    }

    [Fact]
    public async Task Piege36_TheRealTransport_LeavesNoTraceOfTheAddress()
    {
        // Le transport réel, vers une écoute locale : lui seul crée l'activité de la requête sortante, dont l'adresse (url.full) dirait la playlist à côté du joueur.
        using var listener = new System.Net.Sockets.TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        var port = ((IPEndPoint)listener.LocalEndpoint).Port;
        var received = Task.Run(async () =>
        {
            using var socket = await listener.AcceptTcpClientAsync(Ct);
            var stream = socket.GetStream();
            var buffer = new byte[4096];
            var seen = new System.Text.StringBuilder();
            while (!seen.ToString().Contains("\r\n\r\n", StringComparison.Ordinal))
                seen.Append(System.Text.Encoding.ASCII.GetString(buffer, 0, await stream.ReadAsync(buffer, Ct)));
            await stream.WriteAsync("HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"u8.ToArray(), Ct);
            return seen.ToString();
        }, Ct);
        var activities = new System.Collections.Concurrent.ConcurrentQueue<System.Diagnostics.Activity>();
        using var activityListener = new System.Diagnostics.ActivityListener
        {
            ShouldListenTo = source => source.Name == "System.Net.Http",
            Sample = (ref System.Diagnostics.ActivityCreationOptions<System.Diagnostics.ActivityContext> _) => System.Diagnostics.ActivitySamplingResult.AllDataAndRecorded,
            ActivityStopped = activities.Enqueue,
        };
        System.Diagnostics.ActivitySource.AddActivityListener(activityListener);
        var services = new ServiceCollection();
        services.AddOptions();
        services.AddLogging();
        services.AddSingleton(_telemetry);
        services.AddSingleton<DeezerCache>();
        services.AddSourcePageClient<IAppleMusicPlaylists, AppleMusicPageClient, AppleMusicOptions>(_ => (new Uri($"http://127.0.0.1:{port}"), TimeSpan.FromSeconds(10)));
        await using var provider = services.BuildServiceProvider();

        Assert.IsType<SourceLookup.NotFound>(await provider.GetRequiredService<IAppleMusicPlaylists>().ReadAsync(Id, Ct));

        Assert.DoesNotContain("traceparent", await received, StringComparison.OrdinalIgnoreCase);
        // D'autres tests font des appels en même temps : seuls comptent ceux d'ici.
        Assert.DoesNotContain(activities.SelectMany(a => a.TagObjects), tag =>
            Convert.ToString(tag.Value, System.Globalization.CultureInfo.InvariantCulture)!.Contains(Id, StringComparison.Ordinal));
    }

    [Fact]
    public async Task Read_AsksTheFrenchPage_AndKeepsItInMemory()
    {
        List<string> asked = [];
        var client = Client(request =>
        {
            asked.Add(request.RequestUri!.AbsoluteUri);
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(Page(Header(trackCount: 1), Tracks(Track("T", "A")))) };
        });

        Assert.IsType<SourceLookup.Found>(await client.ReadAsync(Id, Ct));
        Assert.IsType<SourceLookup.Found>(await client.ReadAsync(Id, Ct));
        Assert.IsType<SourceLookup.Found>(await client.ReadFreshAsync(Id, Ct));

        Assert.Equal([$"https://apple.test/fr/playlist/{Id}", $"https://apple.test/fr/playlist/{Id}"], asked);
        Assert.Null(_telemetry.LastAppleMusicFailure);
    }

    [Theory]
    [InlineData(HttpStatusCode.TooManyRequests, "http")]
    [InlineData(HttpStatusCode.OK, "unreadable")]
    public async Task Piege36_AFailedReading_IsCountedAndLogged_WithoutThePlaylist(HttpStatusCode status, string reason)
    {
        var lookup = await Client(_ => new HttpResponseMessage(status) { Content = new StringContent("<html></html>") }).ReadAsync(Id, Ct);

        Assert.IsType<SourceLookup.Unavailable>(lookup);
        Assert.Equal(new SourceFailureResponse(_time.GetUtcNow(), reason), _telemetry.LastAppleMusicFailure);
        Assert.Null(_telemetry.LastSpotifyFailure);
        var entry = Assert.Single(_logger.Entries);
        Assert.Equal(LogLevel.Warning, entry.Level);
        Assert.DoesNotContain(Id, entry.Message, StringComparison.Ordinal);
    }

    [Fact]
    public async Task ANetworkCut_AndADelay_AreUnavailable_WithoutTheExceptionInTheLog()
    {
        Assert.IsType<SourceLookup.Unavailable>(await Client(_ => throw new HttpRequestException(Id)).ReadAsync(Id, Ct));
        Assert.Equal("network", _telemetry.LastAppleMusicFailure?.Reason);
        Assert.IsType<SourceLookup.Unavailable>(await Client(_ => throw new TaskCanceledException()).ReadAsync(Id, Ct));
        Assert.Equal("timeout", _telemetry.LastAppleMusicFailure?.Reason);

        Assert.Equal(2, _logger.Entries.Count);
        Assert.All(_logger.Entries, entry =>
        {
            Assert.Null(entry.Exception);
            Assert.DoesNotContain(Id, entry.Message, StringComparison.Ordinal);
        });
    }

    [Fact]
    public async Task A404_IsNotFound_NeitherLoggedNorCounted()
    {
        Assert.IsType<SourceLookup.NotFound>(await Client(_ => new HttpResponseMessage(HttpStatusCode.NotFound)).ReadAsync(Id, Ct));

        Assert.Null(_telemetry.LastAppleMusicFailure);
        Assert.Empty(_logger.Entries);
    }

    [Fact]
    public async Task ARedirectionOutsideTheSite_SaysNothingOfThePlaylist()
    {
        var client = Client(_ => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(Page(Header(trackCount: 1), Tracks(Track("T", "A")))),
            RequestMessage = new HttpRequestMessage(HttpMethod.Get, "https://ailleurs.test/"),
        });

        Assert.IsType<SourceLookup.Unavailable>(await client.ReadAsync(Id, Ct));
        Assert.Equal("unreadable", _telemetry.LastAppleMusicFailure?.Reason);
    }

    private AppleMusicPageClient Client(Func<HttpRequestMessage, HttpResponseMessage> answer)
    {
        var http = new HttpClient(new StubHttpHandler((request, _) => Task.FromResult(answer(request)))) { BaseAddress = new Uri("https://apple.test") };
        return new AppleMusicPageClient(http, new DeezerCache(), new FixedOptionsMonitor<DeezerOptions>(new DeezerOptions()), _telemetry, _logger);
    }

    [Theory]
    [InlineData("https://proxy.test", 30, "https://proxy.test/", 30)]
    [InlineData("http://music.apple.com", 0, "https://music.apple.com/", 15)]
    [InlineData("https://music.apple.com/fr", 61, "https://music.apple.com/", 15)]
    public void Options_AnInvalidValueFallsBackToTheDefault(string address, int seconds, string expectedAddress, int expectedSeconds)
    {
        var options = new AppleMusicOptions { Address = address, TimeoutSeconds = seconds };

        Assert.Equal((new Uri(expectedAddress), TimeSpan.FromSeconds(expectedSeconds)), (options.EffectiveAddress(), options.EffectiveTimeout()));
        Assert.False(options.Enabled);
    }

    private static AppleMusicService Service(bool open, CountingPages pages) => new(pages, new FixedOptionsMonitor<AppleMusicOptions>(new AppleMusicOptions { Enabled = open }));

    [Fact]
    public async Task Closed_NoPageIsEverRead_AndNothingIsConcluded()
    {
        var pages = new CountingPages();
        var service = Service(open: false, pages);
        var source = new ConvertedPlaylistSource(service, Converter());
        var link = service.CanonicalLink(Id);

        Assert.Equal(PlaylistService.AppleMusic, Assert.IsType<PlaylistReading.SourceClosed>(await source.ReadInputAsync(link, 300, Ct)).Service);
        Assert.IsType<PlaylistReading.SourceClosed>(await source.ReadInputQueuedAsync(link, 300, Ct));
        Assert.IsType<PlaylistReading.SourceClosed>(await source.ReadInputCachedAsync(link, 300, Ct));
        Assert.IsType<PlaylistCheck.Closed>(await source.CheckAsync(-1, link, Ct));
        Assert.Equal(0, pages.Reads);
    }

    [Fact]
    public async Task Open_ARequestNeverConverts_TheQueueDoes()
    {
        var pages = new CountingPages();
        var service = Service(open: true, pages);
        var source = new ConvertedPlaylistSource(service, Converter());
        var link = service.CanonicalLink(Id);

        Assert.IsType<PlaylistReading.PreparationNeeded>(await source.ReadInputCachedAsync(link, 300, Ct));
        Assert.IsType<PlaylistReading.PreparationNeeded>(await source.ReadInputAsync(link, 300, Ct));
        Assert.Equal(0, pages.Reads);

        var content = Assert.IsType<PlaylistReading.Found>(await source.ReadInputQueuedAsync(link, 300, Ct)).Playlist;
        Assert.Equal((service.StableId(Id), link), (content.PlaylistId, content.Origin?.Reference));
        Assert.IsType<PlaylistCheck.Found>(await source.CheckAsync(-1, link, Ct));
    }

    [Theory]
    [InlineData(true, "https://music.apple.com/fr/playlist/x/pl.u-KVXBBJWsmgB1L9", typeof(PlaylistReading.PreparationNeeded))]
    [InlineData(true, "https://music.apple.com/fr/library/playlist/p.AWXodVXt5BXl0B", typeof(PlaylistReading.PrivateLink))]
    [InlineData(true, "https://music.apple.com/fr/album/x/697194953", typeof(PlaylistReading.NotAPlaylist))]
    [InlineData(false, "https://music.apple.com/fr/playlist/x/pl.u-KVXBBJWsmgB1L9", typeof(PlaylistReading.SourceClosed))]
    [InlineData(false, "https://music.apple.com/fr/library/playlist/p.AWXodVXt5BXl0B", typeof(PlaylistReading.SourceClosed))]
    public async Task Source_WhatARequestAnswersToALink_IsTheSameEverywhere(bool open, string input, Type expected)
    {
        var pages = new CountingPages();
        var source = new ConvertedPlaylistSource(Service(open, pages), Converter());

        Assert.IsType(expected, await source.ReadInputAsync(input, 300, Ct));
        Assert.IsType(expected, await source.ReadInputCachedAsync(input, 300, Ct));
        Assert.Equal(0, pages.Reads);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void Conversions_OnlyAppleMusicHasASwitch(bool open)
    {
        var conversions = new PlaylistConversions([new SpotifyService(new NoSpotify()), Service(open, new CountingPages())], new ConversionProgressTracker());

        Assert.Equal(open, conversions.IsOpen(PlaylistService.AppleMusic));
        Assert.True(conversions.IsOpen(PlaylistService.Spotify));
    }

    [Theory]
    [InlineData(true, "https://music.apple.com/fr/playlist/x/pl.u-KVXBBJWsmgB1L9", typeof(ConversionPreview.Found))]
    [InlineData(true, "https://music.apple.com/fr/library/playlist/p.AWXodVXt5BXl0B", typeof(ConversionPreview.PrivateLink))]
    [InlineData(true, "https://music.apple.com/fr/album/x/697194953", typeof(ConversionPreview.NotConvertible))]
    [InlineData(false, "https://music.apple.com/fr/playlist/x/pl.u-KVXBBJWsmgB1L9", typeof(ConversionPreview.Closed))]
    [InlineData(true, "123456", typeof(ConversionPreview.NotConvertible))]
    public async Task Conversions_WhatTheAnnouncementSaysOfALink(bool open, string input, Type expected)
    {
        var conversions = new PlaylistConversions([new SpotifyService(new NoSpotify()), Service(open, new CountingPages())], new ConversionProgressTracker());

        Assert.IsType(expected, await conversions.PreviewAsync(input, Ct));
    }

    private static PlaylistConverter Converter() => new(
        new CachedTrackSearch(new NoSearch(), new RecordingMemoryCache(), new FixedOptionsMonitor<DeezerOptions>(new DeezerOptions())),
        new FixedOptionsMonitor<CatalogueOptions>(new CatalogueOptions()), new FixedOptionsMonitor<RefreshOptions>(new RefreshOptions { BatchDelay = TimeSpan.Zero }), TimeProvider.System);

    private sealed class CountingPages : IAppleMusicPlaylists
    {
        public int Reads { get; private set; }

        public Task<SourceLookup> ReadAsync(string playlistId, CancellationToken ct)
        {
            Reads++;
            return Task.FromResult<SourceLookup>(new SourceLookup.Found(new SourcePlaylist(playlistId, "Lingtape", [new SourceTrack("A", "T")])));
        }
    }

    private sealed class NoSpotify : ISpotifyPlaylists
    {
        public Task<SourceLookup> ReadAsync(string playlistId, CancellationToken ct) => throw new InvalidOperationException("Rien à lire chez Spotify.");
    }

    private sealed class NoSearch : ITrackSearch
    {
        public Task<SearchLookup> SearchAsync(string query, int limit, CancellationToken ct = default) => Task.FromResult<SearchLookup>(new SearchLookup.Found([]));
    }
}
