using System.Net;
using System.Net.Http.Json;
using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.Deezer;
using InSeconds.IntegrationTests.Daily;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Options;

namespace InSeconds.IntegrationTests.Playlists;

/// <summary>
/// « Synchronisation des muets » de la fiche admin, sur la vraie source de playlist et la vraie file de recherche (seul Deezer est faux) : où en est la recherche, ce que la
/// liste en dit, et « Actualiser » qui la relance quand Deezer l'a arrêtée.
/// </summary>
public class AdminSilentSearchTests(PostgresFixture postgres) : IAsyncLifetime
{
    private const string Pasted = "https://www.deezer.com/fr/playlist/9876543210";

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private readonly FakeLists _lists = new();
    private readonly GatedFinder _finder = new();
    private GameApi _game = null!;

    public async ValueTask InitializeAsync()
    {
        _game = await GameApi.CreateAsync(
            await postgres.CreateDatabaseAsync(), tracks: 0, settings: new Dictionary<string, string> { ["Catalogue:Substitution:BatchPauseSeconds"] = "0" },
            services =>
            {
                services.RemoveAll<ITrackListSource>();
                services.AddSingleton<ITrackListSource>(_lists);
                services.RemoveAll<CachedTrackListSource>();
                services.AddTransient(sp => new CachedTrackListSource(_lists, sp.GetRequiredService<DeezerCache>().Memory, sp.GetRequiredService<IOptionsMonitor<DeezerOptions>>()));
                services.RemoveAll<IPlayableVersionFinder>();
                services.AddSingleton<IPlayableVersionFinder>(_finder);
            });
        var alice = await _game.NewPlayerAsync("Alice");
        await _game.Api.ExecuteAsync($"INSERT INTO players.account_permissions (player_id, key, granted_at) VALUES ('{alice.Id}', 'players.tester', now())");
        _lists.Set(playable: 12, silent: 5);
        _create = () => alice.Client.PostAsJsonAsync("/api/playlists", new CreatePlaylistChallenge(Pasted), Ct);
    }

    private Func<Task<HttpResponseMessage>> _create = null!;

    public ValueTask DisposeAsync()
    {
        _finder.Open();
        return _game.DisposeAsync();
    }

    [Fact]
    public async Task RechercheEnCours_NEstPasUnProbleme_PuisLesCompteursDeLaListeSuivent()
    {
        _finder.Answer = Answer.Found;
        (await _create()).EnsureSuccessStatusCode();
        await _finder.WaitForCallAsync(1);

        var row = await RowAsync();
        var running = (await FicheAsync(row.Id)).Search!;

        Assert.Equal((5, true, false), (row.Silent, row.Searching, row.Problem));
        Assert.Equal((0, 0, 5, "running"), (running.Replaced, running.WithoutVersion, running.Left, running.State));
        Assert.NotNull(running.Since);
        // Elle tourne : « Actualiser » garde sa pause ordinaire.
        Assert.Equal(HttpStatusCode.TooManyRequests, (await RefreshAsync(row.Id)).StatusCode);

        _finder.Open();
        await WaitForAsync(async () => !(await RowAsync()).Searching && (await RowAsync()).Silent == 0);
        var (after, detail) = (await RowAsync(), await FicheAsync(row.Id));

        // Personne n'a rouvert la playlist : c'est la fin de la recherche qui a recompté.
        Assert.Equal((17, 0, false), (after.Playable, after.Silent, after.Problem));
        Assert.Equal(after, detail.Playlist);
        Assert.Equal((5, 0, 0, "done"), (detail.Search!.Replaced, detail.Search.WithoutVersion, detail.Search.Left, detail.Search.State));
        Assert.NotNull(detail.Search.Since);
        Assert.Equal(1, _lists.Reads);
    }

    [Fact]
    public async Task Piege16_DeezerNeRepondPlus_LaRechercheEstArretee_EtActualiserLaRelanceSurLesTitresRestants()
    {
        _finder.Answer = Answer.Found;
        _finder.UnavailableFromCall = 3;
        _finder.Open();
        (await _create()).EnsureSuccessStatusCode();
        await WaitForAsync(async () => (await RowAsync()).Silent == 3);

        var row = await RowAsync();
        var stopped = (await FicheAsync(row.Id)).Search!;
        Assert.Equal((false, true), (row.Searching, row.Problem));
        Assert.Equal((2, 0, 3, "unavailable"), (stopped.Replaced, stopped.WithoutVersion, stopped.Left, stopped.State));
        Assert.NotNull(stopped.Since);

        // Pas cinq minutes à attendre, seulement de quoi ne pas marteler Deezer.
        _finder.UnavailableFromCall = 0;
        _game.Time.Advance(RefreshAdminPlaylistEndpoint.StoppedSearchInterval);
        var calls = _finder.Calls;
        Assert.Equal(HttpStatusCode.NoContent, (await RefreshAsync(row.Id)).StatusCode);

        await WaitForAsync(async () => (await FicheAsync(row.Id)).Search!.State == "done");
        Assert.Equal(calls + 3, _finder.Calls);
        await WaitForAsync(async () => (await RowAsync()).Silent == 0);
        Assert.False((await RowAsync()).Problem);
    }

