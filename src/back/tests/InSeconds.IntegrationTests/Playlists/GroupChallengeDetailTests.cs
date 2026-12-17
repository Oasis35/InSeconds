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
/// Le suivi d'un défi envoyé, vu par son créateur seulement : les membres et leur état une fois sa propre partie terminée, jamais « en cours », rien pour un autre.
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
    public async Task UnAutreMembre_NeSuitPasLeDefi_MemeRefusQuUnCodeInconnu()
    {
        await OpenAsync(Bleus);

        var other = await GetAsync(_bob.Client, Bleus);
        var unknown = await _alice.Client.GetAsync($"/api/playlists/ZZZZ2345/groups/{Bleus}", Ct);

        Assert.Equal(HttpStatusCode.NotFound, other.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, unknown.StatusCode);
        Assert.Contains("playlists.challenge_not_found", await other.Content.ReadAsStringAsync(Ct));
        Assert.Contains("playlists.challenge_not_found", await unknown.Content.ReadAsStringAsync(Ct));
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
