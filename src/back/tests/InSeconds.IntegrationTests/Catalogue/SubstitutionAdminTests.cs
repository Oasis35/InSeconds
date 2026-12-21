using System.Net;
using System.Net.Http.Json;
using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Modules.Catalogue.Domain;
using InSeconds.Deezer;
using InSeconds.Api.Testing.Deezer;
using Microsoft.AspNetCore.Mvc;
using static InSeconds.IntegrationTests.Catalogue.CatalogueApi;

namespace InSeconds.IntegrationTests.Catalogue;

/// <summary>
/// La page admin « Remplacements » (lecture seule) : la liste des remplacements actifs, du plus récent au plus ancien, lisible réglage fermé, réservée à l'admin ; et l'extrait
/// frais d'un titre pour le ▶ (jamais gardé, pièges 14 et 16).
/// </summary>
public class SubstitutionAdminTests(PostgresFixture postgres) : IAsyncLifetime
{
    private const string List = "/api/admin/catalogue/substitutions";

    private CatalogueApi _app = null!;

    public async ValueTask InitializeAsync()
    {
        _app = CatalogueApi.Create(await postgres.CreateDatabaseAsync());
        _ = _app.Api.Server;
    }

    public ValueTask DisposeAsync() => _app.DisposeAsync();

    private Task InsertAsync(long original, long replacement, int kind, int origin, int status, string created) =>
        _app.Api.ExecuteAsync($"""
            INSERT INTO catalogue.deezer_substitutions (original_deezer_track_id, original_artist, original_title, original_duration_seconds, replacement_deezer_track_id, replacement_artist, replacement_title, replacement_duration_seconds, kind, origin, status, created_at, last_read_at)
            VALUES ({original}, 'Artiste {original}', 'Titre {original}', 210, {replacement}, 'Artiste {replacement}', 'Titre {replacement} (Radio Edit)', 207, {kind}, {origin}, {status}, '{created}', '{created}')
            """);

    [Fact]
    public async Task LaListe_RendLesActifs_DuPlusRecentAuPlusAncien_AvecTypeEtOrigine()
    {
        await InsertAsync(1, 101, kind: 2, origin: 1, status: 0, created: "2026-10-01T10:00:00Z");
        await InsertAsync(2, 102, kind: 1, origin: 2, status: 0, created: "2026-10-03T10:00:00Z");
        await InsertAsync(3, 103, kind: 2, origin: 3, status: 0, created: "2026-10-02T10:00:00Z");

        var items = (await _app.Admin().GetFromJsonAsync<List<SubstitutionListItem>>(List, Ct))!;

        Assert.Equal([2L, 3L, 1L], items.Select(i => i.OriginalDeezerTrackId));
        Assert.Equal(["same_isrc", "close_version", "close_version"], items.Select(i => i.Kind));
        Assert.Equal(["spotify_playlist", "hand_made", "deezer_playlist"], items.Select(i => i.Origin));
        Assert.Equal(new SubstitutionListItem(items[0].Id, 2, "Artiste 2", "Titre 2", 210, 102, "Artiste 102", "Titre 102 (Radio Edit)", 207, "same_isrc", "spotify_playlist", items[0].CreatedAt), items[0]);
    }

    [Fact]
    public async Task UnCoupleRefuse_NeFigurePasDansLaListe()
    {
        await InsertAsync(1, 101, kind: 2, origin: 1, status: 0, created: "2026-10-01T10:00:00Z");
        await InsertAsync(2, 102, kind: 2, origin: 1, status: 1, created: "2026-10-02T10:00:00Z");

        var items = (await _app.Admin().GetFromJsonAsync<List<SubstitutionListItem>>(List, Ct))!;

        Assert.Equal([1L], items.Select(i => i.OriginalDeezerTrackId));
    }

    [Fact]
    public async Task ReglageFerme_LaListeResteLisible_EtSansLigneElleEstVide()
    {
        // Le réglage `Catalogue:Substitution:Enabled` est fermé par défaut dans ce harnais.
        Assert.Empty((await _app.Admin().GetFromJsonAsync<List<SubstitutionListItem>>(List, Ct))!);

        await InsertAsync(1, 101, kind: 2, origin: 1, status: 0, created: "2026-10-01T10:00:00Z");

        Assert.Single((await _app.Admin().GetFromJsonAsync<List<SubstitutionListItem>>(List, Ct))!);
    }

    [Fact]
    public async Task LaListe_EstPlafonnee_AuxPlusRecents()
    {
        await _app.Api.ExecuteAsync($"""
            INSERT INTO catalogue.deezer_substitutions (original_deezer_track_id, original_artist, original_title, replacement_deezer_track_id, replacement_artist, replacement_title, kind, origin, status, created_at, last_read_at)
            SELECT g, 'A', 'T', g + 100000, 'A', 'T', 2, 1, 0, '2026-01-01'::timestamptz + (g || ' minutes')::interval, now() FROM generate_series(1, {ListSubstitutionsEndpoint.MaxRows + 5}) AS g
            """);

        var items = (await _app.Admin().GetFromJsonAsync<List<SubstitutionListItem>>(List, Ct))!;

        Assert.Equal(ListSubstitutionsEndpoint.MaxRows, items.Count);
        Assert.Equal(ListSubstitutionsEndpoint.MaxRows + 5, items[0].OriginalDeezerTrackId);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("player")]
    public async Task LaListe_EstReserveeALAdmin(string? user)
    {
        var client = user is null ? _app.Api.CreateClient() : _app.Api.CreateClient(TestUser.Player);

        var response = await client.GetAsync(List, Ct);

        Assert.True(response.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task Ecoute_RendUneAdresseFraiche_JamaisGardee()
    {
        var first = await _app.Admin().GetFromJsonAsync<CandidatePreview>($"{List}/previews/1234", Ct);
        var second = await _app.Admin().GetFromJsonAsync<CandidatePreview>($"{List}/previews/1234", Ct);

        Assert.False(string.IsNullOrEmpty(first!.Url));
        Assert.False(string.IsNullOrEmpty(second!.Url));
        Assert.Equal(0, await _app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.deezer_substitutions"));
    }

    [Fact]
    public async Task Ecoute_SansExtraitChezDeezer_422()
    {
        var response = await _app.Admin().GetAsync($"{List}/previews/{FakeDeezerHandler.NoPreviewFrom}", Ct);

        Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode);
        Assert.Equal("catalogue.candidate_preview_missing", (await response.Content.ReadFromJsonAsync<ProblemDetails>(Ct))!.Extensions["code"]!.ToString());
    }

    [Fact]
    public async Task Piege16_Ecoute_DeezerSansReponse_503_JamaisSansExtrait()
    {
        var response = await _app.Admin().GetAsync($"{List}/previews/{FakeDeezerHandler.QuotaFrom}", Ct);

        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        Assert.Equal("catalogue.deezer_unavailable", (await response.Content.ReadFromJsonAsync<ProblemDetails>(Ct))!.Extensions["code"]!.ToString());
    }
}