    [Fact]
    public async Task ApresVingtQuatreHeures_LesTitresSansVersionSontAChercher_SansQuAucuneRechercheNeTourne()
    {
        _finder.Answer = Answer.None;
        _finder.Open();
        (await _create()).EnsureSuccessStatusCode();
        await WaitForAsync(async () => (await FicheAsync((await RowAsync()).Id)).Search!.State == "done");
        var id = (await RowAsync()).Id;
        Assert.Equal((0, 5, 0), await CountsAsync(id));
        Assert.True((await RowAsync()).Problem);

        _game.Time.Advance(SubstitutionAttempts.Retention);

        Assert.Equal((0, 0, 5), await CountsAsync(id));
        var search = (await FicheAsync(id)).Search!;
        Assert.Equal(("idle", null), (search.State, search.Since));
        Assert.Equal(5, _finder.Calls);
    }

    [Fact]
    public async Task SansMuet_PasDeCarte()
    {
        _lists.Set(playable: 12, silent: 0);
        (await _create()).EnsureSuccessStatusCode();

        Assert.Null((await FicheAsync((await RowAsync()).Id)).Search);
    }

    private async Task<(int Replaced, int WithoutVersion, int Left)> CountsAsync(int id)
    {
        var search = (await FicheAsync(id)).Search!;
        return (search.Replaced, search.WithoutVersion, search.Left);
    }

    private async Task<AdminPlaylistResponse> RowAsync() => (await _game.App.Admin().GetFromJsonAsync<AdminPlaylistsResponse>("/api/admin/playlists", Ct))!.Playlists.Single();

    private async Task<AdminPlaylistDetailResponse> FicheAsync(int id) => (await _game.App.Admin().GetFromJsonAsync<AdminPlaylistDetailResponse>($"/api/admin/playlists/{id}", Ct))!;

    private Task<HttpResponseMessage> RefreshAsync(int id) => _game.App.Admin().PostAsync($"/api/admin/playlists/{id}/refresh", null, Ct);

    /// <summary>Attend la file ; l'horloge avance un peu à chaque tour, la vérification d'une playlist fait une pause avant de rendre la main (et ses messages).</summary>
    private async Task WaitForAsync(Func<Task<bool>> condition)
    {
        for (var i = 0; i < 400 && !await condition(); i++)
        {
            _game.Time.Advance(TimeSpan.FromMilliseconds(100));
            await Task.Delay(25, Ct);
        }

        Assert.True(await condition(), "L'état attendu n'est pas arrivé à temps.");
    }

    private enum Answer { None, Found }

    private sealed class FakeLists : ITrackListSource
    {
        private IReadOnlyList<DeezerTrack> _tracks = [];
        private int _reads;

        public int Reads => Volatile.Read(ref _reads);

        public void Set(int playable, int silent) =>
            _tracks = [.. Enumerable.Range(1, playable + silent).Select(i => new DeezerTrack(i, $"Artiste {i}", $"Titre {i}", i <= playable ? $"https://p/{i}.mp3" : null, null, null, null, null))];

        public Task<PlaylistInfoLookup> GetPlaylistInfoAsync(long playlistId, CancellationToken ct = default) =>
            Task.FromResult<PlaylistInfoLookup>(new PlaylistInfoLookup.Found(new DeezerPlaylistInfo(playlistId, "Que faire", _tracks.Count)));

        public Task<TrackListLookup> GetPlaylistTracksAsync(long playlistId, int limit, CancellationToken ct = default)
        {
            Interlocked.Increment(ref _reads);
            return Task.FromResult<TrackListLookup>(new TrackListLookup.Found(_tracks));
        }

        public Task<TrackListLookup> GetChartTracksAsync(int limit, CancellationToken ct = default) => throw new NotSupportedException();
    }

    /// <summary>Un chercheur de version qui attend qu'on lui ouvre avant de répondre : la recherche reste « en cours » aussi longtemps que le test le veut.</summary>
    private sealed class GatedFinder : IPlayableVersionFinder
    {
        private readonly TaskCompletionSource _open = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private int _calls;

        public Answer Answer { get; set; }

        /// <summary>À partir de cet appel (1 pour le premier), Deezer ne répond plus ; 0 : il répond toujours.</summary>
        public int UnavailableFromCall { get; set; }

        public int Calls => Volatile.Read(ref _calls);

        public void Open() => _open.TrySetResult();

        public Task WaitForCallAsync(int calls) => Waiting.UntilAsync(() => Calls >= calls, $"Moins de {calls} recherches de version jouable.", Ct);

        public async Task<PlayableVersionLookup> FindAsync(PlayableVersionQuery original, CancellationToken ct = default)
        {
            var call = Interlocked.Increment(ref _calls);
            await _open.Task.WaitAsync(ct);
            if (UnavailableFromCall > 0 && call >= UnavailableFromCall)
                return new PlayableVersionLookup.Unavailable();
            return Answer == Answer.Found
                ? new PlayableVersionLookup.Found(
                    new DeezerTrack(original.OriginalDeezerTrackId!.Value + 1000, original.Artist, original.Title, "https://p/x.mp3", null, null, null, null), SubstitutionKind.CloseVersion)
                : new PlayableVersionLookup.NoneFound();
        }
    }
}
