using System.Net;
using System.Net.Http.Json;
using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.IntegrationTests.Daily;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;

namespace InSeconds.IntegrationTests.Playlists;

/// <summary>
/// Proposer un défi sur playlist à un groupe (défi de groupe) : le créateur du défi, membre du groupe et testeur, l'ouvre ; un seul défi actif par groupe ; il se
/// termine à minuit UTC à la fin du 2e jour après le jour d'ouverture ; le créateur le clôt. Un groupe reste privé : un non-membre n'apprend rien.
/// </summary>
public class GroupChallengeTests(PostgresFixture postgres) : IAsyncLifetime
{
    // Un groupe de test : son identifiant et son code d'invitation (8 caractères) sont posés à la main.
    private const int Bleus = 9001;
    private const int Rouges = 9002;

    private GameApi _game = null!;
    private Gamer _alice = null!;
    private Gamer _bob = null!;
    private Gamer _outsider = null!;
    private string _code = null!;

    public async ValueTask InitializeAsync()
    {
        _game = await GameApi.CreateAsync(await postgres.CreateDatabaseAsync(), tracks: 0);
        _alice = await NewTesterAsync("Alice");
        _bob = await _game.NewPlayerAsync("Bob");
        _outsider = await NewTesterAsync("Zoe");
        await AddGroupAsync(Bleus, "AAAA2345", _alice.Id, _bob.Id);
        await AddGroupAsync(Rouges, "BBBB2345", _alice.Id);
        _code = await AddChallengeAsync(_alice.Id);
    }

    public ValueTask DisposeAsync() => _game.DisposeAsync();

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private async Task<Gamer> NewTesterAsync(string pseudo)
    {
        var gamer = await _game.NewPlayerAsync(pseudo);
        await _game.Api.ExecuteAsync($"INSERT INTO players.account_permissions (player_id, key, granted_at) VALUES ('{gamer.Id}', 'players.tester', now())");
        return gamer;
    }

    private async Task AddGroupAsync(int id, string inviteCode, Guid owner, params Guid[] others)
    {
        await _game.Api.ExecuteAsync($"INSERT INTO social.groups (id, name, invite_code, owner_id, created_at) VALUES ({id}, 'Les Bleus {id}', '{inviteCode}', '{owner}', now())");
        foreach (var member in new[] { owner }.Concat(others))
            await _game.Api.ExecuteAsync($"INSERT INTO social.group_members (group_id, player_id, joined_at) VALUES ({id}, '{member}', now())");
    }

    private async Task<string> AddChallengeAsync(Guid creatorId)
    {
        using var scope = _game.Api.Services.CreateScope();
        var code = ChallengeCode.Generate();
        var tracks = Enumerable.Range(1, 5).Select(i => new PlaylistTrack(i, $"Artiste {i}", $"Titre {i}", $"Titre {i}", null)).ToList();
        scope.ServiceProvider.GetRequiredService<IChallengeStore>().Add(Challenge.Create(code, creatorId, 42, "Soirée 90s", null, 7, tracks, _game.Time.GetUtcNow()));
        await scope.ServiceProvider.GetRequiredService<InSecondsDbContext>().SaveChangesAsync(Ct);
        return code;
    }

    private Task<HttpResponseMessage> OpenAsync(Gamer who, int groupId, string? code = null) =>
        who.Client.PostAsync($"/api/playlists/{code ?? _code}/groups/{groupId}", null, Ct);

    private Task<HttpResponseMessage> EndAsync(Gamer who, int groupId, string? code = null) =>
        who.Client.PostAsync($"/api/playlists/{code ?? _code}/groups/{groupId}/end", null, Ct);

    private static async Task<string?> CodeOfAsync(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<ProblemDetails>(Ct))!.Extensions["code"]?.ToString();

    private Task FinishAsync(Gamer who, int sessionId, int score) =>
        _game.Api.ExecuteAsync($"INSERT INTO playlists.play_sessions (id, player_id, challenge_id, status, started_at, ended_at, total_score, total_listened_seconds) " +
            $"SELECT {sessionId}, '{who.Id}', id, 1, now(), now(), {score}, 3 FROM playlists.playlist_challenges WHERE code = '{_code}'");

