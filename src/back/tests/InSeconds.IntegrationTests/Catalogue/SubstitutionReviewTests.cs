using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using InSeconds.Api.Modules.Catalogue.Application;
using Microsoft.Extensions.DependencyInjection;
using Wolverine;
using static InSeconds.IntegrationTests.Catalogue.CatalogueApi;

namespace InSeconds.IntegrationTests.Catalogue;

/// <summary>
/// La revue des remplacements par l'admin : liste filtrée, échantillon, « c'est bon », refus et rétablissement, et le piège 61 (une ligne décidée par l'admin n'est ni purgée ni
/// réécrite par le moteur).
/// </summary>
public class SubstitutionReviewTests(PostgresFixture postgres) : IAsyncLifetime
{
    private CatalogueApi _app = null!;

    public async ValueTask InitializeAsync()
    {
        _app = CatalogueApi.Create(await postgres.CreateDatabaseAsync(), new Dictionary<string, string>());
        _ = _app.Api.Server;
    }

    public ValueTask DisposeAsync() => _app.DisposeAsync();

    // Un même ISRC identique (durées égales), une version proche avec artiste partiel et 110 s d'écart, un numéro de partie, un remaster.
    private Task SeedAsync() => _app.Api.ExecuteAsync("""
        INSERT INTO catalogue.deezer_substitutions
          (original_deezer_track_id, original_artist, original_title, original_duration_seconds, replacement_deezer_track_id, replacement_artist, replacement_title, replacement_duration_seconds,
           isrc, kind, origin, status, created_at, last_read_at)
        VALUES
          (1, 'Kavinsky', 'Nightcall', 258, 11, 'Kavinsky', 'Nightcall', 258, 'FR9W11103990', 1, 1, 0, '2026-01-01', '2026-10-01'),
          (2, 'Asaf Avidan & the Mojos', 'One Day', 220, 12, 'Asaf Avidan', 'One Day (Remix)', 330, NULL, 2, 2, 0, '2026-01-02', '2026-10-01'),
          (3, 'Pink Floyd', 'Another Brick in the Wall', 238, 13, 'Pink Floyd', 'Another Brick in the Wall, Pt. 2', 239, NULL, 2, 1, 0, '2026-01-03', '2026-10-01'),
          (4, 'Queen', 'We Will Rock You', 122, 14, 'Queen', 'We Will Rock You (Remastered 2011)', 122, NULL, 2, 3, 0, '2026-01-04', '2026-10-01'),
          (5, 'Moby', 'Honey', 207, 15, 'Moby', 'Honey', 207, 'USMU19900123', 1, 1, 1, '2026-01-05', '2026-10-01')
        """);

    private async Task<JsonElement> ListAsync(string query = "")
    {
        var response = await _app.Admin().GetAsync($"/api/admin/catalogue/substitutions{query}", Ct);
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<JsonElement>(Ct);
    }

    private static string[] Originals(JsonElement list) => [.. list.GetProperty("items").EnumerateArray().Select(i => i.GetProperty("originalDeezerTrackId").GetInt64().ToString())];

    private Task<long> IdOfAsync(long original) => _app.Api.ScalarAsync<long>($"SELECT id FROM catalogue.deezer_substitutions WHERE original_deezer_track_id = {original}");

    [Fact]
    public async Task LaListe_ParDefautLesPlusRisquesD_abord_EtLesCompteursNeDependentDAucunFiltre()
    {
        await SeedAsync();

        var list = await ListAsync();

        // Versions proches d'abord, par écart de durée décroissant (110 s, puis 1 s, puis 0), puis le même ISRC.
        Assert.Equal(["2", "3", "4", "1"], Originals(list));
        Assert.Equal(4, list.GetProperty("toReview").GetInt32());
        Assert.Equal(1, list.GetProperty("rejected").GetInt32());
        Assert.Equal(3, list.GetProperty("closeVersions").GetInt32());
        Assert.Equal(["2"], Originals(await ListAsync("?kind=2&minGap=10")));
        Assert.Equal(4, (await ListAsync("?kind=2&minGap=10")).GetProperty("toReview").GetInt32());
    }

