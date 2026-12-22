using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Catalogue.Persistence;
using InSeconds.Deezer;
using InSeconds.UnitTests.Support;
using Microsoft.Extensions.Options;

namespace InSeconds.UnitTests.Catalogue;

/// <summary>La lecture d'une playlist Deezer collée par un joueur : les trois cas distincts, les morceaux jouables seuls, les extraits frais.</summary>
public class DeezerPlaylistSourceTests
{
    private static DeezerTrack Track(long id, string? preview = "https://cdn/x.mp3", string title = "Titre", string artist = "Artiste", string? cover = "abc") =>
        new(id, artist, title, preview, cover, null, null, null);

    private static DeezerPlaylistSource Source(
        FakeLists? lists = null, FakeShortLinks? shortLinks = null, FakePreviews? previews = null, ITrackSubstitutions? substitutions = null)
    {
        lists ??= new FakeLists();
        return new(new CachedTrackListSource(lists, new RecordingMemoryCache(), new FixedOptionsMonitor<DeezerOptions>(new DeezerOptions())), lists,
            new CachedTrackSearch(new NoSearch(), new RecordingMemoryCache(), new FixedOptionsMonitor<DeezerOptions>(new DeezerOptions())), new NoMetadata(), shortLinks ?? new FakeShortLinks(), previews ?? new FakePreviews(), new FixedOptions(new CatalogueOptions()), substitutions);
    }

    private static SubstitutionInfo Replacement(long original, long replacement) =>
        new(original, replacement, InSeconds.Api.Modules.Catalogue.Contracts.SubstitutionKind.CloseVersion, "Artiste", $"Remplaçant {replacement}", 7, 200);

    [Fact]
    public async Task Read_AMutedTrackWithASubstitution_IsReplacedByItsPlayableVersion_AndNoLongerCountsAsMuted()
    {
        var lists = new FakeLists { Tracks = [Track(1), Track(2, preview: null), Track(3, preview: null)] };
        var substitutions = new FakeSubstitutions { Applied = { [2] = Replacement(2, 22) } };

        var found = Assert.IsType<PlaylistReading.Found>(await Source(lists, substitutions: substitutions).ReadAsync("123456", 100, CancellationToken.None)).Playlist;

        Assert.Equal([1L, 22L], found.Tracks.Select(t => t.DeezerTrackId));
        Assert.Equal("Remplaçant 22", found.Tracks[1].Title);
        Assert.Equal([3L], found.Silent!.Select(t => t.DeezerTrackId));
        Assert.Equal(5, found.AnnouncedTrackCount);
    }

    [Fact]
    public async Task Read_TheReplacementAlreadyInThePlaylist_AppearsOnlyOnce()
    {
        var lists = new FakeLists { Tracks = [Track(1), Track(2, preview: null)] };
        var substitutions = new FakeSubstitutions { Applied = { [2] = Replacement(2, 1) } };

        var found = Assert.IsType<PlaylistReading.Found>(await Source(lists, substitutions: substitutions).ReadAsync("123456", 100, CancellationToken.None)).Playlist;

        Assert.Equal([1L], found.Tracks.Select(t => t.DeezerTrackId));
        Assert.Empty(found.Silent!);
    }

    [Fact]
    public async Task Read_MutedTracksWithoutASubstitution_AreQueued_WithTheirDurationAndIsrc_AndOnlyThose()
    {
        var lists = new FakeLists { Tracks = [Track(1), Track(2, preview: null) with { DurationSeconds = 210, Isrc = "FRZ039800212" }, Track(3, preview: null)] };
        var substitutions = new FakeSubstitutions { Applied = { [3] = Replacement(3, 33) } };

        await Source(lists, substitutions: substitutions).ReadAsync("123456", 100, CancellationToken.None);

        var queued = Assert.Single(substitutions.Queued);
        Assert.Equal(new SubstitutionRequest(2, "Artiste", "Titre", 210, "FRZ039800212"), queued.Request);
        Assert.Equal(SubstitutionOrigin.DeezerPlaylist, queued.Origin);
        var content = Assert.IsType<PlaylistReading.Found>(await Source(lists, substitutions: substitutions).ReadAsync("123456", 100, CancellationToken.None)).Playlist;
        Assert.Equal(queued.Request, Assert.Single(content.Pending!));
    }