    private Task<int> CountAsync(string where = "true") => _game.Api.ScalarAsync<int>($"SELECT count(*)::int FROM playlists.group_challenges WHERE {where}");

    [Fact]
    public async Task Ouvre_PourLeCreateurDuDefiMembreDuGroupe_FinAMinuitUtcALaFinDuDeuxiemeJourApres()
    {
        // L'horloge de test : le 5 octobre à 12 h UTC. Jours pleins après le jour d'ouverture : 2, donc la nuit du 7 au 8 (minuit du 8).
        var response = await OpenAsync(_alice, Bleus);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = (await response.Content.ReadFromJsonAsync<GroupChallengeResponse>(Ct))!;
        Assert.Equal(new GroupChallengeResponse(Bleus, "Les Bleus 9001", new DateTimeOffset(2026, 10, 8, 0, 0, 0, TimeSpan.Zero)), body);
        Assert.Equal(1, await CountAsync($"group_id = {Bleus} AND ended_at IS NULL"));
    }

    [Fact]
    public async Task Refuse_SansLeDroitTesteur_Meme_PourUnMembre()
    {
        // Bob est membre du groupe et n'est pas testeur : le défi de groupe est réservé aux testeurs tant que le mode est en test.
        var bobChallenge = await AddChallengeAsync(_bob.Id);

        var response = await OpenAsync(_bob, Bleus, bobChallenge);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Equal("playlists.not_allowed", await CodeOfAsync(response));
        Assert.Equal(0, await CountAsync());
    }

    [Fact]
    public async Task Refuse_LeDefiDUnAutre_EtUnCodeInconnu_ParLeMemeRefus()
    {
        var other = await OpenAsync(_outsider, Bleus);
        var unknown = await OpenAsync(_alice, Bleus, "ZZZZ2345");

        Assert.Equal(HttpStatusCode.NotFound, other.StatusCode);
        Assert.Equal("playlists.challenge_not_found", await CodeOfAsync(other));
        Assert.Equal(HttpStatusCode.NotFound, unknown.StatusCode);
        Assert.Equal("playlists.challenge_not_found", await CodeOfAsync(unknown));
    }

    [Fact]
    public async Task UnGroupeResteprive_UnNonMembreEtUnGroupeInconnuRepondentPareil()
    {
        // Zoe est testeuse mais n'est dans aucun groupe : elle ne peut ni proposer son défi au groupe d'Alice, ni savoir que ce groupe existe.
        var zoeChallenge = await AddChallengeAsync(_outsider.Id);

        var notMember = await OpenAsync(_outsider, Bleus, zoeChallenge);
        var unknown = await OpenAsync(_outsider, 424242, zoeChallenge);

        Assert.Equal(HttpStatusCode.NotFound, notMember.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, unknown.StatusCode);
        var a = (await notMember.Content.ReadFromJsonAsync<ProblemDetails>(Ct))!;
        var b = (await unknown.Content.ReadFromJsonAsync<ProblemDetails>(Ct))!;
        Assert.Equal("playlists.group_not_found", a.Extensions["code"]?.ToString());
        Assert.Equal((a.Status, a.Title, a.Detail), (b.Status, b.Title, b.Detail));
        Assert.Equal(0, await CountAsync());
    }

    [Fact]
    public async Task UnSeulDefiActifParGroupe_LeSecondEst409_UnAutreGroupeReste_Libre()
    {
        Assert.Equal(HttpStatusCode.OK, (await OpenAsync(_alice, Bleus)).StatusCode);
        var second = await AddChallengeAsync(_alice.Id);

        var busy = await OpenAsync(_alice, Bleus, second);
        var otherGroup = await OpenAsync(_alice, Rouges, second);

        Assert.Equal(HttpStatusCode.Conflict, busy.StatusCode);
        Assert.Equal("playlists.group_challenge_active", await CodeOfAsync(busy));
        Assert.Equal(HttpStatusCode.OK, otherGroup.StatusCode);
    }