    [Fact]
    public async Task LesRaisons_SontRecalculeesDesMetadonnees_ViderPourUnMemeIsrcIdentique()
    {
        await SeedAsync();

        var byOriginal = (await ListAsync("?view=all")).GetProperty("items").EnumerateArray()
            .ToDictionary(i => i.GetProperty("originalDeezerTrackId").GetInt64(), i => string.Join(',', i.GetProperty("reasons").EnumerateArray().Select(r => r.GetString())));

        Assert.Equal("", byOriginal[1]);
        Assert.Equal("partial_artist,extra_precision,large_gap", byOriginal[2]);
        Assert.Equal("numbered_part", byOriginal[3]);
        Assert.Equal("remaster", byOriginal[4]);
    }

    [Fact]
    public async Task LeFiltreTexte_TrouveArtisteTitreOuLesDeux()
    {
        await SeedAsync();

        Assert.Equal(["4"], Originals(await ListAsync("?text=queen")));
        Assert.Equal(["4"], Originals(await ListAsync("?text=Queen%20We%20Will")));
        Assert.Equal(["2"], Originals(await ListAsync("?text=Remix")));
        Assert.Empty(Originals(await ListAsync("?text=100%25")));
    }

    [Fact]
    public async Task UnEchantillon_PrendLesRisquesD_abord_PuisCompleteAuHasard()
    {
        await SeedAsync();

        var sample = await ListAsync("?sample=4");

        Assert.Equal(4, sample.GetProperty("total").GetInt32());
        Assert.Equal(["2", "3", "4", "1"], Originals(sample));
        Assert.Equal(["2"], Originals(await ListAsync("?sample=1")));
    }

    [Fact]
    public async Task CestBon_VerrouilleLaLigne_ElleQuitteLesARelire_EtResteActive()
    {
        await SeedAsync();
        var id = await IdOfAsync(2);

        var response = await _app.Admin().PutAsync($"/api/admin/catalogue/substitutions/{id}/confirm", null, Ct);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal(["2"], Originals(await ListAsync("?view=reviewed")));
        Assert.DoesNotContain("2", Originals(await ListAsync()));
        Assert.Equal(1, await _app.Api.ScalarAsync<int>($"SELECT decision::int FROM catalogue.deezer_substitutions WHERE id = {id}"));
        Assert.Equal(HttpStatusCode.NoContent, (await _app.Admin().PutAsync($"/api/admin/catalogue/substitutions/{id}/confirm", null, Ct)).StatusCode);
    }

    [Fact]
    public async Task Refuser_LeTitreN_estPlusRemplace_LeCoupleReste_EtRetablirLeRemetAActif()
    {
        await SeedAsync();
        var id = await IdOfAsync(3);

        Assert.Equal(HttpStatusCode.NoContent, (await _app.Admin().PutAsync($"/api/admin/catalogue/substitutions/{id}/reject", null, Ct)).StatusCode);
        Assert.Equal(["3", "5"], Originals(await ListAsync("?view=rejected")).Order());
        await AssertProblemAsync(await _app.Admin().PutAsync($"/api/admin/catalogue/substitutions/{id}/reject", null, Ct), HttpStatusCode.Conflict, "catalogue.substitution_not_active");
        await AssertProblemAsync(await _app.Admin().PutAsync($"/api/admin/catalogue/substitutions/{id}/confirm", null, Ct), HttpStatusCode.Conflict, "catalogue.substitution_not_active");

        Assert.Equal(HttpStatusCode.NoContent, (await _app.Admin().PutAsync($"/api/admin/catalogue/substitutions/{id}/restore", null, Ct)).StatusCode);
        Assert.Contains("3", Originals(await ListAsync()));
    }

    [Fact]
    public async Task Retablir_UnTitreQuiADejaUnAutreRemplacementActif_EstRefuse()
    {
        await SeedAsync();
        var refused = await IdOfAsync(5);
        await _app.Api.ExecuteAsync("""
            INSERT INTO catalogue.deezer_substitutions (original_deezer_track_id, original_artist, original_title, replacement_deezer_track_id, replacement_artist, replacement_title, kind, origin, status, created_at, last_read_at)
            VALUES (5, 'Moby', 'Honey', 99, 'Moby', 'Honey', 2, 1, 0, '2026-02-01', '2026-10-01')
            """);

        await AssertProblemAsync(await _app.Admin().PutAsync($"/api/admin/catalogue/substitutions/{refused}/restore", null, Ct), HttpStatusCode.Conflict, "catalogue.substitution_original_taken");
    }

