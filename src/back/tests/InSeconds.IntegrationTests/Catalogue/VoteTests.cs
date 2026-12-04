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
/// Le vote des contributeurs : l'admin soumet des candidats du sas, les contributeurs disent oui, non ou « je ne connais pas ». Un contributeur ne
/// voit jamais les voix des autres ni ce qui est au pool (piège 54) ; seul l'admin voit les totaux. Le faux Deezer rend « E2E Track N » pour
/// l'identifiant N.
/// </summary>
public class VoteTests(PostgresFixture postgres) : IAsyncLifetime
{
    private const string Candidates = "/api/admin/catalogue/candidates";
    private const string VoteSettings = "/api/admin/catalogue/votes/settings";
    private const string Votes = "/api/catalogue/contrib/votes";

    private CatalogueApi _app = null!;

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    public async ValueTask InitializeAsync()
    {
        _app = CatalogueApi.Create(await postgres.CreateDatabaseAsync(), new Dictionary<string, string>
        {
            ["Catalogue:Contributions:Enabled"] = "true",
            ["Catalogue:Votes:Enabled"] = "true",
            ["Catalogue:Votes:MaxOpen"] = "3",
        });
        _ = _app.Api.Server;
    }

    public async ValueTask DisposeAsync() => await _app.DisposeAsync();

    private async Task<(Guid Id, HttpClient Client)> NewPlayerAsync(bool contributor = true)
    {
        var id = Guid.NewGuid();
        await _app.Api.ExecuteAsync($"INSERT INTO players.players (id, created_at) VALUES ('{id}', now())");
        await _app.Api.ExecuteAsync($"INSERT INTO players.accounts (player_id, email, pseudo) VALUES ('{id}', '{id:N}@example.com', 'p{id.ToString()[..8]}')");
        if (contributor)
            await _app.Api.ExecuteAsync($"INSERT INTO players.account_permissions (player_id, key, granted_at) VALUES ('{id}', 'catalogue.contribute', now())");
        return (id, _app.Api.CreateClient(new TestUser(id, IsAdmin: false)));
    }