    [Fact]
    public async Task UnDefiQueToutLeGroupeAJoue_EstTermine_LeGroupeEnRecoitUnAutreTouteDeSuite()
    {
        await OpenAsync(_alice, Bleus);
        var second = await AddChallengeAsync(_alice.Id);
        await FinishAsync(_alice, 9101, 4000);
        // Bob n'a pas joué : le groupe reste occupé (la date de fin est le filet).
        Assert.Equal(HttpStatusCode.Conflict, (await OpenAsync(_alice, Bleus, second)).StatusCode);

        await FinishAsync(_bob, 9102, 3000);
        var groups = await _alice.Client.GetFromJsonAsync<CreatorGroupsResponse>($"/api/playlists/{second}/groups", Ct);
        var next = await OpenAsync(_alice, Bleus, second);

        Assert.False(groups!.Groups.Single(g => g.GroupId == Bleus).Busy);
        Assert.Equal(HttpStatusCode.OK, next.StatusCode);
        // Le premier est clos à l'ouverture du suivant : il n'y a toujours qu'un défi ouvert par groupe.
        Assert.Equal(1, await CountAsync($"group_id = {Bleus} AND ended_at IS NULL"));
        Assert.Equal(1, await CountAsync($"group_id = {Bleus} AND ended_at IS NOT NULL"));
    }

    [Fact]
    public async Task DeuxOuverturesEnMemeTemps_UneSeuleReussit()
    {
        var second = await AddChallengeAsync(_alice.Id);

        var results = await Task.WhenAll(OpenAsync(_alice, Bleus), OpenAsync(_alice, Bleus, second));

        Assert.Equal([HttpStatusCode.OK, HttpStatusCode.Conflict], results.Select(r => r.StatusCode).Order());
        Assert.Equal(1, await CountAsync($"group_id = {Bleus}"));
    }

    [Fact]
    public async Task UnDefiPerime_LaisseLaPlace_Et_EstMarqueCloALaDateDeFin()
    {
        await OpenAsync(_alice, Bleus);
        var second = await AddChallengeAsync(_alice.Id);

        // Le 7 à 23 h 59 UTC : toujours actif. Le 8 à minuit : terminé, le groupe peut accueillir un autre défi.
        _game.Time.SetUtcNow(new DateTimeOffset(2026, 10, 7, 23, 59, 0, TimeSpan.Zero));
        Assert.Equal(HttpStatusCode.Conflict, (await OpenAsync(_alice, Bleus, second)).StatusCode);
        _game.Time.SetUtcNow(new DateTimeOffset(2026, 10, 8, 0, 0, 0, TimeSpan.Zero));
        var reopened = await OpenAsync(_alice, Bleus, second);

        Assert.Equal(HttpStatusCode.OK, reopened.StatusCode);
        Assert.Equal(1, await CountAsync("group_id = " + Bleus + " AND ended_at = expires_at"));
        Assert.Equal(1, await CountAsync("group_id = " + Bleus + " AND ended_at IS NULL"));
    }

    [Fact]
    public async Task Clore_ParLeCreateurSeulement_LeGroupeReprendLaPlace_EtUneSecondeClotureNeChangeRien()
    {
        await OpenAsync(_alice, Bleus);

        var stranger = await EndAsync(_outsider, Bleus);
        Assert.Equal(HttpStatusCode.NotFound, stranger.StatusCode);
        Assert.Equal("playlists.challenge_not_found", await CodeOfAsync(stranger));
        Assert.Equal(1, await CountAsync("ended_at IS NULL"));

        _game.Time.Advance(TimeSpan.FromHours(3));
        Assert.Equal(HttpStatusCode.NoContent, (await EndAsync(_alice, Bleus)).StatusCode);
        var endedAt = await _game.Api.ScalarAsync<DateTime>($"SELECT ended_at FROM playlists.group_challenges WHERE group_id = {Bleus}");
        _game.Time.Advance(TimeSpan.FromHours(1));
        Assert.Equal(HttpStatusCode.NoContent, (await EndAsync(_alice, Bleus)).StatusCode);

        Assert.Equal(endedAt, await _game.Api.ScalarAsync<DateTime>($"SELECT ended_at FROM playlists.group_challenges WHERE group_id = {Bleus}"));
        var second = await AddChallengeAsync(_alice.Id);
        Assert.Equal(HttpStatusCode.OK, (await OpenAsync(_alice, Bleus, second)).StatusCode);
    }

