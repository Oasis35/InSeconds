using System.Net;
using System.Net.Http.Json;
using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.IntegrationTests.Daily;
using Microsoft.Extensions.DependencyInjection;

namespace InSeconds.IntegrationTests.Playlists;

/// <summary>
/// Le défi de groupe vu par n'importe quel membre du groupe (créateur ou joueur) : les membres et leur état une fois sa propre partie terminée, jamais « en cours » ; rien pour un
/// non-membre. Un défi que tout le groupe a joué est terminé, et son classement est figé à sa fin.
/// </summary>
public class GroupChallengeDetailTests(PostgresFixture postgres) : IAsyncLifetime
{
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
        _bob = await NewTesterAsync("Bob");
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

    private Task FinishAsync(Gamer who, int sessionId, int score) =>
        _game.Api.ExecuteAsync($"INSERT INTO playlists.play_sessions (id, player_id, challenge_id, status, started_at, ended_at, total_score, total_listened_seconds) " +
            $"SELECT {sessionId}, '{who.Id}', id, 1, now(), now(), {score}, 3 FROM playlists.playlist_challenges WHERE code = '{_code}'");

    private async Task OpenAsync(int groupId) =>
        (await _alice.Client.PostAsync($"/api/playlists/{_code}/groups/{groupId}", null, Ct)).EnsureSuccessStatusCode();

    private Task<HttpResponseMessage> GetAsync(HttpClient client, int groupId) => client.GetAsync($"/api/playlists/{_code}/groups/{groupId}", Ct);

