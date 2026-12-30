using System.Net;
using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.IntegrationTests.Daily;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace InSeconds.IntegrationTests.Playlists;

/// <summary>
/// Supprimer une playlist de « Tes playlists » : les défis du créateur sur elle partent avec les parties des amis, la part sans joueur d'une playlist lue chez un service reste pour l'admin (qui peut
/// l'effacer, la purge de nuit aussi), et rien ne bouge tant qu'un autre créateur s'en sert.
/// </summary>
public class PlaylistDeletionTests(PostgresFixture postgres) : IAsyncLifetime
{
    private const long DeezerPlaylistId = 9876543210;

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

    private async Task<PlaylistChallengeResponse> CreateDeezerAsync(Gamer gamer)
    {
        _source.Reading = ScriptedPlaylistSource.Found("Road trip", 12);
        var response = await gamer.Client.PostAsJsonAsync("/api/playlists", new CreatePlaylistChallenge("123"), Ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;
    }

    private async Task PlayAsync(Guid playerId, string code)
    {
        using var scope = _game.Api.Services.CreateScope();
        var challenge = (await scope.ServiceProvider.GetRequiredService<IChallengeStore>().FindByCodeAsync(code, Ct))!;
        await scope.ServiceProvider.GetRequiredService<IPlaySessionStore>().AddAsync(PlaySession.Start(playerId, challenge.Id, DateTimeOffset.UtcNow), Ct);
        await scope.ServiceProvider.GetRequiredService<InSecondsDbContext>().SaveChangesAsync(Ct);
    }

    private static async Task<string> CodeOfProblemAsync(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<ProblemDetails>(Ct))!.Extensions["code"]!.ToString()!;

    private Task<long> CountAsync(string table, string where = "TRUE") => _game.Api.ScalarAsync<long>($"SELECT count(*) FROM playlists.{table} WHERE {where}");

    [Fact]
    public async Task Impact_CompteLesLiensJouesParDesAmisEtLeursParties()
    {
        var alice = await NewTesterAsync("Alice");
        var bob = await _game.NewPlayerAsync("Bob");
        var created = await CreateDeezerAsync(alice);
        await PlayAsync(alice.Id, created.Code);
        await PlayAsync(bob.Id, created.Code);

        var impact = (await (await alice.Client.GetAsync($"/api/playlists/{created.Code}/deletion", Ct)).Content.ReadFromJsonAsync<PlaylistDeletionImpactResponse>(Ct))!;

        // Seule la partie de Bob compte : celle du créateur part avec lui sans déranger personne.
        Assert.Equal(new PlaylistDeletionImpactResponse(LinksPlayed: 1, GroupChallenges: 0, FriendSessions: 1), impact);
    }

    [Fact]
    public async Task Impact_RienChezLesAutres_ToutAZero()
    {
        var alice = await NewTesterAsync("Alice");
        var created = await CreateDeezerAsync(alice);
        await PlayAsync(alice.Id, created.Code);

        var impact = (await (await alice.Client.GetAsync($"/api/playlists/{created.Code}/deletion", Ct)).Content.ReadFromJsonAsync<PlaylistDeletionImpactResponse>(Ct))!;

        Assert.Equal(new PlaylistDeletionImpactResponse(0, 0, 0), impact);
    }

    [Fact]
    public async Task Suppression_EffaceLesDefisEtLesPartiesDesAmis_GardeLaPartieSansJoueur()
    {
        var alice = await NewTesterAsync("Alice");
        var bob = await _game.NewPlayerAsync("Bob");
        var created = await CreateDeezerAsync(alice);
        await PlayAsync(bob.Id, created.Code);
        Assert.Equal(1L, await CountAsync("playlist_sources", $"playlist_id = {DeezerPlaylistId}"));

        var response = await alice.Client.DeleteAsync($"/api/playlists/{created.Code}", Ct);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal(0L, await CountAsync("playlist_challenges"));
        Assert.Equal(0L, await CountAsync("playlist_challenge_tracks"));
        Assert.Equal(0L, await CountAsync("play_sessions"));
        // La part sans joueur reste, marquée supprimée et nommée pour l'admin.
        Assert.Equal(1L, await CountAsync("playlist_sources", $"playlist_id = {DeezerPlaylistId} AND deleted_at IS NOT NULL AND title = 'Road trip'"));
        var mine = (await alice.Client.GetFromJsonAsync<MyPlaylistsResponse>("/api/playlists/mine", Ct))!;
        Assert.Empty(mine.Playlists);
    }

    [Fact]
    public async Task Suppression_UnAutreCreateurSeSertDeLaPlaylist_RienNeBougeChezLui()
    {
        var alice = await NewTesterAsync("Alice");
        var carol = await NewTesterAsync("Carol");
        var forAlice = await CreateDeezerAsync(alice);
        var forCarol = await CreateDeezerAsync(carol);

        Assert.Equal(HttpStatusCode.NoContent, (await alice.Client.DeleteAsync($"/api/playlists/{forAlice.Code}", Ct)).StatusCode);

        Assert.Equal(1L, await CountAsync("playlist_challenges", $"code = '{forCarol.Code}'"));
        Assert.Equal(0L, await CountAsync("playlist_challenges", $"code = '{forAlice.Code}'"));
        // Quelqu'un s'en sert encore : la playlist n'est pas marquée supprimée.
        Assert.Equal(1L, await CountAsync("playlist_sources", $"playlist_id = {DeezerPlaylistId} AND deleted_at IS NULL"));
    }

    [Fact]
    public async Task Suppression_DuDernierCreateur_PuisReDepot_EffaceLaMarque()
    {
        var alice = await NewTesterAsync("Alice");
        var first = await CreateDeezerAsync(alice);
        await alice.Client.DeleteAsync($"/api/playlists/{first.Code}", Ct);
        Assert.Equal(1L, await CountAsync("playlist_sources", "deleted_at IS NOT NULL"));

        await CreateDeezerAsync(alice);

        Assert.Equal(0L, await CountAsync("playlist_sources", "deleted_at IS NOT NULL"));
        Assert.Equal(1L, await CountAsync("playlist_challenges"));
    }

    [Fact]
    public async Task Suppression_D_UnAutreJoueur_EstUn404_SansDroitTesteurUn403()
    {
        var alice = await NewTesterAsync("Alice");
        var mallory = await NewTesterAsync("Mallory");
        var noPower = await _game.NewPlayerAsync("Sans");
        var created = await CreateDeezerAsync(alice);

        var other = await mallory.Client.DeleteAsync($"/api/playlists/{created.Code}", Ct);
        var forbidden = await noPower.Client.DeleteAsync($"/api/playlists/{created.Code}", Ct);

        Assert.Equal(HttpStatusCode.NotFound, other.StatusCode);
        Assert.Equal("playlists.challenge_not_found", await CodeOfProblemAsync(other));
        Assert.Equal(HttpStatusCode.Forbidden, forbidden.StatusCode);
        Assert.Equal("playlists.not_allowed", await CodeOfProblemAsync(forbidden));
        Assert.Equal(1L, await CountAsync("playlist_challenges"));
    }

    [Fact]
    public async Task Suppression_DUnePlaylistFaiteALaMain_NeLaisseRien()
    {
        var alice = await NewTesterAsync("Alice");
        var response = await alice.Client.PostAsJsonAsync("/api/playlists/custom", new CreateHandMadePlaylist("Mes tubes", [.. Enumerable.Range(1, 8).Select(i => (long)i)]), Ct);
        var created = (await response.Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;
        Assert.Equal(8L, await CountAsync("playlist_pool_additions"));

        Assert.Equal(HttpStatusCode.NoContent, (await alice.Client.DeleteAsync($"/api/playlists/{created.Code}", Ct)).StatusCode);

        Assert.Equal(0L, await CountAsync("playlist_challenges"));
        Assert.Equal(0L, await CountAsync("playlist_pool_additions"));
        Assert.Equal(0L, await CountAsync("refresh_runs"));
        var deleted = (await _game.App.Admin().GetFromJsonAsync<AdminDeletedPlaylistsResponse>("/api/admin/playlists/deleted", Ct))!;
        Assert.Empty(deleted.Playlists);
    }

    [Fact]
    public async Task Admin_VoitLaPlaylistSupprimeeSansJoueur_EtPeutLaSupprimerDefinitivement()
    {
        var alice = await NewTesterAsync("Alice");
        var created = await CreateDeezerAsync(alice);
        await _game.Api.ExecuteAsync($"INSERT INTO playlists.refresh_runs (playlist_id, scope, at, forced, gone) VALUES ({DeezerPlaylistId}, 0, now(), false, false)");
        await alice.Client.DeleteAsync($"/api/playlists/{created.Code}", Ct);

        var listed = (await _game.App.Admin().GetFromJsonAsync<AdminDeletedPlaylistsResponse>("/api/admin/playlists/deleted", Ct))!;

        var row = Assert.Single(listed.Playlists);
        Assert.Equal("Road trip", row.Title);
        Assert.Equal("deezer", row.Kind);
        Assert.Equal(12, row.Announced);
        Assert.Equal(row.DeletedAt.AddDays(PlaylistsRules.DeletedRetentionDays), row.PurgeAt);
        // Le journal des vérifications est gardé avec elle (il n'a aucun joueur).
        Assert.Equal(1L, await CountAsync("refresh_runs"));

        var removed = await _game.App.Admin().DeleteAsync($"/api/admin/playlists/deleted/{row.PlaylistId}", Ct);

        Assert.Equal(HttpStatusCode.NoContent, removed.StatusCode);
        Assert.Equal(0L, await CountAsync("playlist_sources"));
        Assert.Equal(0L, await CountAsync("refresh_runs"));
        var again = await _game.App.Admin().DeleteAsync($"/api/admin/playlists/deleted/{row.PlaylistId}", Ct);
        Assert.Equal(HttpStatusCode.NotFound, again.StatusCode);
        Assert.Equal("playlists.deleted_playlist_not_found", await CodeOfProblemAsync(again));
    }

    [Theory]
    [InlineData("https://open.spotify.com/playlist/37i9dQZF1DX8a1tdzq5tbM", "spotify")]
    [InlineData("https://music.apple.com/fr/playlist/pl.f4d106fed2bd41149aaacabb233eb5eb", "apple_music")]
    public async Task Admin_VoitLeServiceDUnePlaylistSupprimee_MemeSansSesDefis(string origin, string kind)
    {
        var alice = await NewTesterAsync("Alice");
        var spotify = ((PlaylistReading.Found)ScriptedPlaylistSource.FoundFromSpotify("Road trip", 12, 14)).Playlist;
        _source.Reading = new PlaylistReading.Found(spotify with { Origin = new PlaylistOrigin(origin) });
        var created = (await (await alice.Client.PostAsJsonAsync("/api/playlists", new CreatePlaylistChallenge(origin), Ct)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;
        Assert.Equal(kind, Assert.Single((await alice.Client.GetFromJsonAsync<MyPlaylistsResponse>("/api/playlists/mine", Ct))!.Playlists).Kind);

        await alice.Client.DeleteAsync($"/api/playlists/{created.Code}", Ct);

        Assert.Equal(kind, Assert.Single((await _game.App.Admin().GetFromJsonAsync<AdminDeletedPlaylistsResponse>("/api/admin/playlists/deleted", Ct))!.Playlists).Kind);
    }

    [Fact]
    public async Task Admin_NePeutPasEffacerUnePlaylistQuiSertEncore()
    {
        var alice = await NewTesterAsync("Alice");
        await CreateDeezerAsync(alice);

        var response = await _game.App.Admin().DeleteAsync($"/api/admin/playlists/deleted/{DeezerPlaylistId}", Ct);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal(1L, await CountAsync("playlist_sources"));
    }

    [Fact]
    public async Task Purge_GardeUnePlaylistSupprimeeRecente_EfaceCelleDeSixMois()
    {
        var alice = await NewTesterAsync("Alice");
        var created = await CreateDeezerAsync(alice);
        await _game.Api.ExecuteAsync($"INSERT INTO playlists.refresh_runs (playlist_id, scope, at, forced, gone) VALUES ({DeezerPlaylistId}, 0, now(), false, false)");
        await alice.Client.DeleteAsync($"/api/playlists/{created.Code}", Ct);

        await RunPurgeAsync();

        // Supprimée à l'instant : la purge d'orphelins l'épargne, ainsi que son journal.
        Assert.Equal(1L, await CountAsync("playlist_sources"));
        Assert.Equal(1L, await CountAsync("refresh_runs"));

        await _game.Api.ExecuteAsync($"UPDATE playlists.playlist_sources SET deleted_at = now() - interval '{PlaylistsRules.DeletedRetentionDays + 1} days'");
        await RunPurgeAsync();

        Assert.Equal(0L, await CountAsync("playlist_sources"));
        Assert.Equal(0L, await CountAsync("refresh_runs"));
    }

    private async Task RunPurgeAsync()
    {
        await using var scope = _game.Api.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<PlaylistsPurgeJob>().RunAsync(Ct);
    }
}