    [Fact]
    public async Task Read_MutedTracksAlreadySearchedInVain_StaySilent_ButAreNoLongerPending()
    {
        var lists = new FakeLists { Tracks = [Track(1), Track(2, preview: null), Track(3, preview: null)] };
        var substitutions = new FakeSubstitutions { SearchedInVain = { 2, 3 } };

        var found = Assert.IsType<PlaylistReading.Found>(await Source(lists, substitutions: substitutions).ReadAsync("123456", 100, CancellationToken.None)).Playlist;

        Assert.Equal([2L, 3L], found.Silent!.Select(t => t.DeezerTrackId));
        Assert.Null(found.Pending);
    }

    [Fact]
    public async Task Read_WithoutMutedTracks_NothingIsQueued()
    {
        var substitutions = new FakeSubstitutions();

        await Source(new FakeLists { Tracks = [Track(1), Track(2)] }, substitutions: substitutions).ReadAsync("123456", 100, CancellationToken.None);

        Assert.Empty(substitutions.Queued);
    }

    [Fact]
    public async Task Read_ATrackTheListSaysPlayable_KeepsItsOriginal_EvenWithAnActiveSubstitution()
    {
        // L'extrait de l'original est revenu : la liste le donne avec extrait, l'original passe avant le remplacement.
        var lists = new FakeLists { Tracks = [Track(1), Track(2), Track(3)] };
        var substitutions = new FakeSubstitutions { Applied = { [2] = Replacement(2, 22) } };

        var found = Assert.IsType<PlaylistReading.Found>(await Source(lists, substitutions: substitutions).ReadAsync("123456", 100, CancellationToken.None)).Playlist;

        Assert.Equal([1L, 2L, 3L], found.Tracks.Select(t => t.DeezerTrackId));
        Assert.All(found.Tracks, t => Assert.Null(t.Substitution));
        Assert.Equal(0, substitutions.ApplyCalls);
    }

    [Fact]
    public async Task Read_AMutedTrackWithASubstitution_IsReplacedAtTheEnd_WithItsMarker()
    {
        var lists = new FakeLists { Tracks = [Track(1), Track(2, preview: null), Track(3)] };
        var substitutions = new FakeSubstitutions { Applied = { [2] = Replacement(2, 22) } };

        var found = Assert.IsType<PlaylistReading.Found>(await Source(lists, substitutions: substitutions).ReadAsync("123456", 100, CancellationToken.None)).Playlist;

        Assert.Equal([1L, 3L, 22L], found.Tracks.Select(t => t.DeezerTrackId));
        Assert.Equal(new TrackSubstitution(2, InSeconds.Api.Modules.Catalogue.Contracts.SubstitutionKind.CloseVersion), found.Tracks[2].Substitution);
        Assert.Equal(1, substitutions.ApplyCalls);
    }

    [Fact]
    public async Task Peek_RienEnCache_RendNull_SansAppelerDeezer()
    {
        var lists = new FakeLists { Tracks = [Track(1)] };

        Assert.Null(await Source(lists).PeekAsync(123456, null, 100, CancellationToken.None));
        Assert.Null(lists.InfoId);
    }

    [Fact]
    public async Task Peek_RendLaListeAvecSesRemplacements_SansToucherLeurDate_NiMettreDeRechercheEnFile()
    {
        var lists = new FakeLists { Tracks = [Track(1), Track(2, preview: null), Track(3, preview: null)] };
        var substitutions = new FakeSubstitutions { Applied = { [2] = Replacement(2, 22) } };
        var source = Source(lists, substitutions: substitutions);
        await source.ReadAsync("123456", 100, CancellationToken.None);
        var (applied, queued) = (substitutions.ApplyCalls, substitutions.Queued.Count);

        var peeked = await source.PeekAsync(123456, null, 100, CancellationToken.None);

        Assert.Equal([1L, 22L], peeked!.Tracks.Select(t => t.DeezerTrackId));
        Assert.Equal([3L], peeked.Silent!.Select(t => t.DeezerTrackId));
        // Le titre remplacé n'est plus muet, mais reste compté dans la recherche.
        Assert.Equal([2L, 3L], peeked.SilentOriginals!);
        Assert.Equal((applied, queued), (substitutions.ApplyCalls, substitutions.Queued.Count));
    }

    private sealed class FakeSubstitutions : ITrackSubstitutions
    {
        public Dictionary<long, SubstitutionInfo> Applied { get; } = [];

        public List<(SubstitutionRequest Request, SubstitutionOrigin Origin)> Queued { get; } = [];

        public int ApplyCalls { get; private set; }

        public Task<IReadOnlyDictionary<long, SubstitutionInfo>> ApplyAsync(IReadOnlyCollection<long> originalDeezerTrackIds, CancellationToken ct)
        {
            ApplyCalls++;
            return Task.FromResult<IReadOnlyDictionary<long, SubstitutionInfo>>(Applied.Where(a => originalDeezerTrackIds.Contains(a.Key)).ToDictionary(a => a.Key, a => a.Value));
        }

