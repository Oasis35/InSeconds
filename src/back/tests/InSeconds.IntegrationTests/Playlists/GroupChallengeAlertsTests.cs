using System.Net;
using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.IntegrationTests.Daily;
using Microsoft.Extensions.DependencyInjection;

namespace InSeconds.IntegrationTests.Playlists;

/// <summary>
/// La liste des défis de groupe d'un joueur (tuile « Défi de groupe » de l'accueil, onglet « Défis de groupe », point de l'onglet Groupes) : les ouverts et les terminés
/// depuis moins de 90 jours (l'historique), y compris ceux qu'il a envoyés ; seulement ceux de ses groupes, jamais ceux d'un groupe dont il n'est pas membre, et seulement pour un testeur.
/// </summary>
public class GroupChallengeAlertsTests(PostgresFixture postgres) : IAsyncLifetime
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

    private async Task<IReadOnlyList<GroupChallengeAlert>> ListAsync(HttpClient client)
    {
        var response = await client.GetAsync("/api/playlists/group-challenges", Ct);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<GroupChallengeAlertsResponse>(Ct))!.Challenges;
    }

    [Fact]
    public async Task UnMembre_VoitLeDefiOuvertDeSonGroupe_AvecLeCreateurEtCombienOntJoue()
    {
        await OpenAsync(Bleus);
        await FinishAsync(_alice, 9101, 4200);

        var alert = Assert.Single(await ListAsync(_bob.Client));

        Assert.Equal(_code, alert.Code);
        Assert.Equal("Soirée 90s", alert.Title);
        Assert.Equal("Alice", alert.CreatorPseudo);
        Assert.Equal("Les Bleus 9001", alert.GroupName);
        Assert.Equal(2, alert.MemberCount);
        Assert.Equal(1, alert.PlayedCount);
        Assert.Null(alert.MyScore);
        Assert.Null(alert.MyRank);
    }

    [Fact]
    public async Task UnTitreMasqueParLAdmin_NEstPasDitAuGroupe()
    {
        await OpenAsync(Bleus);
        await _game.Api.ExecuteAsync("INSERT INTO playlists.title_masks (playlist_id, masked_at) VALUES (42, now())");

        Assert.Equal(Challenge.GenericTitle, Assert.Single(await ListAsync(_bob.Client)).Title);
    }

    [Fact]
    public async Task UnMembreQuiATermine_VoitSonScoreEtSaPlace()
    {
        await OpenAsync(Bleus);
        await FinishAsync(_alice, 9101, 4200);
        await FinishAsync(_bob, 9102, 3000);

        var alert = Assert.Single(await ListAsync(_bob.Client));

        Assert.Equal(3000, alert.MyScore);
        Assert.Equal(2, alert.MyRank);
        Assert.Equal(2, alert.PlayedCount);
    }

    [Fact]
    public async Task LeCreateur_VoitSonDefiEnvoye_MarqueCommeLeSien()
    {
        await OpenAsync(Bleus);

        var alert = Assert.Single(await ListAsync(_alice.Client));

        Assert.True(alert.IsMine);
        Assert.True(alert.IsActive);
        Assert.Null(alert.EndedAt);
        Assert.Equal(Bleus, alert.GroupId);
        Assert.False(Assert.Single(await ListAsync(_bob.Client)).IsMine);
    }

    [Fact]
    public async Task QuiAJoueMonDefi_NeSeDitQuASonCreateur_SansLeCompterLuiMeme()
    {
        await OpenAsync(Bleus);
        await FinishAsync(_bob, 9102, 3000);
        // Tant que le créateur n'a pas fini sa propre partie, il ne lit que le nombre (comme dans le détail).
        Assert.Empty(Assert.Single(await ListAsync(_alice.Client)).PlayedBy);
        await FinishAsync(_alice, 9101, 4200);

        var mine = Assert.Single(await ListAsync(_alice.Client));
        Assert.Equal(["Bob"], mine.PlayedBy);
        Assert.Empty(Assert.Single(await ListAsync(_bob.Client)).PlayedBy);
    }

    [Fact]
    public async Task UnJoueurSansGroupe_RecoitUneListeVide()
    {
        await OpenAsync(Bleus);
        var loner = await NewTesterAsync("Solo");

        Assert.Empty(await ListAsync(loner.Client));
    }

    [Fact]
    public async Task UnCompteHorsDuGroupe_NeVoitRien()
    {
        await OpenAsync(Bleus);

        Assert.Empty(await ListAsync(_outsider.Client));
    }

    [Fact]
    public async Task UnDefiClos_ResteDansLHistorique_PuisDisparait()
    {
        await OpenAsync(Bleus);
        (await _alice.Client.PostAsync($"/api/playlists/{_code}/groups/{Bleus}/end", null, Ct)).EnsureSuccessStatusCode();

        var alert = Assert.Single(await ListAsync(_bob.Client));
        Assert.False(alert.IsActive);
        Assert.NotNull(alert.EndedAt);

        _game.Time.Advance(TimeSpan.FromDays(GroupChallenge.FollowedEndedDays + 1));

        Assert.Empty(await ListAsync(_bob.Client));
    }

    [Fact]
    public async Task UnDefiQueToutLeGroupeAJoue_EstTermine_TouteDeSuite()
    {
        await OpenAsync(Bleus);
        await FinishAsync(_alice, 9101, 4200);
        await FinishAsync(_bob, 9102, 3100);

        var alert = Assert.Single(await ListAsync(_bob.Client));

        Assert.False(alert.IsActive);
        Assert.Equal(2, alert.PlayedCount);
        Assert.Equal(2, alert.MyRank);
    }

    [Fact]
    public async Task UnDefiPerime_RestePuisDisparaitSelonSaDateDeFin()
    {
        await OpenAsync(Bleus);
        _game.Time.Advance(TimeSpan.FromDays(5));

        var alert = Assert.Single(await ListAsync(_bob.Client));
        Assert.False(alert.IsActive);
        Assert.Equal(alert.ExpiresAt, alert.EndedAt);

        _game.Time.Advance(TimeSpan.FromDays(GroupChallenge.FollowedEndedDays));

        Assert.Empty(await ListAsync(_bob.Client));
    }

    [Fact]
    public async Task SansLeDroitTesteur_LaListeEstRefusee()
    {
        await OpenAsync(Bleus);
        var plain = await _game.NewPlayerAsync("Plain");

        var response = await plain.Client.GetAsync("/api/playlists/group-challenges", Ct);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task SansCompte_LaListeEstRefusee()
    {
        var response = await _game.Api.CreateClient().GetAsync("/api/playlists/group-challenges", Ct);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }
}
