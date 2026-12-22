using System.Net;
using System.Net.Http.Json;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.Deezer;
using InSeconds.IntegrationTests.Daily;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Options;

namespace InSeconds.IntegrationTests.Playlists;

/// <summary>
/// Déposer une playlist Deezer dont des titres n'ont pas d'extrait : on joue tout de suite sur les autres, la recherche de leurs versions jouables part en arrière-plan. La
/// vraie source de playlist (<c>DeezerPlaylistSource</c>) lit un faux Deezer : ce que la file reçoit est donc ce que la prod y met.
/// </summary>
public class CreateWithSilentTracksTests(PostgresFixture postgres) : IAsyncLifetime
{
    private const string Pasted = "https://www.deezer.com/fr/playlist/9876543210";

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private readonly FakeLists _lists = new();
    private readonly CountingFinder _finder = new();
    private GameApi _game = null!;

    public async ValueTask InitializeAsync() =>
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

    public ValueTask DisposeAsync() => _game.DisposeAsync();

    [Fact]
    public async Task Creation_JoueToutDeSuite_EtLaRechercheDesMuetsPartEnArrierePlan()
    {
        var alice = await NewTesterAsync("Alice");
        _lists.Set(playable: 12, silent: 20);

        var created = await CreatedAsync(alice);

        Assert.Equal((12, false), (created.PlayableTracks, created.SmallPlaylist));
        await WaitForCallsAsync(20);
        Assert.Equal(20, _finder.Calls);
        Assert.Equal(1, await QueuedAsync());
    }

    [Fact]
    public async Task Creation_LesTitresCherchesSansSucces_NeComptentPlusPourDirePetite()
    {
        var alice = await NewTesterAsync("Alice");
        _lists.Set(playable: 6, silent: 20);
        Assert.False((await CreatedAsync(alice)).SmallPlaylist);
        await WaitForCallsAsync(20);

        var again = await CreatedAsync(alice);

        // Vingt recherches sans version jouable : la playlist n'a vraiment que six titres, et rien n'est cherché de nouveau.
        Assert.Equal((6, true), (again.PlayableTracks, again.SmallPlaylist));
        Assert.Equal(20, _finder.Calls);
    }

    [Fact]
    public async Task Creation_SansAssezDeTitresJouables_NeMetRienEnFile_LaPreparationChercheElleMeme()
    {
        var alice = await NewTesterAsync("Alice");
        _lists.Set(playable: 3, silent: 4);

        Assert.Equal(HttpStatusCode.Conflict, (await CreateAsync(alice)).StatusCode);
        Assert.Equal(0, await QueuedAsync());
        Assert.Equal(0, _finder.Calls);

        _finder.Found = true;
        var prepared = (await (await alice.Client.PostAsJsonAsync("/api/playlists/prepare", new PreparePlaylist(Pasted), Ct)).Content.ReadFromJsonAsync<PreparePlaylistResponse>(Ct))!;

        Assert.Equal(0, prepared.Left);
        Assert.Equal(7, (await CreatedAsync(alice)).PlayableTracks);
    }

    private async Task<Gamer> NewTesterAsync(string pseudo)
    {
        var gamer = await _game.NewPlayerAsync(pseudo);
        await _game.Api.ExecuteAsync($"INSERT INTO players.account_permissions (player_id, key, granted_at) VALUES ('{gamer.Id}', 'players.tester', now())");
        return gamer;
    }

    private static Task<HttpResponseMessage> CreateAsync(Gamer gamer) => gamer.Client.PostAsJsonAsync("/api/playlists", new CreatePlaylistChallenge(Pasted), Ct);

    private static async Task<PlaylistChallengeResponse> CreatedAsync(Gamer gamer)
    {
        var response = await CreateAsync(gamer);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;
    }

    /// <summary>Les messages de recherche écrits en base (un message traité y reste cinq minutes).</summary>
    private Task<long> QueuedAsync() =>
        _game.Api.ScalarAsync<long>("SELECT count(*) FROM messaging.wolverine_incoming_envelopes WHERE message_type LIKE '%ResolveSubstitutions%'");

    private Task WaitForCallsAsync(int calls) => Waiting.UntilAsync(() => _finder.Calls >= calls, $"Moins de {calls} recherches de version jouable.", Ct);

    private sealed class FakeLists : ITrackListSource
    {
        private IReadOnlyList<DeezerTrack> _tracks = [];

        public void Set(int playable, int silent) =>
            _tracks = [.. Enumerable.Range(1, playable + silent).Select(i => new DeezerTrack(i, $"Artiste {i}", $"Titre {i}", i <= playable ? $"https://p/{i}.mp3" : null, null, null, null, null))];

        public Task<PlaylistInfoLookup> GetPlaylistInfoAsync(long playlistId, CancellationToken ct = default) =>
            Task.FromResult<PlaylistInfoLookup>(new PlaylistInfoLookup.Found(new DeezerPlaylistInfo(playlistId, "Que faire", _tracks.Count)));

        public Task<TrackListLookup> GetPlaylistTracksAsync(long playlistId, int limit, CancellationToken ct = default) =>
            Task.FromResult<TrackListLookup>(new TrackListLookup.Found(_tracks));

        public Task<TrackListLookup> GetChartTracksAsync(int limit, CancellationToken ct = default) => throw new NotSupportedException();
    }

    private sealed class CountingFinder : IPlayableVersionFinder
    {
        private int _calls;

        /// <summary>Vrai : chaque titre a une version jouable (son identifiant plus mille).</summary>
        public bool Found { get; set; }

        public int Calls => Volatile.Read(ref _calls);

        public Task<PlayableVersionLookup> FindAsync(PlayableVersionQuery original, CancellationToken ct = default)
        {
            Interlocked.Increment(ref _calls);
            return Task.FromResult<PlayableVersionLookup>(Found
                ? new PlayableVersionLookup.Found(
                    new DeezerTrack(original.OriginalDeezerTrackId!.Value + 1000, original.Artist, original.Title, "https://p/x.mp3", null, null, null, null), SubstitutionKind.CloseVersion)
                : new PlayableVersionLookup.NoneFound());
        }
    }
}
