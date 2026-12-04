using System.Net;
using System.Net.Http.Json;
using InSeconds.Api.Modules.Catalogue.Application;

namespace InSeconds.IntegrationTests.Catalogue;

/// <summary>
/// Ce que l'admin voit des contributeurs : qui a proposé un candidat du sas, la fiche d'un compte, les réglages. Les décisions (« Ajouter »,
/// « Écarter », « Remettre ») se reportent sur les propositions dans la même transaction (<see cref="ContributionTests"/> les couvre côté joueur).
/// </summary>
public class ContributionAdminTests(PostgresFixture postgres) : IAsyncLifetime
{
    private const string Settings = "/api/admin/catalogue/contributions/settings";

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

    private async Task<(Guid Id, string Pseudo, HttpClient Client)> NewContributorAsync()
    {
        var id = Guid.NewGuid();
        var pseudo = $"p{id.ToString()[..8]}";
        await _app.Api.ExecuteAsync($"INSERT INTO players.players (id, created_at) VALUES ('{id}', now())");
        await _app.Api.ExecuteAsync($"INSERT INTO players.accounts (player_id, email, pseudo) VALUES ('{id}', '{id:N}@example.com', '{pseudo}')");
        await _app.Api.ExecuteAsync($"INSERT INTO players.account_permissions (player_id, key, granted_at) VALUES ('{id}', 'catalogue.contribute', now())");
        return (id, pseudo, _app.Api.CreateClient(new TestUser(id, IsAdmin: false)));
    }

    private static async Task ProposeAsync(HttpClient client, long deezerId)
    {
        var response = await client.PostAsJsonAsync("/api/catalogue/contrib/proposals", new ProposeTrack(deezerId), Ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    private async Task<CandidateItem> CandidateAsync(long deezerId) =>
        (await _app.Admin().GetFromJsonAsync<List<CandidateItem>>("/api/admin/catalogue/candidates", Ct))!.Single(c => c.DeezerTrackId == deezerId);

    private async Task<ContributorResponse> ContributorAsync(Guid playerId) =>
        (await _app.Admin().GetFromJsonAsync<ContributorResponse>($"/api/admin/catalogue/contributors/{playerId}", Ct))!;

    [Fact]
    public async Task Sas_UnCandidatProposeMontreLeNombreEtLePseudoDuPremierProposant()
    {
        var first = await NewContributorAsync();
        var second = await NewContributorAsync();
        await ProposeAsync(first.Client, 101);
        _app.Time.Advance(TimeSpan.FromHours(1));
        await ProposeAsync(second.Client, 101);

        var candidate = await CandidateAsync(101);

        Assert.Equal("contributor", candidate.Source);
        Assert.Equal(2, candidate.ProposalCount);
        Assert.Equal(first.Pseudo, candidate.ProposedBy);
    }

    [Fact]
    public async Task Sas_UnCandidatDUneAutreOrigine_NaPasDeProposant()
    {
        await _app.Api.ExecuteAsync(
            "INSERT INTO catalogue.candidates (id, deezer_track_id, status, preview_status, source, created_at) VALUES (nextval('catalogue.candidates_hilo'), 555, 0, 0, 0, now())");

        var candidate = await CandidateAsync(555);

        Assert.Equal(0, candidate.ProposalCount);
        Assert.Null(candidate.ProposedBy);
    }

    [Fact]
    public async Task Sas_ApresEffacementDuPremierProposant_LeSuivantPrendSaPlace()
    {
        var first = await NewContributorAsync();
        var second = await NewContributorAsync();
        await ProposeAsync(first.Client, 102);
        _app.Time.Advance(TimeSpan.FromHours(1));
        await ProposeAsync(second.Client, 102);

        // L'effacement d'un compte supprime ses propositions (piège 48) : il ne reste que l'autre.
        await _app.Api.ExecuteAsync($"DELETE FROM catalogue.candidate_proposals WHERE player_id = '{first.Id}'");

        var candidate = await CandidateAsync(102);
        Assert.Equal(1, candidate.ProposalCount);
        Assert.Equal(second.Pseudo, candidate.ProposedBy);
    }

    [Fact]
    public async Task Fiche_CompteLesPropositionsParIssue_LesPlusRecentesDAbord()
    {
        var contributor = await NewContributorAsync();
        await ProposeAsync(contributor.Client, 111);
        _app.Time.Advance(TimeSpan.FromMinutes(5));
        await ProposeAsync(contributor.Client, 112);
        _app.Time.Advance(TimeSpan.FromMinutes(5));
        await ProposeAsync(contributor.Client, 113);
        var toDismiss = await _app.Api.ScalarAsync<int>("SELECT id FROM catalogue.candidates WHERE deezer_track_id = 112");
        await _app.Admin().PutAsJsonAsync("/api/admin/catalogue/candidates/dismissed", new DismissCandidates([toDismiss], true), Ct);

        var sheet = await ContributorAsync(contributor.Id);

        Assert.Equal(contributor.Pseudo, sheet.Pseudo);
        Assert.Equal((3, 2, 0, 1), (sheet.Proposed, sheet.Pending, sheet.Added, sheet.Dismissed));
        Assert.Equal([113L, 112L, 111L], sheet.Recent.Select(p => p.DeezerTrackId));
        Assert.Equal(["pending", "dismissed", "pending"], sheet.Recent.Select(p => p.Outcome));
        Assert.NotNull(sheet.Recent[1].DecidedAt);
        Assert.Null(sheet.Recent[0].DecidedAt);
    }

    [Fact]
    public async Task Fiche_UnCompteSansProposition_OuInconnu_EstUneFicheAZero()
    {
        var unknown = await ContributorAsync(Guid.NewGuid());

        Assert.Null(unknown.Pseudo);
        Assert.Equal((0, 0, 0, 0), (unknown.Proposed, unknown.Pending, unknown.Added, unknown.Dismissed));
        Assert.Empty(unknown.Recent);
    }

    [Fact]
    public async Task Routes_ReserveesALAdmin_401SansIdentite_403ALUnContributeur()
    {
        var contributor = await NewContributorAsync();
        var anonymous = _app.Api.CreateClient();
        var urls = new[] { Settings, $"/api/admin/catalogue/contributors/{contributor.Id}" };

        foreach (var url in urls)
        {
            Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync(url, Ct)).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await contributor.Client.GetAsync(url, Ct)).StatusCode);
        }

