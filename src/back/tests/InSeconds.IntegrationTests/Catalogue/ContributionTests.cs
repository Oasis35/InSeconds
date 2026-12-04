using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Modules.Catalogue.Persistence;
using InSeconds.Api.Modules.Players.Contracts;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;

namespace InSeconds.IntegrationTests.Catalogue;

/// <summary>
/// Les contributeurs (droit <c>catalogue.contribute</c>) proposent des morceaux : recherche chez Deezer, proposition qui arrive au sas, réponse
/// toujours « reçu » (piège 54 : un contributeur n'apprend rien du pool). Le faux Deezer rend « E2E Track N » pour l'identifiant N ; au-dessus de
/// 7 milliards : quota, de 9 milliards : sans extrait.
/// </summary>
public class ContributionTests(PostgresFixture postgres) : IAsyncLifetime
{
    private const long NoPreview = 9_000_000_001;
    private const long Quota = 7_000_000_001;

    private CatalogueApi _app = null!;

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    public async ValueTask InitializeAsync()
    {
        _app = CatalogueApi.Create(await postgres.CreateDatabaseAsync(), new Dictionary<string, string>
        {
            ["Catalogue:Contributions:Enabled"] = "true",
        });
        _ = _app.Api.Server;
    }

    public async ValueTask DisposeAsync() => await _app.DisposeAsync();

    private async Task<(Guid Id, HttpClient Client)> NewPlayerAsync(bool contributor)
    {
        var id = Guid.NewGuid();
        await _app.Api.ExecuteAsync($"INSERT INTO players.players (id, created_at) VALUES ('{id}', now())");
        await _app.Api.ExecuteAsync($"INSERT INTO players.accounts (player_id, email, pseudo) VALUES ('{id}', '{id:N}@example.com', 'p{id.ToString()[..8]}')");
        if (contributor)
            await _app.Api.ExecuteAsync($"INSERT INTO players.account_permissions (player_id, key, granted_at) VALUES ('{id}', 'catalogue.contribute', now())");
        return (id, _app.Api.CreateClient(new TestUser(id, IsAdmin: false)));
    }

    private static Task<HttpResponseMessage> ProposeAsync(HttpClient client, long deezerId) =>
        client.PostAsJsonAsync("/api/catalogue/contrib/proposals", new ProposeTrack(deezerId), Ct);

    private Task<long> CandidatesAsync() => _app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.candidates");

    private Task<long> ProposalsAsync() => _app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.candidate_proposals");

    private static async Task<string> CodeOfAsync(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<ProblemDetails>(Ct))!.Extensions["code"]!.ToString()!;

    [Fact]
    public async Task SansIdentite_401_SansLeDroit_403()
    {
        var anonymous = _app.Api.CreateClient();
        var plain = (await NewPlayerAsync(contributor: false)).Client;

        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/api/catalogue/contrib/search?q=abc", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await ProposeAsync(anonymous, 101)).StatusCode);
        foreach (var response in new[] { await plain.GetAsync("/api/catalogue/contrib/search?q=abc", Ct), await ProposeAsync(plain, 101) })
        {
            Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
            Assert.Equal("catalogue.not_contributor", await CodeOfAsync(response));
        }

        Assert.Equal(0, await CandidatesAsync());
    }

