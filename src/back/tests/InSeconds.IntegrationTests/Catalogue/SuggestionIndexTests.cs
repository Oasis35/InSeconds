using System.Net;
using System.Net.Http.Json;
using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Modules.Catalogue.Domain;
using Microsoft.Extensions.DependencyInjection;
using static InSeconds.IntegrationTests.Catalogue.CatalogueApi;

namespace InSeconds.IntegrationTests.Catalogue;

/// <summary>
/// L'index local des suggestions (<c>catalogue.answer_suggestions</c>, piège 57) : rempli par les réponses de Deezer à la recherche publique, il répond à
/// la place de Deezer quand il connaît assez de morceaux, et se purge par la durée et par le plafond. Le vrai client Deezer et son cache, sur le faux Deezer.
/// </summary>
public class SuggestionIndexTests(PostgresFixture postgres) : IAsyncLifetime
{
    private CatalogueApi _app = null!;

    public async ValueTask InitializeAsync()
    {
        _app = CatalogueApi.Create(await postgres.CreateDatabaseAsync());
        _ = _app.Api.Server;
    }

    public ValueTask DisposeAsync() => _app.DisposeAsync();

    [Fact]
    public async Task UneRechercheChezDeezer_RemplitLIndex_EtUneAutreSaisieSeSertSansDeezer()
    {
        _app.Deezer.Intercept = (request, _) => Task.FromResult<HttpResponseMessage?>(
            request.RequestUri!.AbsolutePath == "/search" ? Json(ManyTracks(25)) : null);
        var client = _app.Api.CreateClient();

        await SearchAsync(client, "beaucoup");
        Assert.Equal(25, await _app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.answer_suggestions"));

        // « titre 1 » : Titre 1 et Titre 10 à 19, soit 11 morceaux connus (au moins dix) : Deezer n'est pas rappelé.
        var results = await SearchAsync(client, "titre 1");

        Assert.Equal(10, results.Count);
        Assert.All(results, suggestion => Assert.StartsWith("Titre 1", suggestion.Title, StringComparison.Ordinal));
        Assert.Single(_app.Deezer.Requests, r => r.StartsWith("/search", StringComparison.Ordinal));
    }

    [Fact]
    public async Task MoinsDeMorceauxConnusQueLeSeuil_DeezerRepond_EtEnrichitLIndex()
    {
        _app.Deezer.Intercept = (request, _) => Task.FromResult<HttpResponseMessage?>(
            request.RequestUri!.AbsolutePath == "/search" ? Json(ManyTracks(25)) : null);
        var client = _app.Api.CreateClient();

        await SearchAsync(client, "beaucoup");
        // « titre 2 » : Titre 2 et Titre 20 seulement (deux morceaux connus, sous le seuil de dix) : Deezer répond.
        var results = await SearchAsync(client, "titre 2");

        Assert.Equal(10, results.Count);
        Assert.Equal(2, _app.Deezer.Requests.Count(r => r.StartsWith("/search", StringComparison.Ordinal)));
    }

    [Fact]
    public async Task AccentsEtCasse_NeGenentPasLaRechercheLocale()
    {
        var index = _app.Api.Services.GetRequiredService<ISuggestionIndex>();
        await index.RememberAsync([new SuggestionEntry("Beyoncé", "Halo", 900_000), new SuggestionEntry("Édith Piaf", "La Vie en rose", 800_000)], Ct);

        var found = await index.SearchAsync("  EDITH   piaf vie", 10, Ct);

        Assert.Equal([new SuggestionEntry("Édith Piaf", "La Vie en rose", 800_000)], found);
        Assert.Equal([new SuggestionEntry("Beyoncé", "Halo", 900_000)], await index.SearchAsync("beyonce", 10, Ct));
        // Un mot saisi commence un mot du morceau ; il ne le contient pas ailleurs.
        Assert.Empty(await index.SearchAsync("onc", 10, Ct));
    }

    [Fact]
    public async Task DeuxVariantesDuMemeMorceauDansUnLot_UneSeuleLigne_AuMeilleurRang()
    {
        var index = _app.Api.Services.GetRequiredService<ISuggestionIndex>();

        await index.RememberAsync(
            [new SuggestionEntry("Daft Punk", "One More Time", 10), new SuggestionEntry("DAFT PUNK", "one more time", 500), new SuggestionEntry("Daft Punk", "Aerodynamic", null)], Ct);

        Assert.Equal(2, await _app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.answer_suggestions"));
        Assert.Equal(500, await _app.Api.ScalarAsync<int>("SELECT rank FROM catalogue.answer_suggestions WHERE search_text LIKE '%one more time'"));
    }

    [Fact]
    public async Task LesPlusPopulairesPassentEnPremier()
    {
        var index = _app.Api.Services.GetRequiredService<ISuggestionIndex>();
        await index.RememberAsync(
            [new SuggestionEntry("Groupe", "Chanson A", 100), new SuggestionEntry("Groupe", "Chanson B", 900), new SuggestionEntry("Groupe", "Chanson C", null)], Ct);

        var found = await index.SearchAsync("groupe", 10, Ct);

        Assert.Equal(["Chanson B", "Chanson A", "Chanson C"], found.Select(entry => entry.Title));
    }

    [Fact]
    public async Task DeezerEnPanne_LIndexRendCeQuIlConnait_SinonUneListeVide()
    {
        var client = _app.Api.CreateClient();
        await SearchAsync(client, "dedup-test");
        _app.Deezer.Intercept = (_, _) => Task.FromResult<HttpResponseMessage?>(
            Json("""{"error":{"type":"Exception","message":"Quota limit exceeded","code":4}}"""));

        // Une saisie jamais vue, que l'index reconnaît (« Another Track ») : rendue malgré la panne.
        Assert.Equal([new TrackSuggestion("Other Artist", "Another Track")], await SearchAsync(client, "another"));
        // Rien de connu : la liste est vide, comme avant l'index.
        Assert.Empty(await SearchAsync(client, "inconnu-total"));
    }

    [Fact]
    public async Task InterrupteurFerme_RienNEstEcritNiLu()
    {
        await using var closed = CatalogueApi.Create(
            await postgres.CreateDatabaseAsync(), new Dictionary<string, string> { ["Catalogue:SuggestionIndex:Enabled"] = "false" });
        closed.Deezer.Intercept = (request, _) => Task.FromResult<HttpResponseMessage?>(
            request.RequestUri!.AbsolutePath == "/search" ? Json(ManyTracks(25)) : null);
        var client = closed.Api.CreateClient();

        await SearchAsync(client, "beaucoup");
        await SearchAsync(client, "titre 1");

        Assert.Equal(0, await closed.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.answer_suggestions"));
        Assert.Equal(2, closed.Deezer.Requests.Count(r => r.StartsWith("/search", StringComparison.Ordinal)));
    }

    [Fact]
    public async Task Piege57_LIndexNeGardeJamaisLaSaisie_NiLePool()
    {
        var client = _app.Api.CreateClient();
        // Un morceau du pool : ce que le jeu doit faire deviner ne doit jamais devenir une suggestion.
        await _app.Api.ExecuteAsync("""
            INSERT INTO catalogue.tracks (id, deezer_track_id, artist, title, preview_status, created_at)
            VALUES (9001, 424242, 'Artiste du pool', 'Titre du pool', 1, now())
            """);

        await SearchAsync(client, "zzsaisieunique");

        Assert.True(await _app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.answer_suggestions") > 0);
        Assert.Equal(0, await _app.Api.ScalarAsync<long>("""
            SELECT count(*) FROM catalogue.answer_suggestions
            WHERE key LIKE '%zzsaisie%' OR artist ILIKE '%zzsaisie%' OR title ILIKE '%zzsaisie%' OR search_text LIKE '%zzsaisie%'
               OR search_text LIKE '%pool%'
            """));
    }

    [Fact]
    public async Task Purge_SupprimeCeQueDeezerNARevuDepuisLaDuree_PuisLesPlusAnciensAuDelaDuPlafond()
    {
        var index = _app.Api.Services.GetRequiredService<ISuggestionIndex>();
        await index.RememberAsync([new SuggestionEntry("Vieux", "Morceau", 10)], Ct);
        _app.Time.Advance(TimeSpan.FromDays(100));
        await index.RememberAsync(Enumerable.Range(1, 5).Select(i => new SuggestionEntry("Récent", $"Morceau {i}", i)).ToList(), Ct);

        var byDuration = await index.PurgeAsync(keepDays: 90, maxEntries: 1_000, Ct);

        Assert.Equal(new SuggestionPurgeResult(1, 0), byDuration);
        Assert.Equal(5, await _app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.answer_suggestions"));

        // Au-delà du plafond : à date égale, on garde les plus populaires.
        var byCap = await index.PurgeAsync(keepDays: 90, maxEntries: 2, Ct);

        Assert.Equal(new SuggestionPurgeResult(0, 3), byCap);
        Assert.Equal(["Morceau 5", "Morceau 4"], (await index.SearchAsync("morceau", 10, Ct)).Select(entry => entry.Title));
    }

    [Fact]
    public async Task UnMorceauRevuRafraichitSaDate_AuPlusUneFoisParJour()
    {
        var index = _app.Api.Services.GetRequiredService<ISuggestionIndex>();
        await index.RememberAsync([new SuggestionEntry("Groupe", "Titre", 5)], Ct);
        var first = await _app.Api.ScalarAsync<DateTime>("SELECT last_seen_at FROM catalogue.answer_suggestions");

        _app.Time.Advance(TimeSpan.FromHours(2));
        await index.RememberAsync([new SuggestionEntry("Groupe", "Titre", 6)], Ct);
        Assert.Equal(first, await _app.Api.ScalarAsync<DateTime>("SELECT last_seen_at FROM catalogue.answer_suggestions"));

        _app.Time.Advance(TimeSpan.FromDays(2));
        await index.RememberAsync([new SuggestionEntry("Groupe", "Titre", 6)], Ct);
        Assert.True(await _app.Api.ScalarAsync<DateTime>("SELECT last_seen_at FROM catalogue.answer_suggestions") > first);
        Assert.Equal(6, await _app.Api.ScalarAsync<int>("SELECT rank FROM catalogue.answer_suggestions"));
        Assert.Equal(1, await _app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.answer_suggestions"));
    }

    private static async Task<IReadOnlyList<TrackSuggestion>> SearchAsync(HttpClient client, string q)
    {
        var response = await client.GetAsync($"/api/catalogue/search?q={Uri.EscapeDataString(q)}", Ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<List<TrackSuggestion>>(Ct))!;
    }

    private static HttpResponseMessage Json(string body) =>
        new(HttpStatusCode.OK) { Content = new StringContent(body, System.Text.Encoding.UTF8, "application/json") };

    private static string ManyTracks(int count) =>
        "{\"data\":[" + string.Join(",", Enumerable.Range(1, count).Select(i =>
            "{\"id\":" + i + ",\"title\":\"Titre " + i + "\",\"preview\":\"p\",\"artist\":{\"name\":\"Artiste " + i + "\"}}")) + "]}";
}