    [Fact]
    public async Task LesRaisonsEtL_etapeRelevees_SontCellesDeLaColonne_Pas_DuRecalcul()
    {
        await SeedAsync();
        await _app.Api.ExecuteAsync("UPDATE catalogue.deezer_substitutions SET found_by = 3, match_reasons = 'remaster,large_gap' WHERE original_deezer_track_id = 1");

        var items = (await ListAsync("?view=all")).GetProperty("items").EnumerateArray().ToDictionary(i => i.GetProperty("originalDeezerTrackId").GetInt64());

        Assert.Equal("free_text", items[1].GetProperty("foundBy").GetString());
        Assert.Equal(["remaster", "large_gap"], items[1].GetProperty("reasons").EnumerateArray().Select(r => r.GetString()));
        Assert.Equal(JsonValueKind.Null, items[2].GetProperty("foundBy").ValueKind);
    }

    [Fact]
    public async Task UnRemplacantChoisi_SeLitDansSaVue_EtConfirmerNeLeRetrogradePas()
    {
        await SeedAsync();
        var id = await IdOfAsync(4);
        await _app.Api.ExecuteAsync($"UPDATE catalogue.deezer_substitutions SET decision = 2, decided_at = '2026-10-02' WHERE id = {id}");

        Assert.Equal(["4"], Originals(await ListAsync("?view=chosen")));
        Assert.Equal(HttpStatusCode.NoContent, (await _app.Admin().PutAsync($"/api/admin/catalogue/substitutions/{id}/confirm", null, Ct)).StatusCode);
        Assert.Equal(2, await _app.Api.ScalarAsync<int>($"SELECT decision::int FROM catalogue.deezer_substitutions WHERE id = {id}"));
    }

    [Fact]
    public async Task RefuserEtRetablir_PosentLaDateDeDecision_EtRetablirRemetLaLigneAARelire()
    {
        await SeedAsync();
        var id = await IdOfAsync(3);

        await _app.Admin().PutAsync($"/api/admin/catalogue/substitutions/{id}/reject", null, Ct);
        Assert.True(await _app.Api.ScalarAsync<bool>($"SELECT decided_at IS NOT NULL FROM catalogue.deezer_substitutions WHERE id = {id}"));

        await _app.Admin().PutAsync($"/api/admin/catalogue/substitutions/{id}/restore", null, Ct);
        Assert.Equal(0, await _app.Api.ScalarAsync<int>($"SELECT decision::int FROM catalogue.deezer_substitutions WHERE id = {id}"));
    }

    private async Task<HttpResponseMessage> ReplaceAsync(long id, long deezerTrackId) =>
        await _app.Admin().PutAsJsonAsync($"/api/admin/catalogue/substitutions/{id}/replace", new ReplaceSubstitution(deezerTrackId), Ct);

    [Fact]
    public async Task Changer_RefuseLAncienneLigne_EtPoseLeRemplacantChoisi_RelEtVerrouille()
    {
        await SeedAsync();
        var id = await IdOfAsync(2);

        Assert.Equal(HttpStatusCode.NoContent, (await ReplaceAsync(id, 2002)).StatusCode);

        Assert.Equal(1, await _app.Api.ScalarAsync<int>($"SELECT status::int FROM catalogue.deezer_substitutions WHERE id = {id}"));
        Assert.Equal(2002, await _app.Api.ScalarAsync<long>("SELECT replacement_deezer_track_id FROM catalogue.deezer_substitutions WHERE original_deezer_track_id = 2 AND status = 0"));
        Assert.Equal(2, await _app.Api.ScalarAsync<int>("SELECT decision::int FROM catalogue.deezer_substitutions WHERE original_deezer_track_id = 2 AND status = 0"));
        Assert.Equal(["2"], Originals(await ListAsync("?view=chosen")));
    }

