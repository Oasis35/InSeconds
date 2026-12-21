using System.Net;
using System.Net.Http.Json;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.IntegrationTests.Daily;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace InSeconds.IntegrationTests.Playlists;

/// <summary>Prévenir le créateur d'un titre sans extrait dans son défi envoyé : le défi garde la date où Deezer l'a dit, quelle que soit la source, et « Tes playlists » en rend le nombre.</summary>
public class SentSilentTests(PostgresFixture postgres) : IAsyncLifetime
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private readonly ScriptedPlaylistSource _source = new();
    private GameApi _game = null!;

    public async ValueTask InitializeAsync()
    {
        _game = await GameApi.CreateAsync(
            await postgres.CreateDatabaseAsync(), tracks: 0, settings: null,
            services =>
            {
                services.RemoveAll<IPlaylistSource>();
                services.AddSingleton<IPlaylistSource>(_source);
            });
        _game.Time.SetUtcNow(DateTimeOffset.UtcNow);
    }

    public ValueTask DisposeAsync() => _game.DisposeAsync();

    private async Task<Gamer> NewTesterAsync(string pseudo)
    {
        var gamer = await _game.NewPlayerAsync(pseudo);
        await _game.Api.ExecuteAsync($"INSERT INTO players.account_permissions (player_id, key, granted_at) VALUES ('{gamer.Id}', 'players.tester', now())");
        return gamer;
    }

    private async Task<(string Code, List<long> Ids)> CreateDeezerAsync(Gamer gamer)
    {
        _source.Reading = ScriptedPlaylistSource.Found("Deezer", 20);
        var created = (await (await gamer.Client.PostAsJsonAsync("/api/playlists", new CreatePlaylistChallenge("123"), Ct)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;
        return (created.Code, await TracksOfLatestAsync());
    }

    private async Task<List<long>> TracksOfLatestAsync() =>
        [.. (await _game.Api.ScalarAsync<string>(
            "SELECT string_agg(deezer_track_id::text, ',' ORDER BY position) FROM playlists.playlist_challenge_tracks WHERE challenge_id = (SELECT max(id) FROM playlists.playlist_challenges)"))!
            .Split(',').Select(long.Parse)];

    private static async Task<MyPlaylistResponse> RowAsync(Gamer gamer) =>
        (await (await gamer.Client.GetAsync("/api/playlists/mine", Ct)).Content.ReadFromJsonAsync<MyPlaylistsResponse>(Ct))!.Playlists.Single();

    [Fact]
    public async Task UnMuetVuAuJeu_DansUnePlaylistDeezer_EstNoteSurLeDefi_EtRenduParTesPlaylists()
    {
        var alice = await NewTesterAsync("Alice");
        var (code, ids) = await CreateDeezerAsync(alice);
        Assert.Equal(0, (await RowAsync(alice)).SentSilentTracks);
        _source.WithoutPreview.Add(ids[0]);

        Assert.Equal(HttpStatusCode.OK, (await alice.Client.GetAsync($"/api/playlists/{code}/previews", Ct)).StatusCode);

        Assert.Equal(1, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_challenge_tracks WHERE silent_noted_at IS NOT NULL"));
        Assert.Equal(1, (await RowAsync(alice)).SentSilentTracks);
    }

    [Fact]
    public async Task UnMuetRedevenuJouable_PerdLaDate_EtUnMorceauSansReponseNeLaPoseJamais_Piege16()
    {
        var alice = await NewTesterAsync("Alice");
        var (code, ids) = await CreateDeezerAsync(alice);
        _source.WithoutPreview.Add(ids[0]);
        await alice.Client.GetAsync($"/api/playlists/{code}/previews", Ct);

        // Deezer ne répond pas pour un autre : rien n'est conclu, aucune date de plus.
        _source.UnavailablePreview.Add(ids[1]);
        Assert.Equal(HttpStatusCode.ServiceUnavailable, (await alice.Client.GetAsync($"/api/playlists/{code}/previews", Ct)).StatusCode);
        Assert.Equal(1, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_challenge_tracks WHERE silent_noted_at IS NOT NULL"));

        _source.UnavailablePreview.Clear();
        _source.WithoutPreview.Clear();
        await alice.Client.GetAsync($"/api/playlists/{code}/previews", Ct);

        Assert.Equal(0, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_challenge_tracks WHERE silent_noted_at IS NOT NULL"));
        Assert.Equal(0, (await RowAsync(alice)).SentSilentTracks);
    }

    [Fact]
    public async Task NouveauTirage_FaitTomberLAlerte_CarLeDefiLePlusRecentNeLePorteJamais()
    {
        var alice = await NewTesterAsync("Alice");
        var (code, ids) = await CreateDeezerAsync(alice);
        _source.WithoutPreview.Add(ids[0]);
        await alice.Client.GetAsync($"/api/playlists/{code}/previews", Ct);
        Assert.Equal(1, (await RowAsync(alice)).SentSilentTracks);
        _game.Time.Advance(TimeSpan.FromMinutes(1));

        Assert.Equal(HttpStatusCode.OK, (await alice.Client.PostAsync($"/api/playlists/{code}/redraw", null, Ct)).StatusCode);

        // Le nouveau défi n'a rien de noté : Deezer n'a pas encore été interrogé pour lui.
        Assert.Equal(0, (await RowAsync(alice)).SentSilentTracks);
    }

    [Fact]
    public async Task UnMuetDeLaVerificationDuPool_EstNoteSurLeDefiDUnePlaylistAlaMain_SansQuePersonneJoue()
    {
        var alice = await NewTesterAsync("Alice");
        var created = (await (await alice.Client.PostAsJsonAsync("/api/playlists/custom", new CreateHandMadePlaylist("Mes tubes", [.. Enumerable.Range(1, 8).Select(i => (long)i)]), Ct))
            .Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;
        var sent = await TracksOfLatestAsync();
        _source.WithoutPreview.Add(sent[0]);
        _game.Time.Advance(PoolPreviewChecks.RecheckAfter + TimeSpan.FromMinutes(1));

        await alice.Client.GetAsync("/api/playlists/mine", Ct);
        for (var i = 0; i < 200 && (await RowAsync(alice)).SentSilentTracks == 0; i++)
        {
            _game.Time.Advance(TimeSpan.FromMilliseconds(300));
            await Task.Delay(25, Ct);
        }

        Assert.Equal(1, (await RowAsync(alice)).SentSilentTracks);
        Assert.NotNull(created.Code);
    }
}
