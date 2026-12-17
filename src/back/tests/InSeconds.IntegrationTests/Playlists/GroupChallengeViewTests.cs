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
/// Le lien d'un défi proposé à un groupe, vu par son spectateur : un membre voit le groupe, combien ont joué et, sa partie terminée, le classement avec les
/// pseudos ; un invité, un déconnecté, un compte hors du groupe voient le lien ordinaire, sans aucune trace du groupe.
/// </summary>
public class GroupChallengeViewTests(PostgresFixture postgres) : IAsyncLifetime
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
        (await _alice.Client.PostAsync($"/api/playlists/{_code}/groups/{Bleus}", null, Ct)).EnsureSuccessStatusCode();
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

    private async Task<PlaylistChallengeView> ReadAsync(HttpClient client)
    {
        var response = await client.GetAsync($"/api/playlists/{_code}", Ct);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<PlaylistChallengeView>(Ct))!;
    }

    [Fact]
    public async Task UnMembre_VoitLeGroupeEtCombienOntJoue_SansClassementAvantDAvoirJoue()
    {
        await FinishAsync(_alice, 9101, 4200);

        var view = await ReadAsync(_bob.Client);

        Assert.NotNull(view.GroupChallenge);
        Assert.Equal("Les Bleus 9001", view.GroupChallenge.GroupName);
        Assert.Equal(2, view.GroupChallenge.MemberCount);
        Assert.Equal(1, view.GroupChallenge.PlayedCount);
        Assert.Null(view.GroupChallenge.Ranking);
    }

    [Fact]
    public async Task UnMembreQuiATermine_VoitLeClassementAvecLesPseudos()
    {
        await FinishAsync(_alice, 9101, 4200);
        await FinishAsync(_bob, 9102, 4800);

        var view = await ReadAsync(_bob.Client);

        var ranking = view.GroupChallenge!.Ranking!;
        Assert.Equal([("Bob", 4800, 1, true), ("Alice", 4200, 2, false)], ranking.Select(r => (r.Pseudo, r.Score, r.Rank, r.IsMe)));
    }

    [Fact]
    public async Task UnGroupeResteprive_LeLienOrdinaireNeDitRienDuGroupe_AInviteDeconnecteOuHorsGroupe()
    {
        await FinishAsync(_alice, 9101, 4200);
        var anonymous = _game.Api.CreateClient();

        var views = new[] { await ReadAsync(anonymous), await ReadAsync(_outsider.Client) };

        Assert.All(views, v => Assert.Null(v.GroupChallenge));
        Assert.All(views, v => Assert.Equal(4200, v.CreatorScore));
    }

    [Fact]
    public async Task UnDefiDeGroupeTermine_DisparaitDuLien()
    {
        await EndAsync();

        Assert.Null((await ReadAsync(_bob.Client)).GroupChallenge);
    }

    private Task EndAsync() => _alice.Client.PostAsync($"/api/playlists/{_code}/groups/{Bleus}/end", null, Ct);
}
