using System.Net;
using System.Net.Http.Json;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.Deezer;
using InSeconds.IntegrationTests.Daily;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace InSeconds.IntegrationTests.Playlists;

/// <summary>Une playlist qui n'a pas assez de titres jouables : <c>POST /api/playlists/prepare</c> cherche tout de suite, par lots, la version jouable de ses titres muets.</summary>
public class PreparePlaylistTests(PostgresFixture postgres) : IAsyncLifetime
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private readonly ScriptedPlaylistSource _source = new();
    private readonly CountingFinder _finder = new();
    private GameApi _game = null!;

    public async ValueTask InitializeAsync() =>
        _game = await GameApi.CreateAsync(
            await postgres.CreateDatabaseAsync(), tracks: 0, settings: new Dictionary<string, string> { ["Catalogue:Substitution:MaxInlinePerRead"] = "2" },
            services =>
            {
                services.RemoveAll<IPlaylistSource>();
                services.AddSingleton<IPlaylistSource>(_source);
                services.RemoveAll<IPlayableVersionFinder>();
                services.AddSingleton<IPlayableVersionFinder>(_finder);
            });

    public ValueTask DisposeAsync() => _game.DisposeAsync();

    private async Task<Gamer> NewTesterAsync(string pseudo)
    {
        var gamer = await _game.NewPlayerAsync(pseudo);
        await _game.Api.ExecuteAsync($"INSERT INTO players.account_permissions (player_id, key, granted_at) VALUES ('{gamer.Id}', 'players.tester', now())");
        return gamer;
    }

    private static PlaylistReading WithSilent(int silent) =>
        new PlaylistReading.Found(new PlaylistContent(
            9876543210, "Que faire", 20, [.. Enumerable.Range(1, 12).Select(i => new PlaylistTrack(i, $"A{i}", $"T{i}", $"T{i}", null))],
            Pending: [.. Enumerable.Range(100, silent).Select(i => new SubstitutionRequest(i, $"A{i}", $"T{i}"))]));

    [Fact]
    public async Task Prepare_CherchePar_Lots_EtDitCombienDeTitresRestent()
    {
        var alice = await NewTesterAsync("Alice");
        _source.Reading = WithSilent(5);

        var first = await PrepareAsync(alice);
        var second = await PrepareAsync(alice);

        Assert.Equal(3, first.Left);
        Assert.False(first.Unavailable);
        Assert.Equal(1, second.Left);
        Assert.Equal(4, _finder.Calls);
    }

    [Fact]
    public async Task Prepare_SansTitreMuet_RendZero_SansAppelerDeezer()
    {
        var alice = await NewTesterAsync("Alice");
        _source.Reading = ScriptedPlaylistSource.Found("Road trip", 12);

        var result = await PrepareAsync(alice);

        Assert.Equal(0, result.Left);
        Assert.Equal(0, _finder.Calls);
    }

    [Fact]
    public async Task Prepare_UnDeezerQuiNeRepondPas_DitUnavailable_SansErreur_Piege16()
    {
        var alice = await NewTesterAsync("Alice");
        _source.Reading = WithSilent(4);
        _finder.Answer = new PlayableVersionLookup.Unavailable();

        var result = await PrepareAsync(alice);

        Assert.True(result.Unavailable);
        Assert.Equal(4, result.Left);
        Assert.Equal(0, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.deezer_substitutions"));
    }

    [Fact]
    public async Task Prepare_SansLeDroitTesteur_Refuse403()
    {
        var bob = await _game.NewPlayerAsync("Bob");
        _source.Reading = WithSilent(2);

        var response = await bob.Client.PostAsJsonAsync("/api/playlists/prepare", new PreparePlaylist("123"), Ct);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Equal(0, _finder.Calls);
    }

    [Fact]
    public async Task Prepare_UnePlaylistIntrouvable_Repond404()
    {
        var alice = await NewTesterAsync("Alice");
        _source.Reading = new PlaylistReading.NotFound();

        var response = await alice.Client.PostAsJsonAsync("/api/playlists/prepare", new PreparePlaylist("123"), Ct);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    private static async Task<PreparePlaylistResponse> PrepareAsync(Gamer gamer) =>
        (await (await gamer.Client.PostAsJsonAsync("/api/playlists/prepare", new PreparePlaylist("123"), Ct)).Content.ReadFromJsonAsync<PreparePlaylistResponse>(Ct))!;

    private sealed class CountingFinder : IPlayableVersionFinder
    {
        private int _calls;

        public PlayableVersionLookup Answer { get; set; } = new PlayableVersionLookup.NoneFound();

        public int Calls => Volatile.Read(ref _calls);

        public Task<PlayableVersionLookup> FindAsync(PlayableVersionQuery original, CancellationToken ct = default)
        {
            Interlocked.Increment(ref _calls);
            return Task.FromResult(Answer);
        }
    }
}
