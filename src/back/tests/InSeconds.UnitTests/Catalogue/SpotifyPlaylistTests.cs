using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Catalogue.Persistence;
using InSeconds.Api.Modules.Catalogue.Persistence.Conversion;
using InSeconds.Api.Modules.Catalogue.Persistence.Spotify;
using InSeconds.Deezer;
using InSeconds.UnitTests.Support;
using Microsoft.Extensions.Logging.Abstractions;

namespace InSeconds.UnitTests.Catalogue;

/// <summary>Lire une playlist Spotify collée par un créateur et la convertir en morceaux Deezer : le lien, la page, la correspondance, les pannes.</summary>
public class SpotifyPlaylistTests
{
    private const string Id = "37i9dQZF1DX8a1tdzq5tbM";

    [Theory]
    [InlineData("https://open.spotify.com/playlist/37i9dQZF1DX8a1tdzq5tbM")]
    [InlineData("https://open.spotify.com/playlist/37i9dQZF1DX8a1tdzq5tbM?si=abcdef123")]
    [InlineData("https://open.spotify.com/intl-fr/playlist/37i9dQZF1DX8a1tdzq5tbM")]
    [InlineData("https://open.spotify.com/embed/playlist/37i9dQZF1DX8a1tdzq5tbM")]
    [InlineData("  spotify:playlist:37i9dQZF1DX8a1tdzq5tbM ")]
    public void Link_AnIdIsReadFromEveryUsualForm(string input)
    {
        Assert.True(SpotifyPlaylistLink.LooksLikeSpotify(input));
        Assert.Equal(Id, SpotifyPlaylistLink.TryGetId(input));
    }

    [Fact]
    public async Task Read_AConversionReportsItsProgressByBatch_ThenNothingWhenDone()
    {
        var progress = new ConversionProgressTracker();
        var reference = $"https://open.spotify.com/playlist/{Id}";
        var seen = new List<ConversionProgress?>();
        var search = new FakeSearch(_ =>
        {
            seen.Add(progress.Of(reference));
            return new SearchLookup.Found([]);
        });
        var source = new ConvertedPlaylistSource(new SpotifyService(new FakeSpotify(Playlist(4))), new PlaylistConverter(
            new CachedTrackSearch(search, new RecordingMemoryCache(), new FixedOptionsMonitor<DeezerOptions>(new DeezerOptions())),
            new FixedOptionsMonitor<CatalogueOptions>(new CatalogueOptions()), new FixedOptionsMonitor<RefreshOptions>(new RefreshOptions { BatchSize = 3, BatchDelay = TimeSpan.Zero }),
            TimeProvider.System, progress: progress));

        await source.ReadAsync(Id, 100, CancellationToken.None);

        Assert.Equal([new(0, 4), new(0, 4), new(0, 4), new(3, 4)], seen);
        Assert.Null(progress.Of(reference));
    }

    [Fact]
    public void Link_TheCanonicalLinkIsReadBack()
    {
        Assert.Equal(Id, SpotifyPlaylistLink.TryGetId(SpotifyPlaylistLink.CanonicalLink(Id)));
    }

    [Theory]
    [InlineData("https://open.spotify.com/album/37i9dQZF1DX8a1tdzq5tbM")]
    [InlineData("https://open.spotify.com/playlist/trop-court")]
    [InlineData("spotify:playlist:bad")]
    public void Link_ASpotifyLinkWithoutAPlaylist_IsSpotifyButHasNoId(string input)
    {
        Assert.True(SpotifyPlaylistLink.LooksLikeSpotify(input));
        Assert.Null(SpotifyPlaylistLink.TryGetId(input));
    }

    [Theory]
    [InlineData("123456")]
    [InlineData("https://www.deezer.com/fr/playlist/123456")]
    [InlineData("https://evil.test/open.spotify.com/playlist/37i9dQZF1DX8a1tdzq5tbM")]
    [InlineData("https://open.spotify.com.evil.test/playlist/37i9dQZF1DX8a1tdzq5tbM")]
    public void Link_AnythingElse_IsNotSpotify(string input) => Assert.False(SpotifyPlaylistLink.LooksLikeSpotify(input));

    [Fact]
    public void Link_TheStableIdIsNegative_AndTheSameForTheSamePlaylist()
    {
        var one = SpotifyPlaylistLink.StableId(Id);

        Assert.True(one < 0);
        Assert.Equal(one, SpotifyPlaylistLink.StableId(Id));
        Assert.NotEqual(one, SpotifyPlaylistLink.StableId("37i9dQZF1DX0XUsuxWHRQd"));
    }

    private static string Page(string json) => $"<html><body><script id=\"__NEXT_DATA__\" type=\"application/json\">{json}</script></body></html>";

    private static string Entity(string tracks) =>
        "{\"props\":{\"pageProps\":{\"state\":{\"data\":{\"entity\":{\"type\":\"playlist\",\"name\":\"Dance Classics\",\"trackList\":" + tracks + "}}}}}}";

    private static string PageWithCover(string coverJson) =>
        Page("{\"props\":{\"pageProps\":{\"state\":{\"data\":{\"entity\":{\"type\":\"playlist\",\"name\":\"Dance\",\"coverArt\":" + coverJson + ",\"trackList\":[]}}}}}}");