    [Fact]
    public async Task Recherche_RendArtisteTitreAnneeEtExtrait_JamaisDePochette()
    {
        var (_, client) = await NewPlayerAsync(contributor: true);

        var response = await client.GetAsync("/api/catalogue/contrib/search?q=abc", Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var text = await response.Content.ReadAsStringAsync(Ct);
        using var json = JsonDocument.Parse(text);
        var first = json.RootElement[0];
        Assert.Equal("E2E Artist", first.GetProperty("artist").GetString());
        Assert.False(string.IsNullOrEmpty(first.GetProperty("previewUrl").GetString()));
        Assert.DoesNotContain("cover", text, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Recherche_InterrupteurFerme_OuRequeteTropCourte_RendUneListeVideSansAppelerDeezer()
    {
        var (_, client) = await NewPlayerAsync(contributor: true);
        Assert.Equal("[]", await client.GetStringAsync("/api/catalogue/contrib/search?q=a", Ct));
        Assert.DoesNotContain(_app.Deezer.Requests, r => r.StartsWith("/search", StringComparison.Ordinal));

        await using var closed = CatalogueApi.Create(await postgres.CreateDatabaseAsync());
        _ = closed.Api.Server;
        var id = Guid.NewGuid();
        await closed.Api.ExecuteAsync($"INSERT INTO players.players (id, created_at) VALUES ('{id}', now())");
        await closed.Api.ExecuteAsync($"INSERT INTO players.accounts (player_id, email, pseudo) VALUES ('{id}', 'x@example.com', 'xyz')");
        await closed.Api.ExecuteAsync($"INSERT INTO players.account_permissions (player_id, key, granted_at) VALUES ('{id}', 'catalogue.contribute', now())");
        Assert.Equal("[]", await closed.Api.CreateClient(new TestUser(id, false)).GetStringAsync("/api/catalogue/contrib/search?q=abcd", Ct));
        Assert.Empty(closed.Deezer.Requests);
    }

    [Fact]
    public async Task Statut_DitSiLesPropositionsSontOuvertes_ReserveAuxContributeurs()
    {
        var (_, contributor) = await NewPlayerAsync(contributor: true);
        Assert.True((await contributor.GetFromJsonAsync<ContribStatusResponse>("/api/catalogue/contrib/status", Ct))!.ProposalsOpen);

        Assert.Equal(HttpStatusCode.Unauthorized, (await _app.Api.CreateClient().GetAsync("/api/catalogue/contrib/status", Ct)).StatusCode);
        var plain = (await NewPlayerAsync(contributor: false)).Client;
        var refused = await plain.GetAsync("/api/catalogue/contrib/status", Ct);
        Assert.Equal(HttpStatusCode.Forbidden, refused.StatusCode);
        Assert.Equal("catalogue.not_contributor", await CodeOfAsync(refused));

        await using var closed = CatalogueApi.Create(await postgres.CreateDatabaseAsync());
        _ = closed.Api.Server;
        var id = Guid.NewGuid();
        await closed.Api.ExecuteAsync($"INSERT INTO players.players (id, created_at) VALUES ('{id}', now())");
        await closed.Api.ExecuteAsync($"INSERT INTO players.accounts (player_id, email, pseudo) VALUES ('{id}', 'y@example.com', 'yza')");
        await closed.Api.ExecuteAsync($"INSERT INTO players.account_permissions (player_id, key, granted_at) VALUES ('{id}', 'catalogue.contribute', now())");
        Assert.False((await closed.Api.CreateClient(new TestUser(id, false)).GetFromJsonAsync<ContribStatusResponse>("/api/catalogue/contrib/status", Ct))!.ProposalsOpen);
        // Le vote est ouvert par défaut, même propositions fermées : les deux interrupteurs sont indépendants.
        Assert.True((await closed.Api.CreateClient(new TestUser(id, false)).GetFromJsonAsync<ContribStatusResponse>("/api/catalogue/contrib/status", Ct))!.VotesOpen);
    }

    [Fact]
    public async Task Recherche_DeezerIndisponible_503()
    {
        var (_, client) = await NewPlayerAsync(contributor: true);
        _app.Deezer.Intercept = (_, _) => Task.FromResult<HttpResponseMessage?>(new HttpResponseMessage(HttpStatusCode.InternalServerError));

        var response = await client.GetAsync("/api/catalogue/contrib/search?q=abcd", Ct);

        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        Assert.Equal("catalogue.deezer_unavailable", await CodeOfAsync(response));
    }

    [Fact]
    public async Task Proposer_UnMorceauNeuf_ArriveAuSasDejaLu_AvecSonHistorique()
    {
        var (playerId, client) = await NewPlayerAsync(contributor: true);

        var response = await ProposeAsync(client, 101);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.True((await response.Content.ReadFromJsonAsync<ProposalReceipt>(Ct))!.Received);
        Assert.Equal(1L, await _app.Api.ScalarAsync<long>(
            "SELECT count(*) FROM catalogue.candidates WHERE deezer_track_id = 101 AND source = 2 AND status = 1 AND preview_status = 1"));
        Assert.Equal(1L, await _app.Api.ScalarAsync<long>(
            $"SELECT count(*) FROM catalogue.candidate_proposals p JOIN catalogue.candidates c ON c.id = p.candidate_id " +
            $"WHERE p.player_id = '{playerId}' AND p.deezer_track_id = 101 AND p.artist = 'E2E Artist' AND p.title = 'E2E Track 101' AND p.outcome = 0"));
        Assert.Equal(0L, await _app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.tracks"));
    }

    [Fact]
    public async Task Piege54_LaReponseEstLaMemeQueLeMorceauSoitNeuf_AuPool_EcarteOuSansExtrait()
    {
        var (_, other) = await NewPlayerAsync(contributor: true);
        var (_, client) = await NewPlayerAsync(contributor: true);
        await _app.AddAsync(201);
        await ProposeAsync(other, 202);
        var dismissed = await _app.Api.ScalarAsync<int>("SELECT id FROM catalogue.candidates WHERE deezer_track_id = 202");
        await _app.Admin().PutAsJsonAsync("/api/admin/catalogue/candidates/dismissed", new DismissCandidates([dismissed], true), Ct);

        var bodies = new List<string>();
        foreach (var id in new long[] { 203, 201, 202, NoPreview })
        {
            var response = await ProposeAsync(client, id);
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            bodies.Add(await response.Content.ReadAsStringAsync(Ct));
        }

        Assert.Single(bodies.Distinct());
        // Seul le morceau neuf a laissé une trace : au pool, écarté et sans extrait, rien (ni candidat, ni ligne d'historique).
        Assert.Equal(1L, await _app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.candidate_proposals WHERE deezer_track_id = 203"));
        Assert.Equal(0L, await _app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.candidate_proposals WHERE deezer_track_id IN (201, " + NoPreview + ")"));
        Assert.Equal(1L, await _app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.candidate_proposals WHERE deezer_track_id = 202"));
        Assert.Equal(0L, await _app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.candidates WHERE deezer_track_id IN (201, " + NoPreview + ")"));
    }

    [Fact]
    public async Task Proposer_DeuxFoisLeMemeMorceau_UneSeuleLigne()
    {
        var (_, client) = await NewPlayerAsync(contributor: true);

        Assert.Equal(HttpStatusCode.OK, (await ProposeAsync(client, 101)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await ProposeAsync(client, 101)).StatusCode);

        Assert.Equal(1L, await ProposalsAsync());
        Assert.Equal(1L, await CandidatesAsync());
    }

    [Fact]
    public async Task Proposer_LeMemeMorceauParDeuxContributeurs_UnCandidat_DeuxPropositions()
    {
        var (_, alice) = await NewPlayerAsync(contributor: true);
        var (_, bob) = await NewPlayerAsync(contributor: true);

        await ProposeAsync(alice, 101);
        await ProposeAsync(bob, 101);

        Assert.Equal(1L, await CandidatesAsync());
        Assert.Equal(2L, await ProposalsAsync());
        Assert.Equal(1L, await _app.Api.ScalarAsync<long>("SELECT count(DISTINCT candidate_id) FROM catalogue.candidate_proposals"));
    }

    [Fact]
    public async Task Decision_EcarterPuisRemettre_SuitSurLesPropositions_EtAjouterLesMarqueAjoutees()
    {
        var (_, alice) = await NewPlayerAsync(contributor: true);
        var (_, bob) = await NewPlayerAsync(contributor: true);
        await ProposeAsync(alice, 101);
        await ProposeAsync(bob, 101);
        await ProposeAsync(alice, 102);
        var first = await _app.Api.ScalarAsync<int>("SELECT id FROM catalogue.candidates WHERE deezer_track_id = 101");
        var second = await _app.Api.ScalarAsync<int>("SELECT id FROM catalogue.candidates WHERE deezer_track_id = 102");

        await _app.Admin().PutAsJsonAsync("/api/admin/catalogue/candidates/dismissed", new DismissCandidates([first], true), Ct);
        Assert.Equal(2L, await _app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.candidate_proposals WHERE deezer_track_id = 101 AND outcome = 2 AND decided_at IS NOT NULL"));

        await _app.Admin().PutAsJsonAsync("/api/admin/catalogue/candidates/dismissed", new DismissCandidates([first], false), Ct);
        Assert.Equal(2L, await _app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.candidate_proposals WHERE deezer_track_id = 101 AND outcome = 0 AND decided_at IS NULL"));

        (await _app.Admin().PostAsJsonAsync("/api/admin/catalogue/candidates/add", new AddCandidates([second]), Ct)).EnsureSuccessStatusCode();
        for (var i = 0; i < 100 && await _app.Api.ScalarAsync<long>($"SELECT count(*) FROM catalogue.candidates WHERE id = {second}") > 0; i++)
            await Task.Delay(100, Ct);

        Assert.Equal(1L, await _app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.tracks WHERE deezer_track_id = 102"));
        // L'historique survit au candidat supprimé, avec son nom et sa décision.
        Assert.Equal(1L, await _app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.candidate_proposals WHERE deezer_track_id = 102 AND outcome = 1 AND decided_at IS NOT NULL AND title = 'E2E Track 102'"));
    }

    [Fact]
    public async Task Proposer_QuandLeSasEstPlein_RestePoli_MaisNEnregistreRien()
    {
        await using var small = CatalogueApi.Create(await postgres.CreateDatabaseAsync(), new Dictionary<string, string>
        {
            ["Catalogue:Contributions:Enabled"] = "true",
            ["Catalogue:Contributions:MaxSasToTreat"] = "2",
        });
        _ = small.Api.Server;
        var id = Guid.NewGuid();
        await small.Api.ExecuteAsync($"INSERT INTO players.players (id, created_at) VALUES ('{id}', now())");
        await small.Api.ExecuteAsync($"INSERT INTO players.accounts (player_id, email, pseudo) VALUES ('{id}', 'x@example.com', 'xyz')");
        await small.Api.ExecuteAsync($"INSERT INTO players.account_permissions (player_id, key, granted_at) VALUES ('{id}', 'catalogue.contribute', now())");
        var client = small.Api.CreateClient(new TestUser(id, false));

        foreach (var deezerId in new long[] { 101, 102, 103 })
            Assert.Equal(HttpStatusCode.OK, (await ProposeAsync(client, deezerId)).StatusCode);

        Assert.Equal(2L, await small.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.candidates"));
        Assert.Equal(2L, await small.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.candidate_proposals"));
    }

    [Fact]
    public async Task Proposer_InterrupteurFerme_NEnregistreRien()
    {
        await using var closed = CatalogueApi.Create(await postgres.CreateDatabaseAsync());
        _ = closed.Api.Server;
        var id = Guid.NewGuid();
        await closed.Api.ExecuteAsync($"INSERT INTO players.players (id, created_at) VALUES ('{id}', now())");
        await closed.Api.ExecuteAsync($"INSERT INTO players.accounts (player_id, email, pseudo) VALUES ('{id}', 'x@example.com', 'xyz')");
        await closed.Api.ExecuteAsync($"INSERT INTO players.account_permissions (player_id, key, granted_at) VALUES ('{id}', 'catalogue.contribute', now())");

        var response = await ProposeAsync(closed.Api.CreateClient(new TestUser(id, false)), 101);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(0L, await closed.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.candidates"));
        Assert.Empty(closed.Deezer.Requests);
    }

    [Fact]
    public async Task Proposer_DeezerIndisponible_503_EtRienNEstEnregistre()
    {
        var (_, client) = await NewPlayerAsync(contributor: true);

        var response = await ProposeAsync(client, Quota);

        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        Assert.Equal("catalogue.deezer_unavailable", await CodeOfAsync(response));
        Assert.Equal(0L, await ProposalsAsync());
        Assert.Equal(0L, await CandidatesAsync());
    }

    [Fact]
    public async Task Proposer_UneAutreVersionDUnMorceauDuSas_EstIgnoree()
    {
        var (_, client) = await NewPlayerAsync(contributor: true);
        _app.Deezer.Intercept = (request, _) => Task.FromResult<HttpResponseMessage?>(
            request.RequestUri!.AbsolutePath is "/track/301" or "/track/302"
                ? new HttpResponseMessage(HttpStatusCode.OK)
                {
                    Content = new StringContent(
                        $$"""{"id":{{request.RequestUri.AbsolutePath[7..]}},"title":"Same Song {{(request.RequestUri.AbsolutePath.EndsWith('1') ? "" : "(Remastered 2011)")}}","preview":"http://localhost/p.mp3","rank":500000,"artist":{"name":"Same Artist"},"album":{"id":1},"release_date":"2015-06-01"}""",
                        System.Text.Encoding.UTF8, "application/json"),
                }
                : null);

        await ProposeAsync(client, 301);
        await ProposeAsync(client, 302);

        Assert.Equal(1L, await CandidatesAsync());
        Assert.Equal(1L, await ProposalsAsync());
    }

    [Fact]
    public async Task Droits_LExportEtLEffacementDuJoueur_CouvrentSesPropositions()
    {
        var (playerId, client) = await NewPlayerAsync(contributor: true);
        await ProposeAsync(client, 101);
        await using var scope = _app.Api.Services.CreateAsyncScope();
        var contributor = scope.ServiceProvider.GetServices<IPlayerDataContributor>().Single(c => c.Module == "catalogue");

        var export = Assert.IsType<CatalogueDataExport>(await contributor.ExportAsync(playerId, Ct));
        var proposal = Assert.Single(export.Proposals);
        Assert.Equal("E2E Track 101", proposal.Title);
        Assert.Equal("Pending", proposal.Outcome);

        Assert.Equal(1, await contributor.DeleteAsync(playerId, Ct));
        Assert.Equal(0L, await ProposalsAsync());
        // Le candidat du sas reste : il n'appartient pas au contributeur, l'admin le décide.
        Assert.Equal(1L, await CandidatesAsync());
    }
}
