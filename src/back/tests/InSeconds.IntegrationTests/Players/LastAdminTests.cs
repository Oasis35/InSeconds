using System.Net;
using System.Net.Http.Json;
using InSeconds.Api.Modules.Players.Application;
using InSeconds.IntegrationTests.Daily;
using Microsoft.AspNetCore.Mvc;

namespace InSeconds.IntegrationTests.Players;

/// <summary>
/// Le rôle admin est le droit <c>players.admin</c> (piège 5) : donné en SQL seulement, retiré depuis l'écran, et il en reste toujours un
/// (piège 53) : refusé au retrait comme à l'effacement du dernier compte admin, même quand deux demandes arrivent en même temps.
/// </summary>
public class LastAdminTests(PostgresFixture postgres) : IAsyncLifetime
{
    private const string Admin = "players.admin";

    private GameApi _game = null!;
    private HttpClient _admin = null!;

    public async ValueTask InitializeAsync()
    {
        _game = await GameApi.CreateAsync(await postgres.CreateDatabaseAsync(), tracks: 0);
        _admin = _game.Api.CreateClient(TestUser.Admin);
    }

    public ValueTask DisposeAsync() => _game.DisposeAsync();

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private static string Route(Guid playerId) => $"/api/admin/accounts/{playerId}/permissions/{Admin}";

    private async Task GrantAdminAsync(Guid playerId) =>
        await _game.Api.ExecuteAsync($"INSERT INTO players.account_permissions (player_id, key, granted_at) VALUES ('{playerId}', '{Admin}', now())");

    private Task<long> AdminCountAsync() => _game.Api.ScalarAsync<long>($"SELECT count(*) FROM players.account_permissions WHERE key = '{Admin}'");

    private static async Task AssertLastAdminAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        var problem = (await response.Content.ReadFromJsonAsync<ProblemDetails>(Ct))!;
        Assert.Equal("players.last_admin", problem.Extensions["code"]?.ToString());
    }

    [Fact]
    public async Task Definitions_ListentLAdmin_SensibleEtNonAccordable()
    {
        var response = await _admin.GetFromJsonAsync<PermissionDefinitionsResponse>("/api/admin/accounts/permission-definitions", Ct);

        var admin = Assert.Single(response!.Permissions, p => p.Key == Admin);
        Assert.True(admin.Sensitive);
        Assert.False(admin.Grantable);
    }

    [Fact]
    public async Task Donner_LeDroitAdmin_Depuis_L_Ecran_400_SansRienEcrire()
    {
        var alice = await _game.NewPlayerAsync("Alice");

        var response = await _admin.PutAsync(Route(alice.Id), null, Ct);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = (await response.Content.ReadFromJsonAsync<ProblemDetails>(Ct))!;
        Assert.Equal("players.permission_not_grantable", problem.Extensions["code"]?.ToString());
        Assert.Equal(0L, await AdminCountAsync());
    }

    [Fact]
    public async Task Piege53_LeDernierAdmin_NePeutPasPerdreSonDroit()
    {
        var boss = await _game.NewPlayerAsync("Boss");
        await GrantAdminAsync(boss.Id);

        await AssertLastAdminAsync(await _admin.DeleteAsync(Route(boss.Id), Ct));

        Assert.Equal(1L, await AdminCountAsync());
    }

    [Fact]
    public async Task AvecDeuxAdmins_UnRetraitPasse_PuisLeDernierEstRefuse()
    {
        var boss = await _game.NewPlayerAsync("Boss");
        var deputy = await _game.NewPlayerAsync("Adjoint");
        await GrantAdminAsync(boss.Id);
        await GrantAdminAsync(deputy.Id);

        Assert.Equal(HttpStatusCode.NoContent, (await _admin.DeleteAsync(Route(boss.Id), Ct)).StatusCode);
        await AssertLastAdminAsync(await _admin.DeleteAsync(Route(deputy.Id), Ct));

        Assert.Equal(1L, await AdminCountAsync());
    }

    [Fact]
    public async Task RetirerLAdminDUnCompteQuiNEnAPas_PasseToujours_MemeAvecUnSeulAdmin()
    {
        var boss = await _game.NewPlayerAsync("Boss");
        var alice = await _game.NewPlayerAsync("Alice");
        await GrantAdminAsync(boss.Id);

        Assert.Equal(HttpStatusCode.NoContent, (await _admin.DeleteAsync(Route(alice.Id), Ct)).StatusCode);

        Assert.Equal(1L, await AdminCountAsync());
    }

    [Fact]
    public async Task DeuxRetraitsEnMemeTemps_UnSeulPasse_IlEnResteUn()
    {
        var boss = await _game.NewPlayerAsync("Boss");
        var deputy = await _game.NewPlayerAsync("Adjoint");
        await GrantAdminAsync(boss.Id);
        await GrantAdminAsync(deputy.Id);

        var responses = await Task.WhenAll(_admin.DeleteAsync(Route(boss.Id), Ct), _admin.DeleteAsync(Route(deputy.Id), Ct));

        Assert.Equal(1, responses.Count(r => r.StatusCode == HttpStatusCode.NoContent));
        Assert.Equal(1, responses.Count(r => r.StatusCode == HttpStatusCode.Conflict));
        Assert.Equal(1L, await AdminCountAsync());
    }

    [Fact]
    public async Task Piege53_LeDernierAdmin_NePeutPasEffacerSonCompte()
    {
        var boss = await _game.NewPlayerAsync("Boss");
        await GrantAdminAsync(boss.Id);

        await AssertLastAdminAsync(await boss.Client.PostAsJsonAsync("/api/players/me/delete", new DeleteMyAccount("Boss"), Ct));

        Assert.Equal(1L, await _game.Api.ScalarAsync<long>($"SELECT count(*) FROM players.accounts WHERE player_id = '{boss.Id}'"));
        Assert.Equal(1L, await AdminCountAsync());
    }

    [Fact]
    public async Task UnAdmin_PeutEffacerSonCompte_QuandIlEnResteUnAutre()
    {
        var boss = await _game.NewPlayerAsync("Boss");
        var deputy = await _game.NewPlayerAsync("Adjoint");
        await GrantAdminAsync(boss.Id);
        await GrantAdminAsync(deputy.Id);

        (await boss.Client.PostAsJsonAsync("/api/players/me/delete", new DeleteMyAccount("Boss"), Ct)).EnsureSuccessStatusCode();

        Assert.Equal(0L, await _game.Api.ScalarAsync<long>($"SELECT count(*) FROM players.accounts WHERE player_id = '{boss.Id}'"));
        Assert.Equal(1L, await AdminCountAsync());
    }
}