    /// <summary>Un candidat du sas déjà lu, déposé par une proposition ; rend son identifiant.</summary>
    private async Task<int> CandidateAsync(long deezerId)
    {
        var (_, proposer) = await NewPlayerAsync();
        var response = await proposer.PostAsJsonAsync("/api/catalogue/contrib/proposals", new ProposeTrack(deezerId), Ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await _app.Api.ScalarAsync<int>($"SELECT id FROM catalogue.candidates WHERE deezer_track_id = {deezerId}");
    }

    private async Task<SubmitCandidatesToVoteResult> SubmitAsync(bool open, params int[] ids)
    {
        var response = await _app.Admin().PutAsJsonAsync($"{Candidates}/vote", new SubmitCandidatesToVote(ids, open), Ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<SubmitCandidatesToVoteResult>(Ct))!;
    }

    private static Task<HttpResponseMessage> VoteAsync(HttpClient client, int candidateId, string choice) =>
        client.PutAsJsonAsync($"{Votes}/{candidateId}", new CastVote(choice), Ct);

    [Fact]
    public async Task LeVote_NeDependPasDeLInterrupteurDesPropositions()
    {
        var id = await CandidateAsync(101);
        await SubmitAsync(open: true, id);
        var (_, voter) = await NewPlayerAsync();

        var closed = await _app.Admin().PutAsJsonAsync("/api/admin/catalogue/contributions/settings", new UpdateContributionsSettings(false, 50), Ct);
        Assert.Equal(HttpStatusCode.OK, closed.StatusCode);

        var status = (await voter.GetFromJsonAsync<ContribStatusResponse>("/api/catalogue/contrib/status", Ct))!;
        Assert.False(status.ProposalsOpen);
        Assert.True(status.VotesOpen);
        Assert.Equal(id, Assert.Single(await ListAsync(voter)).CandidateId);
        Assert.Equal(1, (await voter.GetFromJsonAsync<VoteCountResponse>($"{Votes}/count", Ct))!.ToVote);
        Assert.Equal(204, (int)(await VoteAsync(voter, id, "yes")).StatusCode);
    }

    [Fact]
    public async Task Statut_DitQueLeVoteEstOuvert()
    {
        var (_, client) = await NewPlayerAsync();
        Assert.True((await client.GetFromJsonAsync<ContribStatusResponse>("/api/catalogue/contrib/status", Ct))!.VotesOpen);
    }

    private static async Task<List<VoteItem>> ListAsync(HttpClient client) =>
        (await client.GetFromJsonAsync<List<VoteItem>>(Votes, Ct))!;

    private async Task<CandidateItem?> AdminItemAsync(long deezerId) =>
        (await _app.Admin().GetFromJsonAsync<List<CandidateItem>>(Candidates, Ct))!.SingleOrDefault(c => c.DeezerTrackId == deezerId);

    private static async Task<string> CodeOfAsync(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<ProblemDetails>(Ct))!.Extensions["code"]!.ToString()!;

    private Task<long> CountAsync(string table) => _app.Api.ScalarAsync<long>($"SELECT count(*) FROM {table}");

    private async Task WaitForAsync(string sql)
    {
        for (var i = 0; i < 100 && await _app.Api.ScalarAsync<long>(sql) == 0; i++)
            await Task.Delay(100, Ct);
    }

    [Fact]
    public async Task SansIdentite_401_SansLeDroit_403_Partout()
    {
        var id = await CandidateAsync(101);
        await SubmitAsync(open: true, id);
        var anonymous = _app.Api.CreateClient();
        var plain = (await NewPlayerAsync(contributor: false)).Client;

        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync(Votes, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync($"{Votes}/count", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await VoteAsync(anonymous, id, "yes")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync($"{Votes}/{id}/preview", Ct)).StatusCode);
        foreach (var response in new[]
        {
            await plain.GetAsync(Votes, Ct), await plain.GetAsync($"{Votes}/count", Ct), await VoteAsync(plain, id, "yes"), await plain.GetAsync($"{Votes}/{id}/preview", Ct),
        })
        {
            Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
            Assert.Equal("catalogue.not_contributor", await CodeOfAsync(response));
        }

        Assert.Equal(0L, await CountAsync("catalogue.candidate_votes"));
    }

    [Fact]
    public async Task LesRoutesAdmin_SontRefuseesAuxContributeurs()
    {
        var (_, contributor) = await NewPlayerAsync();

        Assert.Equal(HttpStatusCode.Forbidden, (await contributor.GetAsync(VoteSettings, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await contributor.PutAsJsonAsync(VoteSettings, new UpdateVotesSettings(true, 5, 3), Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await contributor.PutAsJsonAsync($"{Candidates}/vote", new SubmitCandidatesToVote([1], true), Ct)).StatusCode);
    }

    [Fact]
    public async Task Soumettre_PuisRetirer_LeContributeurVoitLeMorceauPuisPlusRien_SesVoixRestent()
    {
        var id = await CandidateAsync(101);
        var (_, voter) = await NewPlayerAsync();
        Assert.Empty(await ListAsync(voter));

        Assert.Equal(new SubmitCandidatesToVoteResult(1, 0), await SubmitAsync(open: true, id));

        var item = Assert.Single(await ListAsync(voter));
        Assert.Equal(new VoteItem(id, "E2E Artist", "E2E Track 101", 2015, null), item);
        Assert.True((await AdminItemAsync(101))!.InVote);
        Assert.Equal(204, (int)(await VoteAsync(voter, id, "yes")).StatusCode);

        Assert.Equal(new SubmitCandidatesToVoteResult(1, 0), await SubmitAsync(open: false, id));
        Assert.Empty(await ListAsync(voter));
        Assert.False((await AdminItemAsync(101))!.InVote);
        Assert.Equal(1L, await CountAsync("catalogue.candidate_votes"));
        // Une remise au vote retrouve la voix.
        await SubmitAsync(open: true, id);
        Assert.Equal("yes", Assert.Single(await ListAsync(voter)).MyChoice);
        // Soumettre deux fois ou retirer ce qui n'y est pas ne change rien.
        Assert.Equal(new SubmitCandidatesToVoteResult(0, 1), await SubmitAsync(open: true, id));
    }

    [Fact]
    public async Task Soumettre_IgnoreLesCandidatsEcartesPasLusOuInconnus_EtRespecteLePlafond()
    {
        var dismissed = await CandidateAsync(201);
        await _app.Admin().PutAsJsonAsync($"{Candidates}/dismissed", new DismissCandidates([dismissed], true), Ct);
        await _app.Api.ExecuteAsync("INSERT INTO catalogue.candidates (id, deezer_track_id, status, preview_status, source, created_at) VALUES (9001, 9001, 0, 0, 0, now())");
        var ready = new List<int>();
        foreach (var deezerId in new long[] { 301, 302, 303, 304 })
            ready.Add(await CandidateAsync(deezerId));

        var result = await SubmitAsync(open: true, [dismissed, 9001, 424242, .. ready]);

        // Trois places (MaxOpen) : les trois premiers candidats lus de la demande, dans l'ordre demandé.
        Assert.Equal(new SubmitCandidatesToVoteResult(3, 4), result);
        Assert.Equal(3L, await CountAsync("catalogue.candidates WHERE vote_opened_at IS NOT NULL"));
        Assert.False((await AdminItemAsync(304))!.InVote);
        var settings = (await _app.Admin().GetFromJsonAsync<VotesSettingsResponse>(VoteSettings, Ct))!;
        Assert.Equal(new VotesSettingsResponse(true, 3, 3, 3), settings);
    }

    [Fact]
    public async Task FicheContributeur_MontreLesVotesDonnes_ALAdminSeulement_ARienPourUnCompteSansVote()
    {
        var (voter, voterClient) = await NewPlayerAsync();
        var (quiet, quietClient) = await NewPlayerAsync();
        var first = await CandidateAsync(601);
        var second = await CandidateAsync(602);
        await SubmitAsync(open: true, first, second);
        Assert.Equal(HttpStatusCode.NoContent, (await VoteAsync(voterClient, first, "yes")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await VoteAsync(voterClient, second, "unknown")).StatusCode);
        await WaitForAsync("SELECT count(*) FROM catalogue.candidate_vote_history");

        var sheet = (await _app.Admin().GetFromJsonAsync<ContributorResponse>($"/api/admin/catalogue/contributors/{voter}", Ct))!;
        var none = (await _app.Admin().GetFromJsonAsync<ContributorResponse>($"/api/admin/catalogue/contributors/{quiet}", Ct))!;

        Assert.Equal(2, sheet.Voted);
        Assert.Equal(new[] { 601L, 602L }, sheet.RecentVotes.Select(v => v.DeezerTrackId).Order().ToArray());
        Assert.Equal("yes", sheet.RecentVotes.Single(v => v.DeezerTrackId == 601).Choice);
        Assert.Equal("unknown", sheet.RecentVotes.Single(v => v.DeezerTrackId == 602).Choice);
        Assert.Equal(0, none.Voted);
        Assert.Empty(none.RecentVotes);
        Assert.Equal(HttpStatusCode.Forbidden, (await quietClient.GetAsync($"/api/admin/catalogue/contributors/{voter}", Ct)).StatusCode);
    }

    private const long NoPreview = 9_000_000_001;
    private const long NotFound = 8_000_000_001;

    private Task<HttpResponseMessage> SendToVoteAsync(long deezerId, HttpClient? client = null) =>
        (client ?? _app.Admin()).PostAsJsonAsync($"{Candidates}/send-to-vote", new SendTrackToVote(deezerId), Ct);

    [Fact]
    public async Task EnvoyerAuVote_UnMorceauDeezerNeuf_EntreAuSasEnOrigineManuelle_EtLeContributeurLeVoit()
    {
        var (_, contributor) = await NewPlayerAsync();

        var response = await SendToVoteAsync(501);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.True((await response.Content.ReadFromJsonAsync<SendTrackToVoteResult>(Ct))!.Created);
        Assert.Equal(1L, await CountAsync("catalogue.candidates WHERE deezer_track_id = 501 AND vote_opened_at IS NOT NULL AND source = 0"));
        Assert.Equal(0L, await CountAsync("catalogue.tracks"));
        Assert.True((await AdminItemAsync(501))!.InVote);
        Assert.Single(await ListAsync(contributor));
    }

    [Fact]
    public async Task EnvoyerAuVote_UnCandidatDuSas_OuEcarte_OuDejaAuVote_Marche_SansDoublon()
    {
        var existing = await CandidateAsync(502);
        var dismissed = await CandidateAsync(503);
        await _app.Admin().PutAsJsonAsync($"{Candidates}/dismissed", new DismissCandidates([dismissed], true), Ct);

        var first = await SendToVoteAsync(502);
        var again = await SendToVoteAsync(502);
        var restored = await SendToVoteAsync(503);

        foreach (var response in new[] { first, again, restored })
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.False((await first.Content.ReadFromJsonAsync<SendTrackToVoteResult>(Ct))!.Created);
        Assert.Equal(2L, await CountAsync("catalogue.candidates WHERE vote_opened_at IS NOT NULL AND dismissed_at IS NULL"));
        Assert.Equal(1L, await CountAsync("catalogue.candidates WHERE deezer_track_id = 502"));
        Assert.Equal(existing, await _app.Api.ScalarAsync<int>("SELECT id FROM catalogue.candidates WHERE deezer_track_id = 502"));
    }

    [Fact]
    public async Task EnvoyerAuVote_Refus_DejaAuPool409_Plafond409_SansExtrait422_Inconnu422_ContributeurOuAnonyme()
    {
        await _app.AddAsync(504);
        foreach (var deezerId in new long[] { 511, 512, 513 })
            await SendToVoteAsync(deezerId);

        await CatalogueApi.AssertProblemAsync(await SendToVoteAsync(504), HttpStatusCode.Conflict, "catalogue.duplicate_deezer_id");
        await CatalogueApi.AssertProblemAsync(await SendToVoteAsync(514), HttpStatusCode.Conflict, "catalogue.vote_cap_reached");
        await CatalogueApi.AssertProblemAsync(await SendToVoteAsync(NoPreview), HttpStatusCode.UnprocessableEntity, "catalogue.candidate_preview_missing");
        await CatalogueApi.AssertProblemAsync(await SendToVoteAsync(NotFound), HttpStatusCode.UnprocessableEntity, "catalogue.not_found_on_deezer");
        Assert.Equal(HttpStatusCode.Forbidden, (await SendToVoteAsync(515, (await NewPlayerAsync()).Client)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await SendToVoteAsync(515, _app.Api.CreateClient())).StatusCode);
        Assert.Equal(3L, await CountAsync("catalogue.candidates"));
    }

    [Fact]
    public async Task Voter_RemplaceLaVoix_SansLaDoubler_EtLaMemeVoixRedonneeNeChangeRien()
    {
        var id = await CandidateAsync(101);
        await SubmitAsync(open: true, id);
        var (playerId, voter) = await NewPlayerAsync();

        Assert.Equal(HttpStatusCode.NoContent, (await VoteAsync(voter, id, "yes")).StatusCode);
        _app.Time.Advance(TimeSpan.FromMinutes(5));
        Assert.Equal(HttpStatusCode.NoContent, (await VoteAsync(voter, id, "yes")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await VoteAsync(voter, id, "no")).StatusCode);

        Assert.Equal(1L, await CountAsync($"catalogue.candidate_votes WHERE player_id = '{playerId}' AND candidate_id = {id} AND choice = 1"));
        Assert.Equal(1L, await CountAsync($"catalogue.candidate_vote_history WHERE player_id = '{playerId}' AND deezer_track_id = 101 AND choice = 1 AND outcome = 0"));
        Assert.Equal("no", Assert.Single(await ListAsync(voter)).MyChoice);
        Assert.Equal(0, (await voter.GetFromJsonAsync<VoteCountResponse>($"{Votes}/count", Ct))!.ToVote);
    }

    [Fact]
    public async Task Voter_ChoixInconnu_400()
    {
        var id = await CandidateAsync(101);
        await SubmitAsync(open: true, id);
        var (_, voter) = await NewPlayerAsync();

        var response = await VoteAsync(voter, id, "maybe");

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(0L, await CountAsync("catalogue.candidate_votes"));
    }

    [Fact]
    public async Task Voter_DeuxFoisEnMemeTemps_LeMemeCompte_AUneSeuleVoix_SansErreur()
    {
        var id = await CandidateAsync(101);
        await SubmitAsync(open: true, id);
        var (playerId, voter) = await NewPlayerAsync();

        var responses = await Task.WhenAll(Enumerable.Range(0, 8).Select(i => VoteAsync(voter, id, i % 3 == 0 ? "yes" : i % 3 == 1 ? "no" : "unknown")));

        Assert.All(responses, r => Assert.Equal(HttpStatusCode.NoContent, r.StatusCode));
        Assert.Equal(1L, await CountAsync($"catalogue.candidate_votes WHERE player_id = '{playerId}'"));
        Assert.Equal(1L, await CountAsync($"catalogue.candidate_vote_history WHERE player_id = '{playerId}'"));
        // La voix de la liste et celle de l'historique sont la même (la dernière écrite).
        Assert.Equal(await _app.Api.ScalarAsync<short>($"SELECT choice FROM catalogue.candidate_votes WHERE player_id = '{playerId}'"),
            await _app.Api.ScalarAsync<short>($"SELECT choice FROM catalogue.candidate_vote_history WHERE player_id = '{playerId}'"));
    }

    [Fact]
    public async Task Piege54_UnMorceauQuiNEstPasAuVote_RepondUn404Identique_QuelleQuEnSoitLaRaison()
    {
        var notSubmitted = await CandidateAsync(101);
        var dismissed = await CandidateAsync(102);
        var withdrawn = await CandidateAsync(103);
        var inPool = await CandidateAsync(104);
        await SubmitAsync(open: true, dismissed, withdrawn, inPool);
        await _app.Admin().PutAsJsonAsync($"{Candidates}/dismissed", new DismissCandidates([dismissed], true), Ct);
        await SubmitAsync(open: false, withdrawn);
        // Déjà au pool (ajouté à la main) alors que le candidat attend encore au sas.
        await _app.AddAsync(104);
        var (_, voter) = await NewPlayerAsync();

        var codes = new List<string>();
        foreach (var id in new[] { notSubmitted, dismissed, withdrawn, inPool, 424242 })
        {
            var vote = await VoteAsync(voter, id, "yes");
            Assert.Equal(HttpStatusCode.NotFound, vote.StatusCode);
            codes.Add(await CodeOfAsync(vote));
            var preview = await voter.GetAsync($"{Votes}/{id}/preview", Ct);
            Assert.Equal(HttpStatusCode.NotFound, preview.StatusCode);
            codes.Add(await CodeOfAsync(preview));
        }

        Assert.All(codes, c => Assert.Equal("catalogue.candidate_not_found", c));
        Assert.Empty(await ListAsync(voter));
        Assert.Equal(0, (await voter.GetFromJsonAsync<VoteCountResponse>($"{Votes}/count", Ct))!.ToVote);
        Assert.Equal(0L, await CountAsync("catalogue.candidate_votes"));
    }

    [Fact]
    public async Task InterrupteurFerme_ListeVide_VoixRefusee_PuisRouvertAvecLesVoixIntactes()
    {
        var id = await CandidateAsync(101);
        await SubmitAsync(open: true, id);
        var (_, voter) = await NewPlayerAsync();
        await VoteAsync(voter, id, "yes");

        Assert.Equal(HttpStatusCode.OK, (await _app.Admin().PutAsJsonAsync(VoteSettings, new UpdateVotesSettings(false, 3, 3), Ct)).StatusCode);

        Assert.Empty(await ListAsync(voter));
        Assert.Equal(0, (await voter.GetFromJsonAsync<VoteCountResponse>($"{Votes}/count", Ct))!.ToVote);
        Assert.Equal(HttpStatusCode.NotFound, (await VoteAsync(voter, id, "no")).StatusCode);
        await _app.Admin().PutAsJsonAsync(VoteSettings, new UpdateVotesSettings(true, 3, 3), Ct);
        Assert.Equal("yes", Assert.Single(await ListAsync(voter)).MyChoice);
    }

    [Fact]
    public async Task ReglagesDuVote_BornesValidees_EtPrisEnCompteToutDeSuite()
    {
        foreach (var bad in new[] { new UpdateVotesSettings(true, 0, 3), new UpdateVotesSettings(true, 201, 3), new UpdateVotesSettings(true, 5, 0), new UpdateVotesSettings(true, 5, 51) })
            Assert.Equal(HttpStatusCode.BadRequest, (await _app.Admin().PutAsJsonAsync(VoteSettings, bad, Ct)).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await _app.Admin().PutAsJsonAsync(VoteSettings, new UpdateVotesSettings(true, 7, 2), Ct)).StatusCode);

        Assert.Equal(new VotesSettingsResponse(true, 7, 2, 0), await _app.Admin().GetFromJsonAsync<VotesSettingsResponse>(VoteSettings, Ct));
    }

    [Fact]
    public async Task Piege54_LeContributeurNeVoitJamaisLesVoixDesAutres_LAdminVoitLesTotaux()
    {
        var id = await CandidateAsync(101);
        await SubmitAsync(open: true, id);
        var voters = new List<HttpClient>();
        foreach (var choice in new[] { "yes", "no", "unknown" })
        {
            var (_, client) = await NewPlayerAsync();
            voters.Add(client);
            if (choice != "unknown")
                await VoteAsync(client, id, choice);
        }

        // Deux voix, minimum de trois : les totaux sont là, le résultat pas encore montré.
        var two = (await AdminItemAsync(101))!;
        Assert.Equal((1, 1, 0, false), (two.VotesYes, two.VotesNo, two.VotesUnknown, two.VoteResultReady));
        await VoteAsync(voters[2], id, "unknown");
        var three = (await AdminItemAsync(101))!;
        Assert.Equal((1, 1, 1, true), (three.VotesYes, three.VotesNo, three.VotesUnknown, three.VoteResultReady));

        // Ce que le contributeur reçoit : le morceau et sa propre voix, aucun compteur ni pseudo.
        foreach (var url in new[] { Votes, $"{Votes}/count" })
        {
            var text = await voters[0].GetStringAsync(url, Ct);
            using var json = JsonDocument.Parse(text);
            var names = (json.RootElement.ValueKind == JsonValueKind.Array ? json.RootElement[0] : json.RootElement).EnumerateObject().Select(p => p.Name).Order().ToList();
            Assert.DoesNotContain(names, n => n.Contains("votes", StringComparison.OrdinalIgnoreCase) || n.Contains("pseudo", StringComparison.OrdinalIgnoreCase)
                || n.Contains("total", StringComparison.OrdinalIgnoreCase) || n.Contains("cover", StringComparison.OrdinalIgnoreCase));
        }

        Assert.Equal("yes", Assert.Single(await ListAsync(voters[0])).MyChoice);
        Assert.Equal("no", Assert.Single(await ListAsync(voters[1])).MyChoice);
    }

    [Fact]
    public async Task Compteur_CompteLesMorceauxPasEncoreVotes()
    {
        var first = await CandidateAsync(101);
        var second = await CandidateAsync(102);
        await SubmitAsync(open: true, first, second);
        var (_, voter) = await NewPlayerAsync();
        Assert.Equal(2, (await voter.GetFromJsonAsync<VoteCountResponse>($"{Votes}/count", Ct))!.ToVote);

        await VoteAsync(voter, first, "unknown");

        Assert.Equal(1, (await voter.GetFromJsonAsync<VoteCountResponse>($"{Votes}/count", Ct))!.ToVote);
        Assert.Equal(2, (await ListAsync(voter)).Count);
    }

    [Fact]
    public async Task Ecoute_RendUneAdresseNeuve_PourUnMorceauAuVote()
    {
        var id = await CandidateAsync(101);
        await SubmitAsync(open: true, id);
        var (_, voter) = await NewPlayerAsync();

        var response = await voter.GetAsync($"{Votes}/{id}/preview", Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.False(string.IsNullOrEmpty((await response.Content.ReadFromJsonAsync<CandidatePreview>(Ct))!.Url));
    }

    [Fact]
    public async Task Decision_EcarterEtRemettre_SeReporteSurLHistoriqueDesVotes_EtRetireLeMorceauDuVote()
    {
        var id = await CandidateAsync(101);
        await SubmitAsync(open: true, id);
        var (playerId, voter) = await NewPlayerAsync();
        await VoteAsync(voter, id, "yes");

        await _app.Admin().PutAsJsonAsync($"{Candidates}/dismissed", new DismissCandidates([id], true), Ct);

        Assert.Equal(1L, await CountAsync($"catalogue.candidate_vote_history WHERE player_id = '{playerId}' AND outcome = 2 AND decided_at IS NOT NULL"));
        Assert.False((await AdminItemAsync(101))!.InVote);
        Assert.Empty(await ListAsync(voter));

        await _app.Admin().PutAsJsonAsync($"{Candidates}/dismissed", new DismissCandidates([id], false), Ct);

        Assert.Equal(1L, await CountAsync($"catalogue.candidate_vote_history WHERE player_id = '{playerId}' AND outcome = 0 AND decided_at IS NULL"));
        // Remis dans le sas, pas remis au vote : l'admin le soumet de nouveau, la voix est retrouvée.
        Assert.Empty(await ListAsync(voter));
        await SubmitAsync(open: true, id);
        Assert.Equal("yes", Assert.Single(await ListAsync(voter)).MyChoice);
    }

    [Fact]
    public async Task Decision_AjouterAuPool_GardeLHistoriqueDesVotes_EtSupprimeLesVoixDuSas()
    {
        var id = await CandidateAsync(101);
        await SubmitAsync(open: true, id);
        var (playerId, voter) = await NewPlayerAsync();
        await VoteAsync(voter, id, "no");

        var response = await _app.Admin().PostAsJsonAsync($"{Candidates}/add", new AddCandidates([id]), Ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        await WaitForAsync("SELECT count(*) FROM catalogue.tracks WHERE deezer_track_id = 101");

        Assert.Equal(0L, await CountAsync("catalogue.candidate_votes"));
        Assert.Equal(1L, await CountAsync($"catalogue.candidate_vote_history WHERE player_id = '{playerId}' AND deezer_track_id = 101 AND choice = 1 AND outcome = 1"));
        Assert.Empty(await ListAsync(voter));
    }

    [Fact]
    public async Task Droits_LExportEtLEffacementDuJoueur_CouvrentSesVotes()
    {
        var id = await CandidateAsync(101);
        await SubmitAsync(open: true, id);
        var (playerId, voter) = await NewPlayerAsync();
        await VoteAsync(voter, id, "unknown");
        await using var scope = _app.Api.Services.CreateAsyncScope();
        var contributor = scope.ServiceProvider.GetServices<IPlayerDataContributor>().Single(c => c.Module == "catalogue");

        var export = Assert.IsType<CatalogueDataExport>(await contributor.ExportAsync(playerId, Ct));
        var vote = Assert.Single(export.Votes);
        Assert.Equal(("E2E Artist", "E2E Track 101", "DoesNotKnow", "Pending"), (vote.Artist, vote.Title, vote.Choice, vote.Outcome));

        Assert.Equal(2, await contributor.DeleteAsync(playerId, Ct));
        Assert.Equal(0L, await CountAsync("catalogue.candidate_votes"));
        Assert.Equal(0L, await CountAsync("catalogue.candidate_vote_history"));
        // Le candidat reste : il n'appartient pas au votant.
        Assert.Equal(1L, await CountAsync("catalogue.candidates"));
    }
}
