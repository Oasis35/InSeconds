using System.Collections.Concurrent;
using System.Net;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Players.Application;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.IntegrationTests.Daily;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Wolverine;

namespace InSeconds.IntegrationTests.Playlists;

/// <summary>
/// La préparation d'une playlist à convertir : la requête ne fait que la mettre en file, le défi se crée en arrière-plan, et « Tes playlists » dit où elle en est.
/// Deezer et Spotify sont des faux.
/// </summary>
public class PlaylistImportTests(PostgresFixture postgres) : IAsyncLifetime
{
    private const string Link = "https://open.spotify.com/playlist/37i9dQZF1DX8a1tdzq5tbM";

    private readonly ScriptedPlaylistSource _deezer = new();
    private readonly ScriptedConversions _spotify = new();
    private GameApi _game = null!;

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    public async ValueTask InitializeAsync()
    {
        _deezer.BeforeRead = _spotify.WaitAsync;
        _game = await GameApi.CreateAsync(
            await postgres.CreateDatabaseAsync(), tracks: 0, settings: null,
            services =>
            {
                services.RemoveAll<IPlaylistSource>();
                services.AddSingleton<IPlaylistSource>(_deezer);
                services.RemoveAll<IPlaylistConversions>();
                services.AddSingleton<IPlaylistConversions>(_spotify);
            });
    }

    public ValueTask DisposeAsync() => _game.DisposeAsync();

    private async Task<Gamer> NewTesterAsync(string pseudo)
    {
        var gamer = await _game.NewPlayerAsync(pseudo);
        await _game.Api.ExecuteAsync($"INSERT INTO players.account_permissions (player_id, key, granted_at) VALUES ('{gamer.Id}', 'players.tester', now())");
        return gamer;
    }

    private static Task<HttpResponseMessage> StartAsync(Gamer gamer, string playlist = Link) =>
        gamer.Client.PostAsJsonAsync("/api/playlists/imports", new StartPlaylistImport(playlist), Ct);

    private static async Task<MyPlaylistsResponse> MineAsync(Gamer gamer) =>
        (await gamer.Client.GetFromJsonAsync<MyPlaylistsResponse>("/api/playlists/mine", Ct))!;

    private static async Task<MyPlaylistsResponse> MineUntilAsync(Gamer gamer, Func<MyPlaylistsResponse, bool> done)
    {
        for (var attempt = 0; ; attempt++)
        {
            var mine = await MineAsync(gamer);
            if (done(mine))
                return mine;
            Assert.True(attempt < 200, "La préparation n'a pas abouti.");
            await Task.Delay(100, Ct);
        }
    }

    private Task<long> CountAsync(string table) => _game.Api.ScalarAsync<long>($"SELECT count(*) FROM playlists.{table}");

    [Fact]
    public async Task UnePlaylist_PasseEnPreparation_PuisDevientUnDefi()
    {
        _deezer.Reading = ScriptedPlaylistSource.FoundFromSpotify("Ma playlist verte", 20, 25);
        _spotify.Hold();
        var alice = await NewTesterAsync("Alice");

        var response = await StartAsync(alice);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var started = (await response.Content.ReadFromJsonAsync<PlaylistImportResponse>(Ct))!;
        Assert.Equal(("Ma playlist verte", 25, PlaylistImportResponse.Preparing), (started.Title, started.Total, started.Status));
        _spotify.Progress = new ConversionProgress(10, 25);
        var running = Assert.Single((await MineAsync(alice)).Imports!);
        Assert.Equal((PlaylistImportResponse.Preparing, 10, 25), (running.Status, running.Done, running.Total));

        _spotify.Release();

        var ready = await MineUntilAsync(alice, m => m.Imports!.Count == 0 && m.Playlists.Count == 1);
        Assert.Equal("Ma playlist verte", ready.Playlists[0].Title);
        Assert.Equal(0, await CountAsync("playlist_imports"));
        // La conversion patiente en file, hors transaction ; la création, dans la sienne, lit sans patienter.
        Assert.Equal((1, 2), (_deezer.QueuedReads, _deezer.Reads));
    }

    [Fact]
    public async Task UneConversionPartielle_EstRetentee_PuisDonneQuandMemeLeDefi()
    {
        var full = ((PlaylistReading.Found)ScriptedPlaylistSource.FoundFromSpotify("Ma playlist verte", 20, 25)).Playlist;
        _deezer.Reading = new PlaylistReading.Found(full with { Partial = true });
        var alice = await NewTesterAsync("Alice");

        await StartAsync(alice);

        await MineUntilAsync(alice, m => m.Imports!.Count == 0 && m.Playlists.Count == 1);
        Assert.Equal((ConversionInQueue.Attempts, ConversionInQueue.Attempts + 1), (_deezer.QueuedReads, _deezer.Reads));
    }

