using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Catalogue.Persistence;
using InSeconds.Deezer;
using InSeconds.UnitTests.Support;

namespace InSeconds.UnitTests.Catalogue;

/// <summary>La recherche et la lecture d'un morceau pour retrouver un titre perdu de Spotify : seuls les extraits jouables, une panne n'est jamais « introuvable ».</summary>
public class DeezerPlaylistSearchTests
{
    private static DeezerTrack Track(long id, string? preview = "https://cdn/x.mp3") => new(id, "Artiste", "Titre", preview, "abc", null, null, null);

    private static DeezerPlaylistSource Source(SearchLookup search, TrackMetadataLookup metadata) =>
        new(new CachedTrackListSource(new NoLists(), new RecordingMemoryCache(), new FixedOptionsMonitor<DeezerOptions>(new DeezerOptions())),
            new NoLists(),
            new CachedTrackSearch(new Search(search), new RecordingMemoryCache(), new FixedOptionsMonitor<DeezerOptions>(new DeezerOptions())),
            new Metadata(metadata), new NoShortLinks(), new NoPreviews(), new FixedOptionsMonitor<CatalogueOptions>(new CatalogueOptions()));

    [Fact]
    public async Task Search_KeepsOnlyPlayableDistinctHits_WithoutCover()
    {
        var source = Source(new SearchLookup.Found([Track(1), Track(1), Track(2, preview: null), Track(3)]), new TrackMetadataLookup.NotFound());

        var result = await source.SearchTracksAsync("artiste titre", 10, CancellationToken.None);

        var found = Assert.IsType<PlaylistSearch.Found>(result);
        Assert.Equal([1L, 3L], found.Hits.Select(h => h.DeezerTrackId));
    }

    [Fact]
    public async Task Search_ADeezerOutage_IsUnavailable()
    {
        var result = await Source(new SearchLookup.Unavailable(), new TrackMetadataLookup.NotFound()).SearchTracksAsync("x y", 10, CancellationToken.None);

        Assert.IsType<PlaylistSearch.Unavailable>(result);
    }

    [Fact]
    public async Task GetTrack_Playable_IsFound()
    {
        var result = await Source(new SearchLookup.Found([]), new TrackMetadataLookup.Found(Track(5))).GetTrackAsync(5, CancellationToken.None);

        Assert.Equal(5, Assert.IsType<PlaylistTrackLookup.Found>(result).Track.DeezerTrackId);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task GetTrack_WithoutPreviewOrMissing_IsNotPlayable(bool missing)
    {
        TrackMetadataLookup metadata = missing ? new TrackMetadataLookup.NotFound() : new TrackMetadataLookup.Found(Track(5, preview: null));

        var result = await Source(new SearchLookup.Found([]), metadata).GetTrackAsync(5, CancellationToken.None);

        Assert.IsType<PlaylistTrackLookup.NotPlayable>(result);
    }

    [Fact]
    public async Task GetTrack_ADeezerOutage_IsUnavailable_NeverNotPlayable()
    {
        var result = await Source(new SearchLookup.Found([]), new TrackMetadataLookup.Unavailable()).GetTrackAsync(5, CancellationToken.None);

        Assert.IsType<PlaylistTrackLookup.Unavailable>(result);
    }

    private sealed class Search(SearchLookup answer) : ITrackSearch
    {
        public Task<SearchLookup> SearchAsync(string query, int limit, CancellationToken ct = default) => Task.FromResult(answer);
    }

    private sealed class Metadata(TrackMetadataLookup answer) : ITrackMetadataSource
    {
        public Task<TrackMetadataLookup> GetTrackAsync(long deezerTrackId, CancellationToken ct = default) => Task.FromResult(answer);
    }

    private sealed class NoLists : ITrackListSource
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
}