    [Fact]
    public async Task Changer_PoseUneVersionProche_SansIsrcHerite_EtUnIdentifiantNul_EstUn400()
    {
        await SeedAsync();
        var first = await IdOfAsync(1);

        Assert.Equal(HttpStatusCode.NoContent, (await ReplaceAsync(first, 2002)).StatusCode);

        Assert.Equal(2, await _app.Api.ScalarAsync<int>("SELECT kind::int FROM catalogue.deezer_substitutions WHERE original_deezer_track_id = 1 AND status = 0"));
        Assert.True(await _app.Api.ScalarAsync<bool>("SELECT isrc IS NULL FROM catalogue.deezer_substitutions WHERE original_deezer_track_id = 1 AND status = 0"));
        Assert.Equal(HttpStatusCode.BadRequest, (await ReplaceAsync(first, 0)).StatusCode);
    }

    [Fact]
    public async Task Changer_VersUnTitreSansExtrait_EstRefuse_EtRienNeBouge()
    {
        await SeedAsync();
        var id = await IdOfAsync(2);

        await AssertProblemAsync(await ReplaceAsync(id, 9_000_000_001L), HttpStatusCode.UnprocessableEntity, "catalogue.substitution_replacement_unplayable");

        Assert.Equal(0, await _app.Api.ScalarAsync<int>($"SELECT status::int FROM catalogue.deezer_substitutions WHERE id = {id}"));
    }

