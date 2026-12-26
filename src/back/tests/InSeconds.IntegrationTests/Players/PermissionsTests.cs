using System.Net;
using InSeconds.Api.Modules.Players.Application;
using InSeconds.IntegrationTests.Daily;
using Microsoft.AspNetCore.Mvc;

namespace InSeconds.IntegrationTests.Players;

/// <summary>
/// Les droits d'un compte (<c>players.account_permissions</c>, piège 52) : les routes admin de l'onglet Joueurs, la liste des comptes, le
/// profil, l'export et l'effacement. Les 401 / 403 de ces routes sont vérifiés pour toutes les routes admin par <c>Security/SecurityTests</c>.
/// </summary>
public class PermissionsTests(PostgresFixture postgres) : IAsyncLifetime
{
    private const string Tester = "players.tester";

    private GameApi _game = null!;
    private HttpClient _admin = null!;

    public async ValueTask InitializeAsync()
    {
        _game = await GameApi.CreateAsync(await postgres.CreateDatabaseAsync(), tracks: 0);
        _admin = _game.Api.CreateClient(TestUser.Admin);
    }

    public ValueTask DisposeAsync() => _game.DisposeAsync();

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private static string Route(Guid playerId, string key = Tester) => $"/api/admin/accounts/{playerId}/permissions/{key}";

    private async Task<IReadOnlyList<string>> PermissionsOfAsync(Guid playerId)
    {
        var response = await _admin.GetFromJsonAsync<AdminAccountsResponse>("/api/admin/players", Ct);
        return response!.Players.Single(p => p.Id == playerId).Permissions;
    }

    private async Task<bool> HasAccessAsync(HttpClient client) =>
        (await client.GetFromJsonAsync<PlayerMeResponse>("/api/players/me", Ct))!.Permissions.Contains(Tester);

    [Fact]
    public async Task Definitions_ListentLeTesteur_AccordableEtNonSensible()
    {
        var response = await _admin.GetFromJsonAsync<PermissionDefinitionsResponse>("/api/admin/accounts/permission-definitions", Ct);

        var tester = Assert.Single(response!.Permissions, p => p.Key == Tester);
        Assert.True(tester.Grantable);
        Assert.False(tester.Sensitive);
    }

    [Fact]
    public async Task Definitions_ListentLeContributeurDeCatalogue_AccordableEtNonSensible()
    {
        var response = await _admin.GetFromJsonAsync<PermissionDefinitionsResponse>("/api/admin/accounts/permission-definitions", Ct);

        var contributor = Assert.Single(response!.Permissions, p => p.Key == "catalogue.contribute");
        Assert.True(contributor.Grantable);
        Assert.False(contributor.Sensitive);
    }

    [Fact]
    public async Task Donner_LeDroitContributeur_ApparaitSurLeCompteSansDonnerLeDroitTesteur()
    {
        var alice = await _game.NewPlayerAsync("Alice");

        Assert.Equal(HttpStatusCode.NoContent, (await _admin.PutAsync(Route(alice.Id, "catalogue.contribute"), null, Ct)).StatusCode);

        Assert.Equal(["catalogue.contribute"], await PermissionsOfAsync(alice.Id));
        Assert.False(await HasAccessAsync(alice.Client));
    }

    [Fact]
    public async Task Donner_UnDroit_ApparaitDansLaListeDesComptes_ProfilCompris()
    {
        var alice = await _game.NewPlayerAsync("Alice");
        var bob = await _game.NewPlayerAsync("Bob");

        Assert.Equal(HttpStatusCode.NoContent, (await _admin.PutAsync(Route(alice.Id), null, Ct)).StatusCode);

        Assert.Equal([Tester], await PermissionsOfAsync(alice.Id));
        Assert.Empty(await PermissionsOfAsync(bob.Id));
        var me = await alice.Client.GetFromJsonAsync<PlayerMeResponse>("/api/players/me", Ct);
        // `me` ajoute les accès que les modules ouvrent à ce droit (IPlayerFeatures).
        Assert.Equal([Tester, "playlists.access"], me!.Permissions);
        Assert.Empty((await bob.Client.GetFromJsonAsync<PlayerMeResponse>("/api/players/me", Ct))!.Permissions);
    }