    [Fact]
    public async Task UnDefiClosPeutEtreRepropose_AuMemeGroupe()
    {
        await OpenAsync(_alice, Bleus);
        await EndAsync(_alice, Bleus);

        var again = await OpenAsync(_alice, Bleus);

        Assert.Equal(HttpStatusCode.OK, again.StatusCode);
        Assert.Equal(2, await CountAsync($"group_id = {Bleus}"));
    }

    [Fact]
    public async Task LesGroupesDuCreateur_DisentLesquelsSontOccupesEtSiCEstCeDefi()
    {
        await OpenAsync(_alice, Bleus);
        var second = await AddChallengeAsync(_alice.Id);

        var here = await _alice.Client.GetFromJsonAsync<CreatorGroupsResponse>($"/api/playlists/{_code}/groups", Ct);
        var other = await _alice.Client.GetFromJsonAsync<CreatorGroupsResponse>($"/api/playlists/{second}/groups", Ct);

        Assert.Equal([(Bleus, true, true), (Rouges, false, false)], here!.Groups.OrderBy(g => g.GroupId).Select(g => (g.GroupId, g.Busy, g.Proposed)));
        Assert.Equal([(Bleus, true, false), (Rouges, false, false)], other!.Groups.OrderBy(g => g.GroupId).Select(g => (g.GroupId, g.Busy, g.Proposed)));
    }

    [Fact]
    public async Task LesGroupesDuCreateur_SontReservesAuCreateurTesteur()
    {
        var stranger = await _outsider.Client.GetAsync($"/api/playlists/{_code}/groups", Ct);
        var notTester = await _bob.Client.GetAsync($"/api/playlists/{await AddChallengeAsync(_bob.Id)}/groups", Ct);

        Assert.Equal(HttpStatusCode.NotFound, stranger.StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, notTester.StatusCode);
    }

    [Fact]
    public async Task Clore_UnDefiJamaisProposeAuGroupe_404()
    {
        var response = await EndAsync(_alice, Bleus);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal("playlists.group_challenge_not_found", await CodeOfAsync(response));
    }

    [Fact]
    public async Task LaTacheDeNuit_MarqueClosLesDefisDeGroupePerimes_GardeLesAutres()
    {
        await OpenAsync(_alice, Bleus);
        var second = await AddChallengeAsync(_alice.Id);
        _game.Time.SetUtcNow(new DateTimeOffset(2026, 10, 7, 12, 0, 0, TimeSpan.Zero));
        await OpenAsync(_alice, Rouges, second);
        _game.Time.SetUtcNow(new DateTimeOffset(2026, 10, 8, 3, 40, 0, TimeSpan.Zero));

        await using var scope = _game.Api.Services.CreateAsyncScope();
        var report = Assert.IsType<Dictionary<string, object?>>(await scope.ServiceProvider.GetRequiredService<PlaylistsPurgeJob>().RunAsync(Ct));

        Assert.Equal(1, report["groupChallengesClosed"]);
        Assert.Equal(1, await CountAsync($"group_id = {Bleus} AND ended_at = expires_at"));
        Assert.Equal(1, await CountAsync($"group_id = {Rouges} AND ended_at IS NULL"));
    }

    [Fact]
    public async Task LeDefiDeGroupe_PartAvecSonGroupe_EtAvecSonDefi()
    {
        await OpenAsync(_alice, Bleus);
        var second = await AddChallengeAsync(_alice.Id);
        await OpenAsync(_alice, Rouges, second);

        await _game.Api.ExecuteAsync($"DELETE FROM social.groups WHERE id = {Bleus}");
        Assert.Equal(0, await CountAsync($"group_id = {Bleus}"));
        await _game.Api.ExecuteAsync($"DELETE FROM playlists.playlist_challenges WHERE code = '{second}'");

        Assert.Equal(0, await CountAsync());
    }
}