    [Theory]
    [InlineData("{\"sources\":[{\"url\":\"https://i.scdn.co/image/ab67706f000000022da2\"}]}", "https://i.scdn.co/image/ab67706f000000022da2")]
    [InlineData("{\"sources\":[{\"url\":\"https://autre.example/image/x\"},{\"url\":\"https://i.scdn.co/image/y\"}]}", "https://i.scdn.co/image/y")]
    [InlineData("{\"sources\":[{\"url\":\"https://image-cdn-ak.spotifycdn.com/image/ab67706c0000d72c\"}]}", "https://image-cdn-ak.spotifycdn.com/image/ab67706c0000d72c")]
    [InlineData("{\"sources\":[{\"url\":\"https://image-cdn-fa.spotifycdn.com/image/ab67706c0000da84\"}]}", "https://image-cdn-fa.spotifycdn.com/image/ab67706c0000da84")]
    [InlineData("{\"sources\":[{\"url\":\"https://spotifycdn.com.autre.example/image/x\"}]}", null)]
    [InlineData("{\"sources\":[{\"url\":\"https://evilspotifycdn.com/image/x\"}]}", null)]
    [InlineData("{\"sources\":[{\"url\":\"http://i.scdn.co/image/x\"}]}", null)]
    [InlineData("{\"sources\":[{\"url\":\"https://autre.example/image/x\"}]}", null)]
    [InlineData("{\"sources\":[]}", null)]
    [InlineData("null", null)]
    public void Page_KeepsTheCoverAddressOnlyOnSpotifyImageServer(string coverArt, string? expected)
    {
        var found = Assert.IsType<SourceLookup.Found>(SpotifyEmbedClient.Parse(Id, PageWithCover(coverArt)));

        Assert.Equal(expected, found.Playlist.CoverUrl);
    }

    [Fact]
    public void Page_GivesTheTitleAndTheNamesOfTheTracksOnly()
    {
        var html = Page(Entity("[{\"title\":\"One More Time\",\"subtitle\":\"Daft Punk\",\"audioPreview\":{\"url\":\"https://p.scdn.co/x\"}},{\"title\":\"\",\"subtitle\":\"Sans titre\"},{\"title\":\"Sans artiste\",\"subtitle\":\"\"}]"));

        var found = Assert.IsType<SourceLookup.Found>(SpotifyEmbedClient.Parse(Id, html));

        Assert.Equal("Dance Classics", found.Playlist.Title);
        Assert.Equal([new SourceTrack("Daft Punk", "One More Time")], found.Playlist.Tracks);
    }

    [Fact]
    public void Page_KeepsAtMostTheHundredFirstTracks()
    {
        var tracks = "[" + string.Join(",", Enumerable.Range(1, 130).Select(i => $"{{\"title\":\"T{i}\",\"subtitle\":\"A\"}}")) + "]";

        var found = Assert.IsType<SourceLookup.Found>(SpotifyEmbedClient.Parse(Id, Page(Entity(tracks))));

        Assert.Equal(PlaylistService.Spotify.TrackLimit(), found.Playlist.Tracks.Count);
        Assert.Equal("T1", found.Playlist.Tracks[0].Title);
    }

    [Fact]
    public void Page_WithoutAnEntity_IsUnavailable_AndAnEntityWithoutTracksIsNotFound()
    {
        var empty = SpotifyEmbedClient.Parse(Id, Page("{\"props\":{\"pageProps\":{}}}"));
        var noList = SpotifyEmbedClient.Parse(Id, Page("{\"props\":{\"pageProps\":{\"state\":{\"data\":{\"entity\":{\"type\":\"playlist\"}}}}}}"));
        var changed = SpotifyEmbedClient.Parse(Id, "<html>autre chose</html>");
        var broken = SpotifyEmbedClient.Parse(Id, Page("{pas du json"));

        Assert.IsType<SourceLookup.Unavailable>(empty);
        Assert.IsType<SourceLookup.NotFound>(noList);
        Assert.IsType<SourceLookup.Unavailable>(changed);
        Assert.IsType<SourceLookup.Unavailable>(broken);
    }

    [Theory]
    [InlineData("One More Time", "Daft Punk", "Daft Punk One More Time")]
    [InlineData("Around the World - Remastered 2019", "Daft Punk, Autre", "Daft Punk Around the World")]
    [InlineData("Cœur (feat. X) [Radio Edit]", "Étienne Daho", "Étienne Daho Cœur")]
    public void Matching_TheQueryIsTheFirstArtistAndTheCleanTitle(string title, string artist, string expected) =>
        Assert.Equal(expected, DeezerMatching.Query(new SourceTrack(artist, title)));

    private static DeezerTrack Deezer(long id, string artist, string title, string? preview = "https://cdn/x.mp3") =>
        new(id, artist, title, preview, "abc", null, null, null);

    [Fact]
    public void Matching_ForgivesEditionsAccentsAndCase_ButNotAnotherSong()
    {
        var wanted = new SourceTrack("Beyoncé", "Halo - Radio Edit");
        var candidates = new[] { Deezer(1, "Beyonce", "Halo (Live)", null), Deezer(2, "Autre", "Halo"), Deezer(3, "BEYONCÉ", "Halo (Radio Edit)"), Deezer(4, "Beyoncé", "Haloween") };

        Assert.Equal(3, DeezerMatching.Pick(wanted, candidates)?.DeezerTrackId);
        Assert.Null(DeezerMatching.Pick(wanted, [Deezer(5, "Beyoncé", "Haloween"), Deezer(6, "Autre", "Halo")]));
    }

    [Fact]
    public void Matching_PrefersTheExactTitle_AndAnArtistWithoutLettersNeverMatchesEveryone()
    {
        var wanted = new SourceTrack("Artiste", "Love");

        Assert.Equal(2, DeezerMatching.Pick(wanted, [Deezer(1, "Artiste", "Love Story"), Deezer(2, "Artiste", "Love")])?.DeezerTrackId);
        Assert.Null(DeezerMatching.Pick(new SourceTrack("!!!", "Love"), [Deezer(3, "Quelqu'un", "Love")]));
    }

    [Fact]
    public void Matching_ATrackWithoutAPreview_IsNeverPicked() =>
        Assert.Null(DeezerMatching.Pick(new SourceTrack("A", "B"), [Deezer(1, "A", "B", null)]));

    [Fact]
    public void Matching_AFeaturedArtistListedFirstByDeezer_StillMatches() =>
        Assert.Equal(1, DeezerMatching.Pick(new SourceTrack("Daft Punk, Pharrell Williams", "Get Lucky"), [Deezer(1, "Daft Punk", "Get Lucky")])?.DeezerTrackId);

    private sealed class FakeSpotify(SourceLookup reply) : ISpotifyPlaylists
    {
        public string? AskedId { get; private set; }

        public Task<SourceLookup> ReadAsync(string playlistId, CancellationToken ct)
        {
            AskedId = playlistId;
            return Task.FromResult(reply);
        }
    }