    private async Task<GroupChallengeDetail> DetailAsync(HttpClient client, int groupId)
    {
        var response = await GetAsync(client, groupId);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<GroupChallengeDetail>(Ct))!;
    }

    [Fact]
    public async Task LeCreateurSansPartieTerminee_VoitCombienOntJoue_PasQui()
    {
        await OpenAsync(Bleus);
        await FinishAsync(_bob, 9102, 3000);

        var detail = await DetailAsync(_alice.Client, Bleus);

        Assert.Equal(1, detail.PlayedCount);
        Assert.Equal(2, detail.MemberCount);
        Assert.True(detail.IsActive);
        Assert.Null(detail.Members);
    }

    [Fact]
    public async Task LeCreateurQuiATermine_VoitChaqueMembre_ScoresDabord_SansEnCours()
    {
        await OpenAsync(Bleus);
        await FinishAsync(_alice, 9101, 4200);
        // Une partie en cours de Bob ne se voit pas : seulement « a joué » ou « pas encore ».
        await _game.Api.ExecuteAsync($"INSERT INTO playlists.play_sessions (id, player_id, challenge_id, status, started_at, total_score, total_listened_seconds) " +
            $"SELECT 9102, '{_bob.Id}', id, 0, now(), 0, 1 FROM playlists.playlist_challenges WHERE code = '{_code}'");

        var detail = await DetailAsync(_alice.Client, Bleus);

        Assert.NotNull(detail.Members);
        Assert.Collection(detail.Members,
            first => { Assert.Equal("Alice", first.Pseudo); Assert.True(first.Played); Assert.Equal(4200, first.Score); Assert.True(first.IsMe); },
            second => { Assert.Equal("Bob", second.Pseudo); Assert.False(second.Played); Assert.Null(second.Score); });
    }

    [Fact]
    public async Task UnDefiClos_SeLitAvecSaDateDeFin()
    {
        await OpenAsync(Bleus);
        (await _alice.Client.PostAsync($"/api/playlists/{_code}/groups/{Bleus}/end", null, Ct)).EnsureSuccessStatusCode();

        var detail = await DetailAsync(_alice.Client, Bleus);

        Assert.False(detail.IsActive);
        Assert.NotNull(detail.EndedAt);
    }

    [Fact]
    public async Task UnCodeInconnu_RepondNotFound()
    {
        await OpenAsync(Bleus);

        var unknown = await _alice.Client.GetAsync($"/api/playlists/ZZZZ2345/groups/{Bleus}", Ct);

        Assert.Equal(HttpStatusCode.NotFound, unknown.StatusCode);
        Assert.Contains("playlists.challenge_not_found", await unknown.Content.ReadAsStringAsync(Ct));
    }

    [Fact]
    public async Task UnAutreMembre_LitLeDefi_AvecLesMemesRegles_EtNePeutPasLAnnuler()
    {
        await OpenAsync(Bleus);
        await FinishAsync(_alice, 9101, 4200);

        var beforePlaying = await DetailAsync(_bob.Client, Bleus);
        await FinishAsync(_bob, 9102, 3100);
        var afterPlaying = await DetailAsync(_bob.Client, Bleus);

        // Avant sa propre partie : combien ont joué, pas qui ni les scores (piège 31).
        Assert.Equal(1, beforePlaying.PlayedCount);
        Assert.Null(beforePlaying.Members);
        Assert.False(beforePlaying.IsMine);
        Assert.NotNull(afterPlaying.Members);
        Assert.Equal([("Alice", false), ("Bob", true)], afterPlaying.Members.Select(m => (m.Pseudo, m.IsMe)));
        Assert.True((await DetailAsync(_alice.Client, Bleus)).IsMine);
    }

    [Fact]
    public async Task UnDefiQueToutLeGroupeAJoue_EstTermine_SansDateDeFinAtteinte()
    {
        await OpenAsync(Bleus);
        await FinishAsync(_alice, 9101, 4200);
        await FinishAsync(_bob, 9102, 3100);

        var detail = await DetailAsync(_bob.Client, Bleus);

        Assert.False(detail.IsActive);
        Assert.Equal(detail.MemberCount, detail.PlayedCount);
    }

    [Fact]
    public async Task LeClassementDUnDefiTermine_EstFigeALaFin_UnePartieTardiveNyEntrePas()
    {
        await OpenAsync(Bleus);
        var before = _game.Time.GetUtcNow().ToString("O");
        await _game.Api.ExecuteAsync($"INSERT INTO playlists.play_sessions (id, player_id, challenge_id, status, started_at, ended_at, total_score, total_listened_seconds) " +
            $"SELECT 9101, '{_alice.Id}', id, 1, '{before}', '{before}', 4200, 3 FROM playlists.playlist_challenges WHERE code = '{_code}'");
        (await _alice.Client.PostAsync($"/api/playlists/{_code}/groups/{Bleus}/end", null, Ct)).EnsureSuccessStatusCode();
        // Bob joue après la clôture (le lien reste jouable) : sa partie n'entre pas dans le classement du groupe.
        var late = _game.Time.GetUtcNow().AddHours(2).ToString("O");
        await _game.Api.ExecuteAsync($"INSERT INTO playlists.play_sessions (id, player_id, challenge_id, status, started_at, ended_at, total_score, total_listened_seconds) " +
            $"SELECT 9102, '{_bob.Id}', id, 1, '{late}', '{late}', 3100, 3 FROM playlists.playlist_challenges WHERE code = '{_code}'");
        _game.Time.Advance(TimeSpan.FromHours(3));

        var detail = await DetailAsync(_alice.Client, Bleus);

        Assert.Equal(1, detail.PlayedCount);
        Assert.False(detail.Members!.Single(m => m.Pseudo == "Bob").Played);
    }

    [Fact]
    public async Task UnGroupeResteprive_UnNonMembreEtUnDefiJamaisProposeRepondentEnNotFound()
    {
        await OpenAsync(Bleus);

        var neverProposed = await GetAsync(_alice.Client, Rouges);
        var outsider = await GetAsync(_outsider.Client, Bleus);

        Assert.Equal(HttpStatusCode.NotFound, neverProposed.StatusCode);
        Assert.Contains("playlists.group_challenge_not_found", await neverProposed.Content.ReadAsStringAsync(Ct));
        Assert.Equal(HttpStatusCode.NotFound, outsider.StatusCode);
    }

    [Fact]
    public async Task SansLeDroitTesteur_LeSuiviEstRefuse()
    {
        await OpenAsync(Bleus);
        var plain = await _game.NewPlayerAsync("Plain");

        Assert.Equal(HttpStatusCode.Forbidden, (await GetAsync(plain.Client, Bleus)).StatusCode);
    }
}