    [Fact]
    public async Task LaMemePlaylist_RendSaPreparation_EtUneSeuleEstFaite()
    {
        _deezer.Reading = ScriptedPlaylistSource.FoundFromSpotify("Ma playlist verte", 20, 25);
        _spotify.Hold();
        var alice = await NewTesterAsync("Alice");

        var first = (await (await StartAsync(alice)).Content.ReadFromJsonAsync<PlaylistImportResponse>(Ct))!;
        var second = (await (await StartAsync(alice)).Content.ReadFromJsonAsync<PlaylistImportResponse>(Ct))!;
        _spotify.Release();

        Assert.Equal(first.Id, second.Id);
        await MineUntilAsync(alice, m => m.Imports!.Count == 0 && m.Playlists.Count == 1);
        Assert.Equal(1, await CountAsync("playlist_challenges"));
    }

    [Fact]
    public async Task UneAutreAttend_EtDitCombienPassentAvant()
    {
        _deezer.Reading = ScriptedPlaylistSource.FoundFromSpotify("Ma playlist verte", 20, 25);
        _spotify.Hold();
        var alice = await NewTesterAsync("Alice");
        var bob = await NewTesterAsync("Bob");
        await StartAsync(alice);
        _game.Time.Advance(TimeSpan.FromSeconds(1));

        await StartAsync(bob, Link + "b");
        var listed = Assert.Single((await MineAsync(bob)).Imports!);

        Assert.Equal(PlaylistImportResponse.Waiting, listed.Status);
        Assert.Equal(1, listed.Ahead);
        _spotify.Release();
    }

    [Fact]
    public async Task UnRefus_ResteAffiche_AvecSonCode_EtSeRelance()
    {
        _deezer.Reading = ScriptedPlaylistSource.FoundFromSpotify("Trop courte", 2, 25);
        var alice = await NewTesterAsync("Alice");

        await StartAsync(alice);

        var failed = Assert.Single((await MineUntilAsync(alice, m => m.Imports!.Any(i => i.Status == PlaylistImportResponse.Failed))).Imports!);
        Assert.Equal(PlaylistsErrorCodes.NotEnoughTracks, failed.ErrorCode);

        _deezer.Reading = ScriptedPlaylistSource.FoundFromSpotify("Complétée", 20, 25);
        await StartAsync(alice);
        await MineUntilAsync(alice, m => m.Imports!.Count == 0 && m.Playlists.Count == 1);
    }

    [Fact]
    public async Task RetireePendantLaPreparation_AucunDefiNEstCree()
    {
        _deezer.Reading = ScriptedPlaylistSource.FoundFromSpotify("Ma playlist verte", 20, 25);
        _spotify.Hold();
        var alice = await NewTesterAsync("Alice");
        var started = (await (await StartAsync(alice)).Content.ReadFromJsonAsync<PlaylistImportResponse>(Ct))!;
        var bob = await NewTesterAsync("Bob");

        var foreign = await bob.Client.DeleteAsync($"/api/playlists/imports/{started.Id}", Ct);
        var own = await alice.Client.DeleteAsync($"/api/playlists/imports/{started.Id}", Ct);
        _spotify.Release();

        Assert.Equal(HttpStatusCode.NotFound, foreign.StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, own.StatusCode);
        // La file est séquentielle : une préparation suivante finie dit que la première l'est aussi.
        await StartAsync(bob, Link + "b");
        await MineUntilAsync(bob, m => m.Imports!.Count == 0 && m.Playlists.Count == 1);
        Assert.Equal(1, await CountAsync("playlist_challenges"));
    }

    [Theory]
    [InlineData("notConvertible", HttpStatusCode.BadRequest, PlaylistsErrorCodes.InvalidPlaylist)]
    [InlineData("notFound", HttpStatusCode.NotFound, PlaylistsErrorCodes.PlaylistNotFound)]
    [InlineData("unavailable", HttpStatusCode.ServiceUnavailable, PlaylistsErrorCodes.SpotifyUnavailable)]
    public async Task UnLienIllisible_EstRefuseToutDeSuite(string preview, HttpStatusCode status, string code)
    {
        _spotify.Refusal = preview switch
        {
            "notConvertible" => new ConversionPreview.NotConvertible(),
            "notFound" => new ConversionPreview.NotFound(),
            _ => new ConversionPreview.Unavailable(PlaylistService.Spotify),
        };
        var alice = await NewTesterAsync("Alice");

        var response = await StartAsync(alice);

        Assert.Equal(status, response.StatusCode);
        var problem = (await response.Content.ReadFromJsonAsync<ProblemDetails>(Ct))!;
        Assert.Equal(code, problem.Extensions["code"]!.ToString());
        Assert.Equal(0, await CountAsync("playlist_imports"));
    }

    [Fact]
    public async Task UnCompteSansLeDroit_EstRefuse()
    {
        var gamer = await _game.NewPlayerAsync("Alice");

        Assert.Equal(HttpStatusCode.Forbidden, (await StartAsync(gamer)).StatusCode);
    }