    [Fact]
    public async Task Donner_DeuxFois_GardeLaDateDOrigine()
    {
        var alice = await _game.NewPlayerAsync("Alice");
        await _admin.PutAsync(Route(alice.Id), null, Ct);
        var first = await _game.Api.ScalarAsync<DateTime>($"SELECT granted_at FROM players.account_permissions WHERE player_id = '{alice.Id}'");
        _game.Time.Advance(TimeSpan.FromHours(2));

        Assert.Equal(HttpStatusCode.NoContent, (await _admin.PutAsync(Route(alice.Id), null, Ct)).StatusCode);

        Assert.Equal(first, await _game.Api.ScalarAsync<DateTime>($"SELECT granted_at FROM players.account_permissions WHERE player_id = '{alice.Id}'"));
        Assert.Equal(1L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM players.account_permissions"));
    }

    [Fact]
    public async Task Retirer_UnDroit_RendLeCompteSansDroit_EtRetirerDeNouveauAussi()
    {
        var alice = await _game.NewPlayerAsync("Alice");
        var bob = await _game.NewPlayerAsync("Bob");
        await _admin.PutAsync(Route(alice.Id), null, Ct);
        await _admin.PutAsync(Route(bob.Id), null, Ct);

        Assert.Equal(HttpStatusCode.NoContent, (await _admin.DeleteAsync(Route(alice.Id), Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await _admin.DeleteAsync(Route(alice.Id), Ct)).StatusCode);

        Assert.Empty(await PermissionsOfAsync(alice.Id));
        Assert.Equal([Tester], await PermissionsOfAsync(bob.Id));
    }

    [Fact]
    public async Task UnDroitInconnu_400_SansRienEcrire()
    {
        var alice = await _game.NewPlayerAsync("Alice");

        foreach (var key in new[] { "players.inconnu", "nimportequoi", "PLAYERS.TESTER" })
        {
            var response = await _admin.PutAsync(Route(alice.Id, key), null, Ct);
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            var problem = (await response.Content.ReadFromJsonAsync<ProblemDetails>(Ct))!;
            Assert.Equal("players.unknown_permission", problem.Extensions["code"]?.ToString());
            Assert.Equal(HttpStatusCode.BadRequest, (await _admin.DeleteAsync(Route(alice.Id, key), Ct)).StatusCode);
        }

        Assert.Equal(0L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM players.account_permissions"));
    }

    [Fact]
    public async Task UnInvite_UnJoueurInconnu_404()
    {
        var guest = await _game.NewPlayerAsync();

        foreach (var id in new[] { guest.Id, Guid.NewGuid() })
        {
            await AssertNotFoundAsync(await _admin.PutAsync(Route(id), null, Ct));
            await AssertNotFoundAsync(await _admin.DeleteAsync(Route(id), Ct));
        }

        Assert.Equal(0L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM players.account_permissions"));
    }

    [Fact]
    public async Task UnJoueurOrdinaire_NePeutNiLireNiChangerLesDroits()
    {
        var alice = await _game.NewPlayerAsync("Alice");

        Assert.Equal(HttpStatusCode.Forbidden, (await alice.Client.GetAsync("/api/admin/accounts/permission-definitions", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await alice.Client.PutAsync(Route(alice.Id), null, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await alice.Client.DeleteAsync(Route(alice.Id), Ct)).StatusCode);
        Assert.Equal(0L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM players.account_permissions"));
    }

    [Fact]
    public async Task LeTesteur_SeulementCeluiQuiLAEt_LAdminNEnAPasDOffice()
    {
        var invited = await _game.NewPlayerAsync("Invited");
        var other = await _game.NewPlayerAsync("Other");
        var boss = await _game.NewPlayerAsync("Boss");
        await _game.Api.ExecuteAsync($"INSERT INTO players.account_permissions (player_id, key, granted_at) VALUES ('{boss.Id}', 'players.admin', now())");
        var asBoss = _game.Api.CreateClient(new TestUser(boss.Id, IsAdmin: true));
        await _admin.PutAsync(Route(invited.Id), null, Ct);

        Assert.True(await HasAccessAsync(invited.Client));
        Assert.False(await HasAccessAsync(other.Client));
        Assert.False(await HasAccessAsync(asBoss));

        await _admin.PutAsync(Route(boss.Id), null, Ct);
        Assert.True(await HasAccessAsync(asBoss));
        await _admin.DeleteAsync(Route(invited.Id), Ct);
        Assert.False(await HasAccessAsync(invited.Client));
    }

    [Fact]
    public async Task Piege52_UnCompteEffaceNeLaisseAucunDroit_UnNouveauCompteAuMemePseudoNeLesRecuperePas()
    {
        var alice = await _game.NewPlayerAsync("Alice");
        await _admin.PutAsync(Route(alice.Id), null, Ct);
        Assert.Equal(1L, await _game.Api.ScalarAsync<long>($"SELECT count(*) FROM players.account_permissions WHERE player_id = '{alice.Id}'"));

        var response = await alice.Client.PostAsJsonAsync("/api/players/me/delete", new DeleteMyAccount("Alice"), Ct);
        response.EnsureSuccessStatusCode();

        Assert.Equal(0L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM players.account_permissions"));
        var again = await _game.NewPlayerAsync("Alice");
        Assert.NotEqual(alice.Id, again.Id);
        Assert.Empty(await PermissionsOfAsync(again.Id));
        Assert.False(await HasAccessAsync(again.Client));
    }

    [Fact]
    public async Task Export_ContientLesDroitsEtLeurDate()
    {
        var alice = await _game.NewPlayerAsync("Alice");
        await _admin.PutAsync(Route(alice.Id), null, Ct);

        var export = (await alice.Client.GetFromJsonAsync<PlayerDataExport>("/api/players/me/export", Ct))!;

        var permission = Assert.Single(export.Account!.Permissions);
        Assert.Equal(Tester, permission.Key);
        Assert.Equal(DailyApi.Start, permission.GrantedAt);
    }

    private static async Task AssertNotFoundAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        var problem = (await response.Content.ReadFromJsonAsync<ProblemDetails>(Ct))!;
        Assert.Equal("common.not_found", problem.Extensions["code"]?.ToString());
    }
}