    private sealed class FakeSearch(Func<string, SearchLookup> answer) : ITrackSearch
    {
        public int Calls { get; private set; }

        public Task<SearchLookup> SearchAsync(string query, int limit, CancellationToken ct = default)
        {
            Calls++;
            return Task.FromResult(answer(query));
        }
    }

    private static ConvertedPlaylistSource Source(SourceLookup reply, FakeSearch search, out FakeSpotify spotify)
    {
        spotify = new FakeSpotify(reply);
        return new ConvertedPlaylistSource(new SpotifyService(spotify), new PlaylistConverter(
            new CachedTrackSearch(search, new RecordingMemoryCache(), new FixedOptionsMonitor<DeezerOptions>(new DeezerOptions())),
            new FixedOptionsMonitor<CatalogueOptions>(new CatalogueOptions()), new FixedOptionsMonitor<RefreshOptions>(new RefreshOptions { BatchSize = 3, BatchDelay = TimeSpan.Zero }),
            TimeProvider.System));
    }

    [Fact]
    public async Task Piege16_Read_AConversionTakesItsTurnForEachRealSearch()
    {
        using var budget = new DeezerRequestBudget(new FixedOptionsMonitor<DeezerOptions>(
            new DeezerOptions { BulkRequestsPerWindow = 5, RequestWindowSeconds = 60 }));
        var search = new FakeSearch(_ => new SearchLookup.Found([]));
        var playlist = new SourceLookup.Found(new SourcePlaylist("Turns", "Playlist", [.. Enumerable.Range(1, 8).Select(i => new SourceTrack("Artiste", $"Tour {i}"))]));
        var source = new ConvertedPlaylistSource(new SpotifyService(new FakeSpotify(playlist)), new PlaylistConverter(
            new CachedTrackSearch(search, new RecordingMemoryCache(), new FixedOptionsMonitor<DeezerOptions>(new DeezerOptions())),
            new FixedOptionsMonitor<CatalogueOptions>(new CatalogueOptions()), new FixedOptionsMonitor<RefreshOptions>(new RefreshOptions { BatchSize = 10, BatchDelay = TimeSpan.Zero }),
            TimeProvider.System, budget: budget));
        using var cancel = new CancellationTokenSource(TimeSpan.FromSeconds(1));

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => source.ReadAsync(Id, 100, cancel.Token));