        public Task<IReadOnlyDictionary<long, SubstitutionInfo>> PeekAsync(IReadOnlyCollection<long> originalDeezerTrackIds, CancellationToken ct) =>
            Task.FromResult<IReadOnlyDictionary<long, SubstitutionInfo>>(Applied.Where(a => originalDeezerTrackIds.Contains(a.Key)).ToDictionary(a => a.Key, a => a.Value));

        public Task<IReadOnlyList<RejectedSubstitution>> PeekRejectedAsync(IReadOnlyCollection<long> originalDeezerTrackIds, CancellationToken ct) => Task.FromResult<IReadOnlyList<RejectedSubstitution>>([]);

        public Task<SubstitutionProgress> ResolveNowAsync(IReadOnlyCollection<SubstitutionRequest> requests, SubstitutionOrigin origin, CancellationToken ct) => Task.FromResult(new SubstitutionProgress(0, false));

        public Task<SubstitutionSearch> PeekSearchAsync(IReadOnlyCollection<long> originalDeezerTrackIds, CancellationToken ct) => throw new NotSupportedException();

        public SubstitutionsInProgress InProgress() => SubstitutionsInProgress.None;

        public void ForgetFailures(IEnumerable<long> originalDeezerTrackIds) => throw new NotSupportedException();

        public IReadOnlyDictionary<long, bool> PeekFailures(IEnumerable<long> originalDeezerTrackIds) => throw new NotSupportedException();

        /// <summary>Les titres déjà cherchés sans succès : ils ne sont plus mis en file.</summary>
        public HashSet<long> SearchedInVain { get; } = [];

        public Task<IReadOnlyList<SubstitutionRequest>> QueueAsync(IReadOnlyCollection<SubstitutionRequest> requests, SubstitutionOrigin origin, CancellationToken ct, long? deezerPlaylistId = null)
        {
            var todo = requests.Where(r => !SearchedInVain.Contains(r.OriginalDeezerTrackId)).ToList();
            Queued.AddRange(todo.Select(r => (r, origin)));
            return Task.FromResult<IReadOnlyList<SubstitutionRequest>>(todo);
        }

        public Task<bool> RejectAsync(long originalDeezerTrackId, CancellationToken ct) => Task.FromResult(false);
    }

    [Theory]
    [InlineData("123456")]
    [InlineData("https://www.deezer.com/fr/playlist/123456")]
    [InlineData("deezer.com/playlist/123456?utm_source=x")]
    public async Task Read_AcceptsAnIdOrALongLink(string input)
    {
        var lists = new FakeLists { Tracks = [Track(1), Track(2)] };

        var reading = await Source(lists).ReadAsync(input, 100, CancellationToken.None);

        var found = Assert.IsType<PlaylistReading.Found>(reading);
        Assert.Equal(123456, lists.InfoId);
        Assert.Equal("Ma playlist", found.Playlist.Title);
        Assert.Equal(2, found.Playlist.Tracks.Count);
    }

    [Theory]
    [InlineData("")]
    [InlineData("pas une playlist")]
    [InlineData("https://www.deezer.com/fr/album/123")]
    [InlineData("https://exemple.test/playlist/123")]
    public async Task Read_AnythingElse_IsNotAPlaylist_AndNothingIsAskedOfDeezer(string input)
    {
        var lists = new FakeLists();

        var reading = await Source(lists).ReadAsync(input, 100, CancellationToken.None);

        Assert.IsType<PlaylistReading.NotAPlaylist>(reading);
        Assert.Null(lists.InfoId);
    }

    [Fact]
    public async Task Read_ShortLink_IsResolvedThenRead()
    {
        var lists = new FakeLists { Tracks = [Track(1)] };
        var shortLinks = new FakeShortLinks { Reply = new ShortLinkLookup.Found(777) };

        var reading = await Source(lists, shortLinks).ReadAsync("https://link.deezer.com/s/abcdef", 100, CancellationToken.None);

        Assert.IsType<PlaylistReading.Found>(reading);
        Assert.Equal(777, lists.InfoId);
    }

    [Fact]
    public async Task Read_ShortLinkToAnotherPage_IsNotAPlaylist_AndAnOutageStaysUnavailable()
    {
        var other = await Source(shortLinks: new FakeShortLinks { Reply = new ShortLinkLookup.NotAPlaylist() })
            .ReadAsync("https://link.deezer.com/s/abcdef", 100, CancellationToken.None);
        var down = await Source(shortLinks: new FakeShortLinks { Reply = new ShortLinkLookup.Unavailable() })
            .ReadAsync("https://link.deezer.com/s/abcdef", 100, CancellationToken.None);

        Assert.IsType<PlaylistReading.NotAPlaylist>(other);
        Assert.IsType<PlaylistReading.Unavailable>(down);
    }