        Assert.Equal(HttpStatusCode.Forbidden, (await contributor.Client.PutAsJsonAsync(Settings, new UpdateContributionsSettings(true, 50), Ct)).StatusCode);
    }

    [Fact]
    public async Task Reglages_RendentLInterrupteurLePlafondEtLeResume()
    {
        var contributor = await NewContributorAsync();
        await NewContributorAsync();
        await ProposeAsync(contributor.Client, 121);
        _app.Time.Advance(TimeSpan.FromDays(8));
        await ProposeAsync(contributor.Client, 122);

        var settings = (await _app.Admin().GetFromJsonAsync<ContributionsSettingsResponse>(Settings, Ct))!;

        Assert.True(settings.Enabled);
        Assert.Equal(100, settings.MaxSasToTreat);
        Assert.Equal(2, settings.Contributors);
        // Seule la proposition de la semaine compte : la première date de 8 jours.
        Assert.Equal(1, settings.ProposalsThisWeek);
    }

    [Fact]
    public async Task Reglages_SontPrisEnCompteToutDeSuite_Dont_LeRefusDesPropositions()
    {
        var contributor = await NewContributorAsync();

        var put = await _app.Admin().PutAsJsonAsync(Settings, new UpdateContributionsSettings(false, 25), Ct);

        Assert.Equal(HttpStatusCode.OK, put.StatusCode);
        var settings = (await _app.Admin().GetFromJsonAsync<ContributionsSettingsResponse>(Settings, Ct))!;
        Assert.False(settings.Enabled);
        Assert.Equal(25, settings.MaxSasToTreat);
        // Fermé : la proposition est reçue pour la forme, rien n'entre au sas (piège 54).
        await ProposeAsync(contributor.Client, 131);
        Assert.Equal(0, await _app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.candidates"));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(501)]
    public async Task Reglages_UnPlafondHorsBornes_Est400(int maxSasToTreat)
    {
        var response = await _app.Admin().PutAsJsonAsync(Settings, new UpdateContributionsSettings(true, maxSasToTreat), Ct);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("MaxSasToTreat", await response.Content.ReadAsStringAsync(Ct), StringComparison.OrdinalIgnoreCase);
    }
}
