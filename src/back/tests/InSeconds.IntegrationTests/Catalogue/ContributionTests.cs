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

    /// <summary>Fait répondre la recherche du faux Deezer par ces morceaux (avec un extrait), la lecture d'un morceau restant celle du faux.</summary>
    private void SearchReturns(params long[] ids) =>
        _app.Deezer.Intercept = (request, _) => Task.FromResult<HttpResponseMessage?>(
            request.RequestUri!.AbsolutePath.StartsWith("/search", StringComparison.Ordinal)
                ? new HttpResponseMessage(HttpStatusCode.OK)
                {
                    Content = new StringContent(
                        "{\"data\":[" + string.Join(",", ids.Select(id =>
                            $$$"""{"id":{{{id}}},"title":"E2E Track {{{id}}}","preview":"http://localhost/p.mp3","rank":500000,"artist":{"id":1,"name":"E2E Artist"},"album":{"id":1}}""")) + "]}",
                        System.Text.Encoding.UTF8, "application/json"),
                }
                : null);

    private static async Task<IReadOnlyList<ContribTrackResult>> SearchAsync(HttpClient client, string q) =>
        (await client.GetFromJsonAsync<List<ContribTrackResult>>($"/api/catalogue/contrib/search?q={q}", Ct))!;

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
    public async Task Piege54_LaReponseResteRecue_LaRechercheMarquePoolEtSas_EtUnMorceauEcarteRemonteAuSas()
    {
        var (_, other) = await NewPlayerAsync(contributor: true);
        var (playerId, client) = await NewPlayerAsync(contributor: true);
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

        // La réponse reste « reçu » dans tous les cas.
        Assert.Single(bodies.Distinct());
        // Neuf et écarté repris : une proposition en attente, rattachée à un candidat ; pool et sans extrait : une ligne « sans suite », sans candidat.
        Assert.Equal(4L, await _app.Api.ScalarAsync<long>($"SELECT count(*) FROM catalogue.candidate_proposals WHERE player_id = '{playerId}'"));
        Assert.Equal(2L, await _app.Api.ScalarAsync<long>($"SELECT count(*) FROM catalogue.candidate_proposals WHERE player_id = '{playerId}' AND deezer_track_id IN (203, 202) AND outcome = 0 AND candidate_id IS NOT NULL"));
        Assert.Equal(2L, await _app.Api.ScalarAsync<long>(
            $"SELECT count(*) FROM catalogue.candidate_proposals WHERE player_id = '{playerId}' AND deezer_track_id IN (201, {NoPreview}) AND outcome = 3 AND candidate_id IS NULL"));
        Assert.Equal(0L, await _app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.candidates WHERE deezer_track_id IN (201, " + NoPreview + ")"));
        // Le morceau écarté remonte au sas, et la proposition de l'autre contributeur repasse en attente.
        Assert.Equal(0L, await _app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.candidates WHERE deezer_track_id = 202 AND dismissed_at IS NOT NULL"));
        Assert.Equal(0L, await _app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.candidate_proposals WHERE deezer_track_id = 202 AND outcome <> 0"));

        SearchReturns(203, 201, 202, NoPreview);
        // La recherche dit ce qui est au pool ou au sas ; les envois qui n'ont rien donné n'ont pas de marque.
        var marked = await SearchAsync(client, "abc");
        Assert.Equal(4, marked.Count);
        Assert.True(marked.Single(t => t.DeezerTrackId == 203) is { AlreadyProposed: true, InSas: true, InCatalogue: false });
        Assert.True(marked.Single(t => t.DeezerTrackId == 202) is { AlreadyProposed: true, InSas: true, InCatalogue: false });
        Assert.True(marked.Single(t => t.DeezerTrackId == 201) is { AlreadyProposed: false, InSas: false, InCatalogue: true });
        Assert.True(marked.Single(t => t.DeezerTrackId == NoPreview) is { AlreadyProposed: false, InSas: false, InCatalogue: false });
        var list = await client.GetStringAsync("/api/catalogue/contrib/proposals", Ct);
        using var json = JsonDocument.Parse(list);
        Assert.Equal(4, json.RootElement.GetArrayLength());
        Assert.DoesNotContain("outcome", list, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("decided", list, StringComparison.OrdinalIgnoreCase);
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

        // Piège 54 : sas plein, un morceau déjà au pool ne laisse pas plus de ligne qu'un morceau neuf (sinon l'absence de marque dirait « connu »).
        await small.AddAsync(201);
        Assert.Equal(HttpStatusCode.OK, (await ProposeAsync(client, 201)).StatusCode);
        Assert.Equal(2L, await small.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.candidate_proposals"));
        Assert.Equal(0L, await small.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.candidate_proposals WHERE deezer_track_id IN (103, 201)"));
    }

    [Fact]
    public async Task Proposer_AuDessusDuPlafondParJoueur_RestePoli_NEnregistreRien_EtAnnulerLibereUnePlace()
    {
        await using var small = CatalogueApi.Create(await postgres.CreateDatabaseAsync(), new Dictionary<string, string>
        {
            ["Catalogue:Contributions:Enabled"] = "true",
            ["Catalogue:Contributions:MaxProposalsPerPlayer"] = "2",
        });
        _ = small.Api.Server;
        var id = Guid.NewGuid();
        await small.Api.ExecuteAsync($"INSERT INTO players.players (id, created_at) VALUES ('{id}', now())");
        await small.Api.ExecuteAsync($"INSERT INTO players.accounts (player_id, email, pseudo) VALUES ('{id}', 'x@example.com', 'xyz')");
        await small.Api.ExecuteAsync($"INSERT INTO players.account_permissions (player_id, key, granted_at) VALUES ('{id}', 'catalogue.contribute', now())");
        var client = small.Api.CreateClient(new TestUser(id, false));

        // Sans repère de temps : jamais de 429, la troisième est ignorée en silence.
        foreach (var deezerId in new long[] { 101, 102, 103 })
            Assert.Equal(HttpStatusCode.OK, (await ProposeAsync(client, deezerId)).StatusCode);
        Assert.Equal(2L, await small.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.candidate_proposals"));
        Assert.Equal(0L, await small.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.candidate_proposals WHERE deezer_track_id = 103"));

        // Annuler un envoi libère une place.
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync("/api/catalogue/contrib/proposals/101", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await ProposeAsync(client, 103)).StatusCode);
        Assert.Equal(1L, await small.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.candidate_proposals WHERE deezer_track_id = 103"));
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
        // L'autre version n'entre pas au sas, mais laisse sa ligne « sans suite ».
        Assert.Equal(2L, await ProposalsAsync());
        Assert.Equal(1L, await _app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.candidate_proposals WHERE outcome = 3"));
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
        Assert.Null(proposal.WithdrawnAt);
        // Jamais la décision de l'admin dans la copie (l'écran ne la montre pas non plus).
        Assert.DoesNotContain("outcome", System.Text.Json.JsonSerializer.Serialize(export), StringComparison.OrdinalIgnoreCase);

        Assert.Equal(1, await contributor.DeleteAsync(playerId, Ct));
        Assert.Equal(0L, await ProposalsAsync());
        // Le candidat du sas reste : il n'appartient pas au contributeur, l'admin le décide.
        Assert.Equal(1L, await CandidatesAsync());
    }

    [Fact]
    public async Task Envois_LaListeEtLAnnulation_AnnulerNeTouchePasAuSas_EtLeMorceauPeutEtreReenvoye()
    {
        var (playerId, alice) = await NewPlayerAsync(contributor: true);
        var (_, bob) = await NewPlayerAsync(contributor: true);
        await ProposeAsync(alice, 101);
        await ProposeAsync(bob, 101);
        await ProposeAsync(alice, 102);
        SearchReturns(101, 102);

        var before = (await alice.GetFromJsonAsync<List<ProposalItem>>("/api/catalogue/contrib/proposals", Ct))!;
        Assert.Equal([102L, 101L], before.Select(p => p.DeezerTrackId));

        var response = await alice.DeleteAsync("/api/catalogue/contrib/proposals/101", Ct);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var after = (await alice.GetFromJsonAsync<List<ProposalItem>>("/api/catalogue/contrib/proposals", Ct))!;
        Assert.Equal([102L], after.Select(p => p.DeezerTrackId));
        // La ligne reste (datée) pour l'admin ; le candidat et la proposition de Bob aussi.
        Assert.Equal(1L, await _app.Api.ScalarAsync<long>($"SELECT count(*) FROM catalogue.candidate_proposals WHERE player_id = '{playerId}' AND deezer_track_id = 101 AND withdrawn_at IS NOT NULL"));
        Assert.Equal(2L, await CandidatesAsync());
        Assert.False((await SearchAsync(alice, "abc")).Single(t => t.DeezerTrackId == 101).AlreadyProposed);
        Assert.True((await SearchAsync(bob, "abc")).Single(t => t.DeezerTrackId == 101).AlreadyProposed);

        // Annuler deux fois, ou annuler ce qu'on n'a jamais envoyé : toujours 204, sans effet.
        Assert.Equal(HttpStatusCode.NoContent, (await alice.DeleteAsync("/api/catalogue/contrib/proposals/101", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await alice.DeleteAsync("/api/catalogue/contrib/proposals/999", Ct)).StatusCode);

        // Reproposer : la même ligne repart comme neuve.
        Assert.Equal(HttpStatusCode.OK, (await ProposeAsync(alice, 101)).StatusCode);
        Assert.Equal(1L, await _app.Api.ScalarAsync<long>($"SELECT count(*) FROM catalogue.candidate_proposals WHERE player_id = '{playerId}' AND deezer_track_id = 101 AND withdrawn_at IS NULL AND outcome = 0"));
        Assert.Equal(3L, await ProposalsAsync());
    }

    [Fact]
    public async Task Envois_AnnulerUnEnvoiDecide_LaisseLaDecisionAAdmin_EtRienNApparaitPourLeJoueur()
    {
        var (_, client) = await NewPlayerAsync(contributor: true);
        await ProposeAsync(client, 101);
        var candidate = await _app.Api.ScalarAsync<int>("SELECT id FROM catalogue.candidates WHERE deezer_track_id = 101");
        await _app.Admin().PutAsJsonAsync("/api/admin/catalogue/candidates/dismissed", new DismissCandidates([candidate], true), Ct);

        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync("/api/catalogue/contrib/proposals/101", Ct)).StatusCode);

        Assert.Equal(1L, await _app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.candidate_proposals WHERE deezer_track_id = 101 AND outcome = 2 AND withdrawn_at IS NOT NULL"));
        Assert.Equal(1L, await CandidatesAsync());
    }

    [Fact]
    public async Task Envois_Reecouter_RendUnExtraitFrais_SeulementPourSesEnvois_SinonLeMemeNotFound()
    {
        var (_, client) = await NewPlayerAsync(contributor: true);
        await _app.AddAsync(201);
        await ProposeAsync(client, 101);
        await ProposeAsync(client, 201);

        var own = await client.GetAsync("/api/catalogue/contrib/proposals/101/preview", Ct);
        Assert.Equal(HttpStatusCode.OK, own.StatusCode);
        using var json = JsonDocument.Parse(await own.Content.ReadAsStringAsync(Ct));
        Assert.False(string.IsNullOrEmpty(json.RootElement.GetProperty("url").GetString()));

        // Un morceau jamais envoyé et un morceau du pool qu'il a envoyé (resté sans suite) ne se distinguent pas pour un autre joueur.
        var (_, other) = await NewPlayerAsync(contributor: true);
        var never = await other.GetAsync("/api/catalogue/contrib/proposals/101/preview", Ct);
        Assert.Equal(HttpStatusCode.NotFound, never.StatusCode);
        Assert.Equal("catalogue.candidate_not_found", await CodeOfAsync(never));
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/catalogue/contrib/proposals/201/preview", Ct)).StatusCode);
    }

    [Fact]
    public async Task Envois_SansIdentite_401_SansLeDroit_403()
    {
        var anonymous = _app.Api.CreateClient();
        var plain = (await NewPlayerAsync(contributor: false)).Client;

        foreach (var client in new[] { anonymous, plain })
        {
            var expected = client == anonymous ? HttpStatusCode.Unauthorized : HttpStatusCode.Forbidden;
            Assert.Equal(expected, (await client.GetAsync("/api/catalogue/contrib/proposals", Ct)).StatusCode);
            Assert.Equal(expected, (await client.DeleteAsync("/api/catalogue/contrib/proposals/101", Ct)).StatusCode);
            Assert.Equal(expected, (await client.GetAsync("/api/catalogue/contrib/proposals/101/preview", Ct)).StatusCode);
        }
    }

    [Fact]
    public async Task Envois_LaListeResteLisibleInterrupteurFerme()
    {
        await using var closed = CatalogueApi.Create(await postgres.CreateDatabaseAsync());
        _ = closed.Api.Server;
        var id = Guid.NewGuid();
        await closed.Api.ExecuteAsync($"INSERT INTO players.players (id, created_at) VALUES ('{id}', now())");
        await closed.Api.ExecuteAsync($"INSERT INTO players.accounts (player_id, email, pseudo) VALUES ('{id}', 'x@example.com', 'xyz')");
        await closed.Api.ExecuteAsync($"INSERT INTO players.account_permissions (player_id, key, granted_at) VALUES ('{id}', 'catalogue.contribute', now())");

        Assert.Equal("[]", await closed.Api.CreateClient(new TestUser(id, false)).GetStringAsync("/api/catalogue/contrib/proposals", Ct));
    }
}