    [Fact]
    public async Task Read_KeepsOnlyPlayableTracks_WithoutDuplicates_InDeezerOrder()
    {
        var lists = new FakeLists { Tracks = [Track(3), Track(1, preview: null), Track(2, preview: ""), Track(3), Track(4)] };

        var reading = await Source(lists).ReadAsync("1", 100, CancellationToken.None);

        var found = Assert.IsType<PlaylistReading.Found>(reading);
        Assert.Equal([3L, 4L], found.Playlist.Tracks.Select(t => t.DeezerTrackId));
        Assert.Equal(5, found.Playlist.AnnouncedTrackCount);
    }

    [Fact]
    public async Task Read_GivesCleanTitleAndCoverUrl_AndNoCoverWithoutHash()
    {
        var lists = new FakeLists { Tracks = [Track(1, title: "Titre (Remastered 2011)", cover: "hash1"), Track(2, cover: null)] };

        var found = Assert.IsType<PlaylistReading.Found>(await Source(lists).ReadAsync("1", 100, CancellationToken.None));

        Assert.Equal("Titre (Remastered 2011)", found.Playlist.Tracks[0].Title);
        Assert.Equal("Titre", found.Playlist.Tracks[0].DisplayTitle);
        Assert.Contains("hash1", found.Playlist.Tracks[0].CoverUrl);
        Assert.Null(found.Playlist.Tracks[1].CoverUrl);
    }

    [Fact]
    public async Task Read_CapsTheLimitAskedOfDeezer_AndRefusesANonPositiveOne()
    {
        var lists = new FakeLists { Tracks = [Track(1)] };

        await Source(lists).ReadAsync("1", 100_000, CancellationToken.None);
        Assert.Equal(DeezerPlaylistSource.MaxTracksCap, lists.TracksLimit);

        await Assert.ThrowsAsync<ArgumentOutOfRangeException>(() => Source(lists).ReadAsync("1", 0, CancellationToken.None));
    }

    [Fact]
    public async Task Read_DeezerAnswers_ArePassedOnWithoutConcludingOnAnOutage()
    {
        var notFound = await Source(new FakeLists { Info = new PlaylistInfoLookup.NotFound() }).ReadAsync("1", 10, CancellationToken.None);
        var infoDown = await Source(new FakeLists { Info = new PlaylistInfoLookup.Unavailable() }).ReadAsync("1", 10, CancellationToken.None);
        var tracksDown = await Source(new FakeLists { TracksReply = new TrackListLookup.Unavailable() }).ReadAsync("1", 10, CancellationToken.None);
        var tracksGone = await Source(new FakeLists { TracksReply = new TrackListLookup.NotFound() }).ReadAsync("1", 10, CancellationToken.None);

        Assert.IsType<PlaylistReading.NotFound>(notFound);
        Assert.IsType<PlaylistReading.Unavailable>(infoDown);
        Assert.IsType<PlaylistReading.Unavailable>(tracksDown);
        Assert.IsType<PlaylistReading.NotFound>(tracksGone);
    }

    [Fact]
    public async Task GetPreviewUrls_KeepsOnlyFoundPreviews_AndAsksOncePerTrack()
    {
        var previews = new FakePreviews(missing: [2]);

        var urls = await Source(previews: previews).GetPreviewUrlsAsync([1, 2, 3, 3], CancellationToken.None);

        Assert.Equal([1L, 3L], urls.Urls.Keys.Order());
        Assert.Empty(urls.Unavailable);
        Assert.Equal(3, previews.Calls);
    }

    [Fact]
    public async Task GetPreviewUrls_ADeezerOutageIsNotAMissingPreview()
    {
        var urls = await Source(previews: new FakePreviews(missing: [2], down: [3])).GetPreviewUrlsAsync([1, 2, 3], CancellationToken.None);

        Assert.Equal([1L], urls.Urls.Keys);
        Assert.Equal([3L], urls.Unavailable);
    }

    [Fact]
    public async Task GetPreviewUrls_WithNoTrack_AsksNothing()
    {
        var previews = new FakePreviews();

        var urls = await Source(previews: previews).GetPreviewUrlsAsync([], CancellationToken.None);

        Assert.Empty(urls.Urls);
        Assert.Equal(0, previews.Calls);
    }