    [Fact]
    public async Task Changer_VersLeTitreMuetLuiMeme_OuUnIdentifiantInconnu_EstRefuse()
    {
        await SeedAsync();
        var id = await IdOfAsync(2);

        await AssertProblemAsync(await ReplaceAsync(id, 2), HttpStatusCode.UnprocessableEntity, "catalogue.substitution_replacement_unplayable");
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await ReplaceAsync(id, 8_000_000_001L)).StatusCode);
    }

    [Fact]
    public async Task Piege16_Changer_DeezerSansReponse_EstUn503_EtLaLigneResteActive()
    {
        await SeedAsync();
        var id = await IdOfAsync(2);

        await AssertProblemAsync(await ReplaceAsync(id, 7_000_000_001L), HttpStatusCode.ServiceUnavailable, "catalogue.deezer_unavailable");

        Assert.Equal(0, await _app.Api.ScalarAsync<int>($"SELECT status::int FROM catalogue.deezer_substitutions WHERE id = {id}"));
    }

    [Fact]
    public async Task Changer_LeMemeRemplacant_NeFaitQueLeVerrouiller()
    {
        await SeedAsync();
        var id = await IdOfAsync(2);

        Assert.Equal(HttpStatusCode.NoContent, (await ReplaceAsync(id, 12)).StatusCode);

        Assert.Equal(1, await _app.Api.ScalarAsync<int>("SELECT count(*)::int FROM catalogue.deezer_substitutions WHERE original_deezer_track_id = 2"));
        Assert.Equal(2, await _app.Api.ScalarAsync<int>($"SELECT decision::int FROM catalogue.deezer_substitutions WHERE id = {id}"));
    }

    [Fact]
    public async Task Changer_UnRefus_PoseUnNouveauRemplacant_SaufSiLOriginalEnAdejaUnActif()
    {
        await SeedAsync();
        var refused = await IdOfAsync(5);

        Assert.Equal(HttpStatusCode.NoContent, (await ReplaceAsync(refused, 3003)).StatusCode);
        Assert.Equal(3003, await _app.Api.ScalarAsync<long>("SELECT replacement_deezer_track_id FROM catalogue.deezer_substitutions WHERE original_deezer_track_id = 5 AND status = 0"));

        // L'ancien refus reste refusé ; un second « Changer » sur lui est refusé tant que l'original a un actif.
        await AssertProblemAsync(await ReplaceAsync(refused, 3004), HttpStatusCode.Conflict, "catalogue.substitution_original_taken");
    }

    [Fact]
    public async Task Changer_VersUnCoupleDejaRefuse_LeRetablitSansLeDoubler()
    {
        await SeedAsync();
        var id = await IdOfAsync(2);
        await ReplaceAsync(id, 2002);
        var second = await _app.Api.ScalarAsync<long>("SELECT id FROM catalogue.deezer_substitutions WHERE original_deezer_track_id = 2 AND status = 0");

        Assert.Equal(HttpStatusCode.NoContent, (await ReplaceAsync(second, 12)).StatusCode);

        Assert.Equal(2, await _app.Api.ScalarAsync<int>("SELECT count(*)::int FROM catalogue.deezer_substitutions WHERE original_deezer_track_id = 2"));
        Assert.Equal(12, await _app.Api.ScalarAsync<long>("SELECT replacement_deezer_track_id FROM catalogue.deezer_substitutions WHERE original_deezer_track_id = 2 AND status = 0"));
    }

    [Fact]
    public async Task UneLigneInconnue_Est404_EtUnAnonymeEst401()
    {
        await AssertProblemAsync(await _app.Admin().PutAsync("/api/admin/catalogue/substitutions/999999/confirm", null, Ct), HttpStatusCode.NotFound, "catalogue.substitution_not_found");
        await AssertProblemAsync(await ReplaceAsync(999999, 2002), HttpStatusCode.NotFound, "catalogue.substitution_not_found");
        Assert.Equal(HttpStatusCode.Unauthorized, (await _app.Api.CreateClient().GetAsync("/api/admin/catalogue/substitutions", Ct)).StatusCode);
    }

    // Piège 61 : une ligne relue ou choisie par l'admin n'est ni purgée par la tâche de nuit, ni réécrite par le moteur.
    [Fact]
    public async Task Piege61_UneLigneRelueOuChoisieNEstJamaisPurgee_UneLigneNonDecideeLEst()
    {
        await _app.Api.ExecuteAsync("""
            INSERT INTO catalogue.deezer_substitutions (original_deezer_track_id, original_artist, original_title, replacement_deezer_track_id, replacement_artist, replacement_title, kind, origin, status, decision, created_at, last_read_at)
            VALUES
              (1, 'A', 'T', 11, 'A', 'T', 2, 1, 0, 0, '2023-01-01', '2023-01-01'),
              (2, 'A', 'T', 12, 'A', 'T', 2, 1, 0, 1, '2023-01-01', '2023-01-01'),
              (3, 'A', 'T', 13, 'A', 'T', 2, 1, 0, 2, '2023-01-01', '2023-01-01')
            """);

        var purged = await _app.Api.Services.GetRequiredService<IMessageBus>().InvokeAsync<int>(new PurgeDormantSubstitutions(), Ct);

        Assert.Equal(1, purged);
        Assert.Equal("2,3", await _app.Api.ScalarAsync<string>("SELECT string_agg(original_deezer_track_id::text, ',' ORDER BY original_deezer_track_id) FROM catalogue.deezer_substitutions"));
    }

    [Fact]
    public async Task Piege61_LeMoteurNAjouteJamaisUnSecondRemplacementActifSousUneLigneDecidee()
    {
        await SeedAsync();
        await _app.Api.ExecuteAsync("UPDATE catalogue.deezer_substitutions SET decision = 1 WHERE original_deezer_track_id = 1");
        await using var scope = _app.Api.Services.CreateAsyncScope();
        var store = scope.ServiceProvider.GetRequiredService<InSeconds.Api.Modules.Catalogue.Domain.ISubstitutionStore>();
        var other = InSeconds.Api.Modules.Catalogue.Domain.DeezerSubstitution.Create(
            1, "Kavinsky", "Nightcall", 258, 77, "Kavinsky", "Nightcall", null, 258, null, InSeconds.Api.Modules.Catalogue.Contracts.SubstitutionKind.CloseVersion,
            InSeconds.Api.Modules.Catalogue.Contracts.SubstitutionOrigin.DeezerPlaylist, DateTimeOffset.UtcNow);

        Assert.False(await store.AddIfAbsentAsync(other, Ct));
        Assert.Equal(11L, await _app.Api.ScalarAsync<long>("SELECT replacement_deezer_track_id FROM catalogue.deezer_substitutions WHERE original_deezer_track_id = 1"));
    }
}