    [Fact]
    public async Task PasPlusDeTroisEnPreparation()
    {
        _deezer.Reading = ScriptedPlaylistSource.FoundFromSpotify("Ma playlist verte", 20, 25);
        _spotify.Hold();
        var alice = await NewTesterAsync("Alice");
        foreach (var suffix in new[] { "a", "b", "c" })
            Assert.Equal(HttpStatusCode.OK, (await StartAsync(alice, Link + suffix)).StatusCode);

        var fourth = await StartAsync(alice, Link + "d");

        Assert.Equal(HttpStatusCode.Conflict, fourth.StatusCode);
        _spotify.Release();
    }

    [Fact]
    public async Task Piege48_LaPreparationEstDansLaCopieDesDonnees_EtPartAvecLeCompte()
    {
        _deezer.Reading = ScriptedPlaylistSource.FoundFromSpotify("Ma playlist verte", 20, 25);
        _spotify.Hold();
        var alice = await NewTesterAsync("Alice");
        await StartAsync(alice);

        var export = await alice.Client.GetStringAsync("/api/players/me/export", Ct);
        (await alice.Client.PostAsJsonAsync("/api/players/me/delete", new DeleteMyAccount("Alice"), Ct)).EnsureSuccessStatusCode();
        _spotify.Release();

        Assert.Contains(Link, export, StringComparison.Ordinal);
        Assert.Equal(0, await CountAsync("playlist_imports"));
        await Waiting.MessagesHandledAsync(_game.Api, Ct);
        Assert.Equal(0, await CountAsync("playlist_challenges"));
    }

    [Fact]
    public async Task UnePreparationPerdue_SeDitEnEchec_PuisSeRelance_EtLaPurgeLaRetire()
    {
        _deezer.Reading = ScriptedPlaylistSource.FoundFromSpotify("Ma playlist verte", 20, 25);
        _spotify.Hold();
        var alice = await NewTesterAsync("Alice");
        await StartAsync(alice);
        await _spotify.Entered.WaitAsync(TimeSpan.FromSeconds(30), Ct);

        _game.Time.Advance(PlaylistImport.StaleWaitingAfter + TimeSpan.FromMinutes(1));
        var stale = Assert.Single((await MineAsync(alice)).Imports!);
        Assert.Equal(PlaylistImportResponse.Failed, stale.Status);

        _spotify.Release();
        await MineUntilAsync(alice, m => m.Imports!.Count == 0);
        await _game.Api.ExecuteAsync(
            $"INSERT INTO playlists.playlist_imports (id, creator_id, link, title, track_count, created_at) VALUES (gen_random_uuid(), '{alice.Id}', 'l', 'Vieille', 1, '2000-01-01'), (gen_random_uuid(), '{alice.Id}', 'l', 'Récente', 1, '{_game.Time.GetUtcNow():O}')");
        using var scope = _game.Api.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<IMessageBus>().InvokeAsync<int>(new PurgeUnplayedChallenges(), Ct);

        Assert.Equal(["Récente"], (await MineAsync(alice)).Imports!.Select(i => i.Title));
    }

    [Fact]
    public async Task LAvancement_SeLit_SansRelireToutesLesPlaylists()
    {
        _deezer.Reading = ScriptedPlaylistSource.FoundFromSpotify("Ma playlist verte", 20, 25);
        _spotify.Hold();
        var alice = await NewTesterAsync("Alice");
        await StartAsync(alice);
        _spotify.Progress = new ConversionProgress(10, 25);

        var read = (await alice.Client.GetFromJsonAsync<PlaylistImportsResponse>("/api/playlists/imports", Ct))!;
        _spotify.Release();

        Assert.Equal(10, Assert.Single(read.Imports).Done);
    }

    /// <summary>Faux <see cref="IPlaylistConversions"/> : un aperçu tiré du lien, une conversion retenue tant qu'on le demande.</summary>
    private sealed class ScriptedConversions : IPlaylistConversions
    {
        private TaskCompletionSource? _held;

        public ConversionPreview? Refusal { get; set; }
        public ConversionProgress? Progress { get; set; }

        public void Hold() => _held = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);

        public void Release() => _held?.TrySetResult();

        private readonly TaskCompletionSource _entered = new(TaskCreationOptions.RunContinuationsAsynchronously);

        /// <summary>Une conversion est arrivée à la lecture : son début est noté.</summary>
        public Task Entered => _entered.Task;

        public Task WaitAsync(CancellationToken ct)
        {
            _entered.TrySetResult();
            return _held?.Task.WaitAsync(ct) ?? Task.CompletedTask;
        }

        public string Title { get; set; } = "Ma playlist verte";

        public bool IsConvertible(string input) => true;

        public bool IsOpen(PlaylistService service) => true;

        public Task<ConversionPreview> PreviewAsync(string input, CancellationToken ct) =>
            Task.FromResult(Refusal ?? new ConversionPreview.Found(input, Title, null, 25));

        public ConversionProgress? ProgressOf(string reference) => Progress;
    }
}
