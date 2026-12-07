using System.Net;
using System.Net.Http.Json;
using InSeconds.Api.Modules.Players.Application;
using InSeconds.Api.Modules.Social.Application;
using InSeconds.IntegrationTests.Daily;
using InSeconds.IntegrationTests.Players;

namespace InSeconds.IntegrationTests.Social;

/// <summary>
/// Ce que voit un non-membre d'un groupe (rien : 404, jamais un pseudo) et les droits RGPD du joueur (copie et effacement, piège 48).
/// </summary>
public class SocialRankingAndDataTests(PostgresFixture postgres) : IAsyncLifetime
{
    private GameApi _game = null!;

    public async ValueTask InitializeAsync() => _game = await GameApi.CreateAsync(await postgres.CreateDatabaseAsync(), tracks: 40);

    public ValueTask DisposeAsync() => _game.DisposeAsync();

    private async Task<(Gamer Alice, Gamer Bob, Gamer Carol, GroupSummaryResponse Group)> GroupOfThreeAsync()
    {
        var (alice, bob, carol) = (await _game.NewPlayerAsync("Alice"), await _game.NewPlayerAsync("Bob"), await _game.NewPlayerAsync("Carol"));
        var response = await alice.Client.PostAsJsonAsync("/api/social/groups", new CreateGroup("Les copains"), Ct);
        var group = (await response.Content.ReadFromJsonAsync<GroupSummaryResponse>(Ct))!;
        await bob.Client.PostAsync($"/api/social/invitations/{group.InviteCode}/join", null, Ct);
        await carol.Client.PostAsync($"/api/social/invitations/{group.InviteCode}/join", null, Ct);
        return (alice, bob, carol, group);
    }

    [Fact]
    public async Task NonMembre_404_SurLeDetail_JamaisUnPseudo()
    {
        var (_, _, _, group) = await GroupOfThreeAsync();
        var stranger = await _game.NewPlayerAsync("Mallory");
        var guest = await _game.NewPlayerAsync();

        foreach (var outsider in new[] { stranger, guest })
        {
            foreach (var path in new[] { $"/api/social/groups/{group.Id}" })
            {
                var response = await outsider.Client.GetAsync(path, Ct);
                Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
                var body = await response.Content.ReadAsStringAsync(Ct);
                Assert.DoesNotContain("Alice", body, StringComparison.Ordinal);
                Assert.DoesNotContain("Bob", body, StringComparison.Ordinal);
            }
        }
    }

    [Fact]
    public async Task SansCookie_401()
    {
        var (_, _, _, group) = await GroupOfThreeAsync();

        Assert.Equal(HttpStatusCode.Unauthorized, (await _game.Api.CreateClient().GetAsync($"/api/social/groups/{group.Id}", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await _game.Api.CreateClient().GetAsync("/api/social/groups", Ct)).StatusCode);
    }

    [Fact]
    public async Task Export_LesGroupesDuJoueur_SansLesAutresMembres()
    {
        var (alice, bob, _, _) = await GroupOfThreeAsync();

        var export = (await bob.Client.GetFromJsonAsync<PlayerDataExport>("/api/players/me/export", Ct))!;

        var social = ExportReading.Section<SocialDataExport>(export, "social");
        var group = Assert.Single(social.Groups);
        Assert.Equal(("Les copains", false, 3), (group.Name, group.IsOwner, group.MemberCount));
        var json = System.Text.Json.JsonSerializer.Serialize(export);
        Assert.DoesNotContain("Carol", json, StringComparison.Ordinal);
        Assert.DoesNotContain("Alice", json, StringComparison.Ordinal);
        Assert.True(ExportReading.Section<SocialDataExport>((await alice.Client.GetFromJsonAsync<PlayerDataExport>("/api/players/me/export", Ct))!, "social").Groups[0].IsOwner);
    }

    [Fact]
    public async Task Export_AucunGroupe_SectionVideMaisPresente()
    {
        var dave = await _game.NewPlayerAsync("Dave");

        var social = ExportReading.Section<SocialDataExport>((await dave.Client.GetFromJsonAsync<PlayerDataExport>("/api/players/me/export", Ct))!, "social");

        Assert.Empty(social.Groups);
    }

    [Fact]
    public async Task Effacement_UnMembre_QuitteSesGroupes_LeCreateurPasseLaMain_LeDernierSupprimeLeGroupe()
    {
        var (alice, bob, carol, group) = await GroupOfThreeAsync();
        var solo = (await (await carol.Client.PostAsJsonAsync("/api/social/groups", new CreateGroup("Solo"), Ct)).Content.ReadFromJsonAsync<GroupSummaryResponse>(Ct))!;

        (await alice.Client.PostAsJsonAsync("/api/players/me/delete", new DeleteMyAccount("Alice"), Ct)).EnsureSuccessStatusCode();
        (await carol.Client.PostAsJsonAsync("/api/players/me/delete", new DeleteMyAccount("Carol"), Ct)).EnsureSuccessStatusCode();

        // Alice, créatrice, est partie : Bob (le plus ancien membre restant) a pris la main ; le groupe de Carol seule a disparu.
        var detail = (await bob.Client.GetFromJsonAsync<GroupDetailResponse>($"/api/social/groups/{group.Id}", Ct))!;
        Assert.True(detail.IsOwner);
        Assert.Equal(["Bob"], detail.Members.Select(m => m.Pseudo));
        Assert.Equal(0L, await _game.Api.ScalarAsync<long>($"SELECT count(*) FROM social.groups WHERE id = {solo.Id}"));
        // Aucune ligne de Social ne mène plus à un joueur effacé (piège 48 : toutes les colonnes qui désignent un joueur).
        Assert.Equal(0L, await _game.Api.ScalarAsync<long>(
            $"SELECT count(*) FROM social.group_members WHERE player_id IN ('{alice.Id}', '{carol.Id}')"));
        Assert.Equal(0L, await _game.Api.ScalarAsync<long>($"SELECT count(*) FROM social.groups WHERE owner_id IN ('{alice.Id}', '{carol.Id}')"));
    }

    [Fact]
    public async Task Piege48_ToutesLesColonnesPlayerIdDeSocial_SontConnuesDeLEffacement()
    {
        var tables = (await _game.Api.ScalarAsync<string[]>("""
            SELECT array_agg(table_schema || '.' || table_name || '.' || column_name) FROM information_schema.columns
            WHERE column_name IN ('player_id', 'owner_id') AND table_schema = 'social'
            """))!;

        Assert.Equal(
            ["social.group_members.player_id", "social.groups.owner_id"], tables.Order(StringComparer.Ordinal));
    }

    private static CancellationToken Ct => TestContext.Current.CancellationToken;
}