        Assert.Equal(5, search.Calls);
    }

    private sealed class SlowSearch : ITrackSearch
    {
        private int _inFlight;

        public int MaxInFlight { get; private set; }

        public async Task<SearchLookup> SearchAsync(string query, int limit, CancellationToken ct = default)
        {
            var now = Interlocked.Increment(ref _inFlight);
            lock (this)
                MaxInFlight = Math.Max(MaxInFlight, now);
            await Task.Delay(40, ct);
            Interlocked.Decrement(ref _inFlight);
            return new SearchLookup.Found([]);
        }
    }

    [Fact]
    public async Task Read_ManyConversionsAtOnce_NeverRunMoreThanTheCapAtATime()
    {
        // Lots de 3 recherches : au plus MaxConcurrentConversions conversions en même temps, donc au plus 2 x 3 recherches en vol.
        var search = new SlowSearch();
        var sources = Enumerable.Range(0, 6).Select(n =>
        {
            var playlist = new SourceLookup.Found(new SourcePlaylist($"P{n}", "Playlist", [.. Enumerable.Range(1, 6).Select(i => new SourceTrack("Artiste", $"Titre {n}-{i}"))]));
            return new ConvertedPlaylistSource(new SpotifyService(new FakeSpotify(playlist)), new PlaylistConverter(
                new CachedTrackSearch(search, new RecordingMemoryCache(), new FixedOptionsMonitor<DeezerOptions>(new DeezerOptions())),
                new FixedOptionsMonitor<CatalogueOptions>(new CatalogueOptions()), new FixedOptionsMonitor<RefreshOptions>(new RefreshOptions { BatchSize = 3, BatchDelay = TimeSpan.Zero }),
                TimeProvider.System));
        }).ToList();

        var readings = await Task.WhenAll(sources.Select(source => source.ReadAsync(Id, 100, CancellationToken.None)));

        Assert.All(readings, reading => Assert.IsType<PlaylistReading.Found>(reading));
        Assert.True(search.MaxInFlight <= PlaylistConverter.MaxConcurrentConversions * 3, $"{search.MaxInFlight} recherches en vol");
    }

    [Fact]
    public async Task Piege16_Convert_WhenAnotherConversionHoldsThePlaceTooLong_TheServiceIsJustNotAnswering()
    {
        var entered = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var held = new TaskCompletionSource<SearchLookup>(TaskCreationOptions.RunContinuationsAsynchronously);
        var service = new SpotifyService(new FakeSpotify(Playlist(1)));
        var playlist = ((SourceLookup.Found)Playlist(1)).Playlist;
        var running = Converter(new HeldSearch(entered, held.Task)).ConvertAsync(service, playlist, 100, ConversionPatience.InQueue, CancellationToken.None);
        await entered.Task;

        var refused = await Converter(new SlowSearch()).ConvertAsync(service, playlist, 100, new ConversionPatience(TimeSpan.Zero, TakesPartial: true), CancellationToken.None);
        var patient = Converter(new SlowSearch()).ConvertAsync(service, playlist, 100, ConversionPatience.InQueue, CancellationToken.None);
        held.SetResult(new SearchLookup.Found([]));

        Assert.Equal(PlaylistService.Spotify, Assert.IsType<PlaylistReading.SourceUnavailable>(refused).Service);
        Assert.IsType<PlaylistReading.Found>(await patient);
        Assert.IsType<PlaylistReading.Found>(await running);
        // En file, la patience couvre la conversion de 300 morceaux qui tient la place ; dans une requête, elle reste sous le délai de Cloudflare.
        Assert.True(PlaylistConverter.QueueGateWait > PlaylistConverter.RequestGateWait);
    }

    private sealed class HeldSearch(TaskCompletionSource entered, Task<SearchLookup> answer) : ITrackSearch
    {
        public Task<SearchLookup> SearchAsync(string query, int limit, CancellationToken ct = default)
        {
            entered.TrySetResult();
            return answer;
        }
    }

    private static PlaylistConverter Converter(ITrackSearch search) => new(
        new CachedTrackSearch(search, new RecordingMemoryCache(), new FixedOptionsMonitor<DeezerOptions>(new DeezerOptions())),
        new FixedOptionsMonitor<CatalogueOptions>(new CatalogueOptions()), new FixedOptionsMonitor<RefreshOptions>(new RefreshOptions { BatchSize = 3, BatchDelay = TimeSpan.Zero }), TimeProvider.System);

    [Theory]
    [InlineData("https://open.spotify.com", 8, "https://open.spotify.com/", 8)]
    [InlineData("http://open.spotify.com", 0, "https://open.spotify.com/", 8)]
    [InlineData("https://spotify.test/chemin", 61, "https://open.spotify.com/", 8)]
    [InlineData("pas une adresse", 30, "https://open.spotify.com/", 30)]
    [InlineData("https://spotify.test", 5, "https://spotify.test/", 5)]
    public void Options_AnInvalidValueFallsBackToTheDefault(string address, int seconds, string expectedAddress, int expectedSeconds)
    {
        var options = new SpotifyOptions { Address = address, TimeoutSeconds = seconds };

        Assert.Equal(expectedAddress, options.EffectiveAddress().ToString());
        Assert.Equal(TimeSpan.FromSeconds(expectedSeconds), options.EffectiveTimeout());
    }

    private static SourceLookup Playlist(int count) =>
        new SourceLookup.Found(new SourcePlaylist(Id, "Ma playlist", [.. Enumerable.Range(1, count).Select(i => new SourceTrack("Artiste", $"Titre {i}"))]));

    [Fact]
    public async Task Read_ConvertsTheTracksFoundAtDeezer_AndCountsWhatWasRead()
    {
        // Titre 2 n'existe pas chez Deezer : il est perdu, les autres sont jouables.
        var search = new FakeSearch(q => new SearchLookup.Found(q.EndsWith("Titre 2", StringComparison.Ordinal) ? [] : [Deezer(long.Parse(q[(q.LastIndexOf(' ') + 1)..], System.Globalization.CultureInfo.InvariantCulture), "Artiste", q["Artiste ".Length..])]));
        var source = Source(Playlist(4), search, out var spotify);

        var reading = await source.ReadAsync(Id, 100, CancellationToken.None);

        var content = Assert.IsType<PlaylistReading.Found>(reading).Playlist;
        Assert.Equal(Id, spotify.AskedId);
        Assert.Equal($"https://open.spotify.com/playlist/{Id}", content.Origin?.Reference);
        Assert.Equal(SpotifyPlaylistLink.StableId(Id), content.PlaylistId);
        Assert.Equal(4, content.SourceTracks);
        Assert.Equal([1L, 3L, 4L], content.Tracks.Select(t => t.DeezerTrackId));
        Assert.Null(content.CoverUrl);
        Assert.Equal("Ma playlist", content.Title);
    }

    [Fact]
    public async Task Read_CarriesTheSpotifyCoverAddress()
    {
        var spotify = new SourceLookup.Found(new SourcePlaylist(Id, "Ma playlist", [new SourceTrack("Artiste", "Titre 1")], "https://i.scdn.co/image/abc"));
        var source = Source(spotify, new FakeSearch(_ => new SearchLookup.Found([])), out _);

        var content = Assert.IsType<PlaylistReading.Found>(await source.ReadAsync(Id, 100, CancellationToken.None)).Playlist;

        Assert.Equal("https://i.scdn.co/image/abc", content.CoverUrl);
    }

    [Fact]
    public async Task Read_ReadsAtMostTheLimitAsked_AndNeverMoreThanTheHundred()
    {
        static SearchLookup Answer(string q) => new SearchLookup.Found([Deezer(q.GetHashCode(StringComparison.Ordinal), "Artiste", q["Artiste ".Length..])]);

        var few = Assert.IsType<PlaylistReading.Found>(await Source(Playlist(10), new FakeSearch(Answer), out _).ReadAsync(Id, 4, CancellationToken.None)).Playlist;
        var all = Assert.IsType<PlaylistReading.Found>(await Source(Playlist(100), new FakeSearch(Answer), out _).ReadAsync(Id, 500, CancellationToken.None)).Playlist;

        Assert.Equal(4, few.SourceTracks);
        Assert.Equal(PlaylistService.Spotify.TrackLimit(), all.SourceTracks);
    }

    [Fact]
    public async Task Read_SpotifyAnswers_ArePassedOnWithoutConcludingOnAnOutage()
    {
        var search = new FakeSearch(_ => new SearchLookup.Found([]));

        var gone = await Source(new SourceLookup.NotFound(), search, out _).ReadAsync(Id, 100, CancellationToken.None);
        var down = await Source(new SourceLookup.Unavailable(), search, out _).ReadAsync(Id, 100, CancellationToken.None);

        Assert.IsType<PlaylistReading.NotFound>(gone);
        Assert.Equal(PlaylistService.Spotify, Assert.IsType<PlaylistReading.SourceUnavailable>(down).Service);
        Assert.Equal(0, search.Calls);
    }

    [Fact]
    public async Task Read_WhenDeezerDoesNotAnswerForManyTracks_TheWholeReadingIsUnavailable_NotAShortPlaylist()
    {
        var search = new FakeSearch(_ => new SearchLookup.Unavailable());

        var reading = await Source(Playlist(10), search, out _).ReadAsync(Id, 100, CancellationToken.None);

        Assert.IsType<PlaylistReading.Unavailable>(reading);
    }

    [Fact]
    public async Task Read_AFewDeezerFailures_AreJustTracksNotFound()
    {
        var search = new FakeSearch(q => q.EndsWith("Titre 3", StringComparison.Ordinal) ? new SearchLookup.Unavailable() : new SearchLookup.Found([Deezer(long.Parse(q[(q.LastIndexOf(' ') + 1)..], System.Globalization.CultureInfo.InvariantCulture), "Artiste", q["Artiste ".Length..])]));

        var reading = await Source(Playlist(30), search, out _).ReadAsync(Id, 100, CancellationToken.None);

        var content = Assert.IsType<PlaylistReading.Found>(reading).Playlist;
        Assert.Equal(29, content.Tracks.Count);
    }

    [Fact]
    public async Task Router_ASpotifyLinkGoesToSpotify_ADeezerIdToDeezer_AndAnUnreadableSpotifyLinkIsNotAPlaylist()
    {
        var deezerSearch = new FakeSearch(_ => new SearchLookup.Found([]));
        var spotifySource = Source(Playlist(2), deezerSearch, out var spotify);
        var deezer = new DeezerPlaylistSource(
            new CachedTrackListSource(new EmptyLists(), new RecordingMemoryCache(), new FixedOptionsMonitor<DeezerOptions>(new DeezerOptions())),
            new EmptyLists(),
            new CachedTrackSearch(deezerSearch, new RecordingMemoryCache(), new FixedOptionsMonitor<DeezerOptions>(new DeezerOptions())), new NoMetadata(), new NoShortLinks(), new NoPreviews(),
            new FixedOptionsMonitor<CatalogueOptions>(new CatalogueOptions()));
        var router = new PlaylistSourceRouter([spotifySource, deezer], deezer);

        var fromSpotify = await router.ReadAsync("https://open.spotify.com/playlist/" + Id + "?si=x", 100, CancellationToken.None);
        var notAPlaylist = await router.ReadAsync("https://open.spotify.com/album/" + Id, 100, CancellationToken.None);
        var fromDeezer = await router.ReadAsync("123456", 100, CancellationToken.None);

        Assert.IsType<PlaylistReading.Found>(fromSpotify);
        Assert.Equal(Id, spotify.AskedId);
        Assert.IsType<PlaylistReading.NotAPlaylist>(notAPlaylist);
        Assert.IsType<PlaylistReading.NotFound>(fromDeezer);
    }

    [Fact]
    public async Task Router_AQueuedReadStaysQueued_ItIsNeverAnOrdinaryRead()
    {
        var adapter = new QueueAwareAdapter();
        var router = new PlaylistSourceRouter([adapter], null!);

        Assert.IsType<PlaylistReading.NotFound>(await router.ReadQueuedAsync("lien", 100, CancellationToken.None));
        Assert.IsType<PlaylistReading.NotAPlaylist>(await router.ReadAsync("lien", 100, CancellationToken.None));
    }

    private sealed class QueueAwareAdapter : IPlaylistSourceAdapter
    {
        public bool IsFallback => false;

        public bool Handles(string input) => true;

        public bool HandlesOrigin(string? originReference) => true;

        public Task<PlaylistReading> ReadInputAsync(string input, int maxTracks, CancellationToken ct) => Task.FromResult<PlaylistReading>(new PlaylistReading.NotAPlaylist());

        public Task<PlaylistReading> ReadInputQueuedAsync(string input, int maxTracks, CancellationToken ct) => Task.FromResult<PlaylistReading>(new PlaylistReading.NotFound());

        public Task<PlaylistContent?> PeekAsync(long playlistId, string? originReference, int maxTracks, CancellationToken ct) => Task.FromResult<PlaylistContent?>(null);

        public Task<PlaylistCheck> CheckAsync(long playlistId, string? originReference, CancellationToken ct) => Task.FromResult<PlaylistCheck>(new PlaylistCheck.Unavailable());
    }

    private sealed class EmptyLists : ITrackListSource
    {
        public Task<PlaylistInfoLookup> GetPlaylistInfoAsync(long playlistId, CancellationToken ct = default) => Task.FromResult<PlaylistInfoLookup>(new PlaylistInfoLookup.NotFound());

        public Task<TrackListLookup> GetPlaylistTracksAsync(long playlistId, int limit, CancellationToken ct = default) => Task.FromResult<TrackListLookup>(new TrackListLookup.NotFound());

        public Task<TrackListLookup> GetChartTracksAsync(int limit, CancellationToken ct = default) => Task.FromResult<TrackListLookup>(new TrackListLookup.NotFound());
    }

    private sealed class NoShortLinks : IShortLinkResolver
    {
        public Task<ShortLinkLookup> ResolvePlaylistAsync(string shortLink, CancellationToken ct = default) => Task.FromResult<ShortLinkLookup>(new ShortLinkLookup.NotAPlaylist());
    }

    private sealed class NoPreviews : IPreviewProvider
    {
        public Task<PreviewLookup> GetPreviewAsync(long deezerTrackId, CancellationToken ct = default) => Task.FromResult<PreviewLookup>(new PreviewLookup.Missing());
    }

    private sealed class NoMetadata : ITrackMetadataSource
    {
        public Task<TrackMetadataLookup> GetTrackAsync(long deezerTrackId, CancellationToken ct = default) => Task.FromResult<TrackMetadataLookup>(new TrackMetadataLookup.NotFound());
    }

    [Fact]
    public async Task Check_UneSeuleLectureDePage_RendLaTailleEtUneEmpreinteQuiChangeQuandUnMorceauChange()
    {
        var search = new FakeSearch(_ => throw new InvalidOperationException("Une vérification ne cherche jamais chez Deezer."));
        var same = await Source(Playlist(5), search, out _).CheckAsync(1, "https://open.spotify.com/playlist/" + Id, CancellationToken.None);
        var again = await Source(Playlist(5), search, out _).CheckAsync(1, "https://open.spotify.com/playlist/" + Id, CancellationToken.None);
        var other = await Source(Playlist(6), search, out _).CheckAsync(1, "https://open.spotify.com/playlist/" + Id, CancellationToken.None);

        var first = Assert.IsType<PlaylistCheck.Found>(same);
        Assert.Equal(5, first.AnnouncedTracks);
        Assert.Equal(Assert.IsType<PlaylistCheck.Found>(again).Checksum, first.Checksum);
        Assert.NotEqual(Assert.IsType<PlaylistCheck.Found>(other).Checksum, first.Checksum);
        Assert.Equal(0, search.Calls);
    }

    [Fact]
    public async Task Check_PageIllisible_OuIntrouvable_NeConclutPasPareil_Piege16()
    {
        var search = new FakeSearch(_ => new SearchLookup.Found([]));

        Assert.IsType<PlaylistCheck.Unavailable>(await Source(new SourceLookup.Unavailable(), search, out _).CheckAsync(1, "https://open.spotify.com/playlist/" + Id, CancellationToken.None));
        Assert.IsType<PlaylistCheck.NotFound>(await Source(new SourceLookup.NotFound(), search, out _).CheckAsync(1, "https://open.spotify.com/playlist/" + Id, CancellationToken.None));
        Assert.IsType<PlaylistCheck.Unavailable>(await Source(Playlist(2), search, out _).CheckAsync(1, null, CancellationToken.None));
    }

    [Theory]
    [InlineData("37i9dQZF1DX8a1tdzq5tbM")]
    [InlineData("0000000000000000000000")]
    [InlineData("zzzzzzzzzzzzzzzzzzzzzz")]
    public void StableId_EstToujoursNegatif_JamaisCeluiD_UnePlaylistDeezer(string spotifyId) =>
        Assert.True(SpotifyPlaylistLink.StableId(spotifyId) < 0);

    private sealed class MemoryCacheStore : IPlaylistCacheStore
    {
        public Dictionary<string, string> Rows { get; } = [];

        public bool Expired { get; set; }

        public Task<StoredCacheEntry?> GetAsync(string key, TimeSpan sliding, TimeSpan max, CancellationToken ct = default) =>
            Task.FromResult(!Expired && Rows.TryGetValue(key, out var json) ? new StoredCacheEntry(json, TimeSpan.Zero) : null);

        public Task<StoredCacheEntry?> GetStaleAsync(string key, TimeSpan max, TimeSpan stale, CancellationToken ct = default) =>
            Task.FromResult(Rows.TryGetValue(key, out var json) ? new StoredCacheEntry(json, TimeSpan.Zero) : null);

        public Task SetAsync(string key, string json, TimeSpan sliding, TimeSpan max, CancellationToken ct = default)
        {
            Rows[key] = json;
            return Task.CompletedTask;
        }

        public Task ClearAsync(CancellationToken ct = default) => Task.CompletedTask;

        public Task RemoveByPrefixAsync(string keyPrefix, CancellationToken ct = default)
        {
            foreach (var key in Rows.Keys.Where(k => k.StartsWith(keyPrefix, StringComparison.Ordinal)).ToList())
                Rows.Remove(key);
            return Task.CompletedTask;
        }
    }

    private static SearchLookup AnswerAll(string q) =>
        new SearchLookup.Found([Deezer(Math.Abs(q.GetHashCode(StringComparison.Ordinal)), "Artiste", q["Artiste ".Length..])]);

    private static ConvertedPlaylistSource CachedSource(
        SourceLookup reply, FakeSearch search, MemoryCacheStore store, out FakeSpotify spotify, ITrackSubstitutions? substitutions = null)
    {
        spotify = new FakeSpotify(reply);
        return new ConvertedPlaylistSource(new SpotifyService(spotify), new PlaylistConverter(
            new CachedTrackSearch(search, new RecordingMemoryCache(), new FixedOptionsMonitor<DeezerOptions>(new DeezerOptions())),
            new FixedOptionsMonitor<CatalogueOptions>(new CatalogueOptions()), new FixedOptionsMonitor<RefreshOptions>(new RefreshOptions { BatchSize = 3, BatchDelay = TimeSpan.Zero }),
            TimeProvider.System, new ConvertedPlaylistCache(new FixedOptionsMonitor<DeezerOptions>(new DeezerOptions()), store), substitutions));
    }

    /// <param name="peekOnly">Refuser la lecture qui touche la date des remplacements (<see cref="ITrackSubstitutions.ApplyAsync"/>).</param>
    private sealed class OneSubstitution(long original, long replacement, bool peekOnly = false) : ITrackSubstitutions
    {
        public Task<IReadOnlyDictionary<long, SubstitutionInfo>> ApplyAsync(IReadOnlyCollection<long> ids, CancellationToken ct) =>
            peekOnly ? throw new InvalidOperationException("Regarder n'écrit rien.") : PeekAsync(ids, ct);

        public Task<IReadOnlyDictionary<long, SubstitutionInfo>> PeekAsync(IReadOnlyCollection<long> ids, CancellationToken ct) =>
            Task.FromResult<IReadOnlyDictionary<long, SubstitutionInfo>>(ids.Contains(original)
                ? new Dictionary<long, SubstitutionInfo> { [original] = new(original, replacement, InSeconds.Api.Modules.Catalogue.Contracts.SubstitutionKind.CloseVersion, "Artiste", "Version jouable", 7, 200) }
                : new Dictionary<long, SubstitutionInfo>());

        public Task<IReadOnlyList<RejectedSubstitution>> PeekRejectedAsync(IReadOnlyCollection<long> ids, CancellationToken ct) => Task.FromResult<IReadOnlyList<RejectedSubstitution>>([]);

        public Task<IReadOnlyList<SubstitutionRequest>> QueueAsync(IReadOnlyCollection<SubstitutionRequest> requests, SubstitutionOrigin origin, CancellationToken ct, long? deezerPlaylistId = null) =>
            Task.FromResult<IReadOnlyList<SubstitutionRequest>>([.. requests]);

        public Task<SubstitutionSearch> PeekSearchAsync(IReadOnlyCollection<long> originalDeezerTrackIds, CancellationToken ct) => throw new NotSupportedException();

        public SubstitutionsInProgress InProgress() => SubstitutionsInProgress.None;

        public void ForgetFailures(IEnumerable<long> originalDeezerTrackIds) => throw new NotSupportedException();

        public IReadOnlyDictionary<long, bool> PeekFailures(IEnumerable<long> originalDeezerTrackIds) => throw new NotSupportedException();

        public Task<SubstitutionProgress> ResolveNowAsync(IReadOnlyCollection<SubstitutionRequest> requests, SubstitutionOrigin origin, CancellationToken ct) => Task.FromResult(new SubstitutionProgress(0, false));

        public Task<bool> RejectAsync(long originalDeezerTrackId, CancellationToken ct) => Task.FromResult(false);
    }

    [Fact]
    public async Task Peek_SansConversionGardee_RendNull_SansLireLaPageNiChercherChezDeezer()
    {
        var search = new FakeSearch(AnswerAll);
        var source = CachedSource(Playlist(4), search, new MemoryCacheStore(), out var spotify);

        Assert.Null(await source.PeekAsync(-1, "https://open.spotify.com/playlist/" + Id, 100, CancellationToken.None));
        Assert.Null(await source.PeekAsync(-1, null, 100, CancellationToken.None));
        Assert.Null(spotify.AskedId);
        Assert.Equal(0, search.Calls);
    }

    [Fact]
    public async Task Peek_RendLaDerniereConversionMemePerimee_AvecSesRemplacements_SansRienAppeler()
    {
        var store = new MemoryCacheStore();
        var search = new FakeSearch(AnswerAll);
        var raw = Assert.IsType<PlaylistReading.Found>(await CachedSource(Playlist(4), search, store, out _).ReadAsync(Id, 100, CancellationToken.None)).Playlist;
        var calls = search.Calls;
        store.Expired = true;
        var source = CachedSource(new SourceLookup.Unavailable(), search, store, out var spotify, new OneSubstitution(raw.Tracks[1].DeezerTrackId, 987654, peekOnly: true));

        var peeked = await source.PeekAsync(raw.PlaylistId, "https://open.spotify.com/playlist/" + Id, 1200, CancellationToken.None);

        Assert.Equal(raw.Tracks.Count, peeked!.Tracks.Count);
        Assert.Equal(987654, peeked.Tracks[1].DeezerTrackId);
        Assert.Null(spotify.AskedId);
        Assert.Equal(calls, search.Calls);
    }

    [Fact]
    public async Task Substitution_AppliqueeApresLeCache_QuiResteLaConversionBrute()
    {
        var store = new MemoryCacheStore();
        var search = new FakeSearch(AnswerAll);
        var raw = Assert.IsType<PlaylistReading.Found>(await CachedSource(Playlist(4), search, store, out _).ReadAsync(Id, 100, CancellationToken.None)).Playlist;
        var victim = raw.Tracks[1].DeezerTrackId;
        var calls = search.Calls;

        var replaced = Assert.IsType<PlaylistReading.Found>(
            await CachedSource(Playlist(4), search, store, out _, new OneSubstitution(victim, 987654)).ReadAsync(Id, 100, CancellationToken.None)).Playlist;

        // Le remplaçant prend la place de l'original, avec son marqueur ; aucune recherche de plus, le cache n'est pas réécrit.
        Assert.Equal(raw.Tracks.Select(t => t.DeezerTrackId == victim ? 987654 : t.DeezerTrackId), replaced.Tracks.Select(t => t.DeezerTrackId));
        Assert.Equal(new TrackSubstitution(victim, InSeconds.Api.Modules.Catalogue.Contracts.SubstitutionKind.CloseVersion), replaced.Tracks[1].Substitution);
        Assert.Null(replaced.Tracks[0].Substitution);
        Assert.Equal(calls, search.Calls);
        var rawAgain = Assert.IsType<PlaylistReading.Found>(await CachedSource(Playlist(4), search, store, out _).ReadAsync(Id, 100, CancellationToken.None)).Playlist;
        Assert.Equal(raw.Tracks.Select(t => t.DeezerTrackId), rawAgain.Tracks.Select(t => t.DeezerTrackId));
    }

    [Fact]
    public async Task Substitution_UnRemplacantDejaDansLaListe_NEstPasAjouteDeuxFois_LeNatifGagne()
    {
        var store = new MemoryCacheStore();
        var search = new FakeSearch(AnswerAll);
        var raw = Assert.IsType<PlaylistReading.Found>(await CachedSource(Playlist(4), search, store, out _).ReadAsync(Id, 100, CancellationToken.None)).Playlist;
        var victim = raw.Tracks[0].DeezerTrackId;
        var native = raw.Tracks[2].DeezerTrackId;

        var replaced = Assert.IsType<PlaylistReading.Found>(
            await CachedSource(Playlist(4), search, store, out _, new OneSubstitution(victim, native)).ReadAsync(Id, 100, CancellationToken.None)).Playlist;

        // L'original disparaît, le natif garde sa place et reste sans marqueur : un titre n'apparaît qu'une fois.
        Assert.Equal(3, replaced.Tracks.Count);
        Assert.Single(replaced.Tracks, t => t.DeezerTrackId == native);
        Assert.All(replaced.Tracks, t => Assert.Null(t.Substitution));
    }

    [Fact]
    public async Task Substitution_LeTirageSansAttendre_Applique_LaDerniereListeMemePerimee()
    {
        var store = new MemoryCacheStore();
        var search = new FakeSearch(AnswerAll);
        var raw = Assert.IsType<PlaylistReading.Found>(await CachedSource(Playlist(4), search, store, out _).ReadAsync(Id, 100, CancellationToken.None)).Playlist;
        var victim = raw.Tracks[0].DeezerTrackId;
        store.Expired = true;

        var source = CachedSource(new SourceLookup.Unavailable(), search, store, out var spotify, new OneSubstitution(victim, 987654));
        var reading = Assert.IsType<PlaylistReading.Found>(await source.ReadCachedAsync(Id, 100, CancellationToken.None)).Playlist;

        Assert.Equal(987654, reading.Tracks[0].DeezerTrackId);
        Assert.Null(spotify.AskedId);
    }

    [Fact]
    public async Task Cache_UnePageInchangee_NeReconvertitJamais_UnePageModifieeSi()
    {
        var store = new MemoryCacheStore();
        var search = new FakeSearch(AnswerAll);
        var first = Assert.IsType<PlaylistReading.Found>(await CachedSource(Playlist(4), search, store, out _).ReadAsync(Id, 100, CancellationToken.None)).Playlist;
        var callsAfterFirst = search.Calls;

        // Même page : aucune recherche chez Deezer, le même résultat.
        var again = Assert.IsType<PlaylistReading.Found>(await CachedSource(Playlist(4), search, store, out _).ReadAsync(Id, 100, CancellationToken.None)).Playlist;
        Assert.Equal(callsAfterFirst, search.Calls);
        Assert.Equal(first.Tracks.Select(t => t.DeezerTrackId), again.Tracks.Select(t => t.DeezerTrackId));

        // Page modifiée (un morceau de plus) : la conversion est refaite, et remplace la précédente.
        var changed = Assert.IsType<PlaylistReading.Found>(await CachedSource(Playlist(5), search, store, out _).ReadAsync(Id, 100, CancellationToken.None)).Playlist;
        Assert.True(search.Calls > callsAfterFirst);
        Assert.Equal(5, changed.Tracks.Count);
    }

    [Fact]
    public async Task Cache_LeTirage_RendLaDerniereListeMemePerimee_SansAppelerSpotifyNiDeezer()
    {
        var store = new MemoryCacheStore();
        var search = new FakeSearch(AnswerAll);
        await CachedSource(Playlist(4), search, store, out _).ReadAsync(Id, 100, CancellationToken.None);
        var calls = search.Calls;
        store.Expired = true;

        var source = CachedSource(new SourceLookup.Unavailable(), search, store, out var spotify);
        var reading = await source.ReadCachedAsync(Id, 100, CancellationToken.None);

        Assert.Equal(4, Assert.IsType<PlaylistReading.Found>(reading).Playlist.Tracks.Count);
        Assert.Null(spotify.AskedId);
        Assert.Equal(calls, search.Calls);
    }

    [Fact]
    public async Task Cache_SansRienDeGarde_LeTirageLitCommeAvant()
    {
        var spotifySource = CachedSource(Playlist(3), new FakeSearch(AnswerAll), new MemoryCacheStore(), out var spotify);

        var reading = await spotifySource.ReadCachedAsync(Id, 100, CancellationToken.None);

        Assert.Equal(3, Assert.IsType<PlaylistReading.Found>(reading).Playlist.Tracks.Count);
        Assert.Equal(Id, spotify.AskedId);
    }

    [Fact]
    public async Task Cache_NeGardeQueDesMetadonneesPubliques_Piege47()
    {
        var store = new MemoryCacheStore();
        await CachedSource(Playlist(2), new FakeSearch(AnswerAll), store, out _).ReadAsync(Id, 100, CancellationToken.None);

        var json = Assert.Single(store.Rows).Value;

        Assert.DoesNotContain("previewUrl", json, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(".mp3", json, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Cache_UneConversionPartielle_ParcePanneDeDeezer_NEstPasGardee_Piege16()
    {
        var store = new MemoryCacheStore();
        // Une recherche sur dix ne répond pas (sous les 20 % : la lecture est rendue, mais incomplète).
        var search = new FakeSearch(q => q.EndsWith("Titre 3", StringComparison.Ordinal) ? new SearchLookup.Unavailable() : AnswerAll(q));
        var first = await CachedSource(Playlist(10), search, store, out _).ReadAsync(Id, 100, CancellationToken.None);
        Assert.True(Assert.IsType<PlaylistReading.Found>(first).Playlist.Partial);
        // Gardée à part, jamais à la place d'une conversion complète.
        Assert.EndsWith(":partial", Assert.Single(store.Rows).Key, StringComparison.Ordinal);

        // La création du défi, dans sa transaction juste après, la reprend sans une recherche.
        var calls = search.Calls;
        var link = SpotifyPlaylistLink.CanonicalLink(Id);
        Assert.True(Assert.IsType<PlaylistReading.Found>(await CachedSource(Playlist(10), search, store, out _).ReadInputAsync(link, 100, CancellationToken.None)).Playlist.Partial);
        Assert.Equal(calls, search.Calls);

        // La file, elle, refait les recherches, au lieu de garder pour longtemps une liste amputée ; complète, la conversion efface la partielle.
        var full = await CachedSource(Playlist(10), new FakeSearch(AnswerAll), store, out _).ReadInputQueuedAsync(link, 100, CancellationToken.None);
        Assert.False(Assert.IsType<PlaylistReading.Found>(full).Playlist.Partial);
        Assert.DoesNotContain(":partial", Assert.Single(store.Rows).Key, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Cache_Expire_MemePage_ReconvertitEtUneLigneIllisibleVautAbsent()
    {
        var store = new MemoryCacheStore();
        var search = new FakeSearch(AnswerAll);
        await CachedSource(Playlist(3), search, store, out _).ReadAsync(Id, 100, CancellationToken.None);
        var calls = search.Calls;
        store.Expired = true;

        await CachedSource(Playlist(3), search, store, out _).ReadAsync(Id, 100, CancellationToken.None);
        Assert.True(search.Calls > calls);

        store.Expired = false;
        foreach (var key in store.Rows.Keys.ToList())
            store.Rows[key] = "{pas du json";
        var reading = await CachedSource(Playlist(3), search, store, out _).ReadAsync(Id, 100, CancellationToken.None);
        Assert.IsType<PlaylistReading.Found>(reading);
    }
}

/// <summary>Lire par l'identifiant : les tests parlent de playlists, pas de liens.</summary>
internal static class ConvertedPlaylistSourceExtensions
{
    public static Task<PlaylistReading> ReadAsync(this ConvertedPlaylistSource source, string spotifyId, int maxTracks, CancellationToken ct) =>
        source.ReadInputAsync(SpotifyPlaylistLink.CanonicalLink(spotifyId), maxTracks, ct);

    public static Task<PlaylistReading> ReadCachedAsync(this ConvertedPlaylistSource source, string spotifyId, int maxTracks, CancellationToken ct) =>
        source.ReadInputCachedAsync(SpotifyPlaylistLink.CanonicalLink(spotifyId), maxTracks, ct);
}