    [Fact]
    public async Task GetPreviewUrls_NeverRunsMoreLookupsAtOnceThanTheCap()
    {
        var previews = new FakePreviews();

        await Source(previews: previews).GetPreviewUrlsAsync([.. Enumerable.Range(1, 12).Select(i => (long)i)], CancellationToken.None);

        Assert.InRange(previews.MaxInFlight, 1, DeezerTrackPreviews.MaxParallelLookups);
    }

    [Fact]
    public async Task Check_Trouvee_DitLaTailleAnnoncee_SansToucherAuxMorceaux()
    {
        var lists = new FakeLists { Info = new PlaylistInfoLookup.Found(new DeezerPlaylistInfo(1, "Ma playlist", 1141)) };

        var check = await Source(lists).CheckAsync(123456, null, CancellationToken.None);

        Assert.Equal(1141, Assert.IsType<PlaylistCheck.Found>(check).AnnouncedTracks);
        Assert.Equal(123456, lists.InfoId);
        Assert.Equal(0, lists.TracksLimit);
    }

    [Fact]
    public async Task Check_Introuvable_EtIndisponible_SeDistinguent()
    {
        Assert.IsType<PlaylistCheck.NotFound>(await Source(new FakeLists { Info = new PlaylistInfoLookup.NotFound() }).CheckAsync(1, null, CancellationToken.None));
        Assert.IsType<PlaylistCheck.Unavailable>(await Source(new FakeLists { Info = new PlaylistInfoLookup.Unavailable() }).CheckAsync(1, null, CancellationToken.None));
    }

    private sealed class FakeLists : ITrackListSource
    {
        public long? InfoId { get; private set; }

        public int TracksLimit { get; private set; }

        public PlaylistInfoLookup Info { get; set; } = new PlaylistInfoLookup.Found(new DeezerPlaylistInfo(1, "Ma playlist", 5));

        public IReadOnlyList<DeezerTrack> Tracks { get; set; } = [];

        public TrackListLookup? TracksReply { get; set; }

        public Task<PlaylistInfoLookup> GetPlaylistInfoAsync(long playlistId, CancellationToken ct = default)
        {
            InfoId = playlistId;
            return Task.FromResult(Info);
        }

        public Task<TrackListLookup> GetPlaylistTracksAsync(long playlistId, int limit, CancellationToken ct = default)
        {
            TracksLimit = limit;
            return Task.FromResult(TracksReply ?? new TrackListLookup.Found(Tracks));
        }

        public Task<TrackListLookup> GetChartTracksAsync(int limit, CancellationToken ct = default) => throw new NotSupportedException();
    }

    private sealed class FakeShortLinks : IShortLinkResolver
    {
        public ShortLinkLookup Reply { get; set; } = new ShortLinkLookup.NotAPlaylist();

        public Task<ShortLinkLookup> ResolvePlaylistAsync(string shortLink, CancellationToken ct = default) => Task.FromResult(Reply);
    }

    private sealed class FakePreviews(long[]? missing = null, long[]? down = null) : IPreviewProvider
    {
        private int _inFlight;
        private int _calls;

        public int MaxInFlight { get; private set; }

        public int Calls => _calls;

        public async Task<PreviewLookup> GetPreviewAsync(long deezerTrackId, CancellationToken ct = default)
        {
            Interlocked.Increment(ref _calls);
            var now = Interlocked.Increment(ref _inFlight);
            lock (this)
            {
                MaxInFlight = Math.Max(MaxInFlight, now);
            }

            await Task.Delay(20, ct);
            Interlocked.Decrement(ref _inFlight);
            if (down?.Contains(deezerTrackId) == true)
                return new PreviewLookup.Unavailable();
            return missing?.Contains(deezerTrackId) == true ? new PreviewLookup.Missing() : new PreviewLookup.Found($"u{deezerTrackId}");
        }
    }

    private sealed class FixedOptions(CatalogueOptions value) : IOptionsMonitor<CatalogueOptions>
    {
        public CatalogueOptions CurrentValue => value;

        public CatalogueOptions Get(string? name) => value;

        public IDisposable? OnChange(Action<CatalogueOptions, string?> listener) => null;
    }

    private sealed class NoSearch : ITrackSearch
    {
        public Task<SearchLookup> SearchAsync(string query, int limit, CancellationToken ct = default) => Task.FromResult<SearchLookup>(new SearchLookup.Found([]));
    }

    private sealed class NoMetadata : ITrackMetadataSource
    {
        public Task<TrackMetadataLookup> GetTrackAsync(long deezerTrackId, CancellationToken ct = default) => Task.FromResult<TrackMetadataLookup>(new TrackMetadataLookup.NotFound());
    }
}
