namespace InSeconds.IntegrationTests.Testing;

/// <summary>
/// Document OpenAPI du module Runs : servi par l'hôte de test seulement, pour générer le client NSwag du front. Préfixe <c>api/runs</c>.
/// </summary>
public class RunsOpenApiTests(PostgresFixture postgres) : OpenApiDocumentTests(postgres, "runs")
{
    [Fact]
    public async Task L_hote_de_test_sert_le_document_du_module_Runs()
    {
        var document = await ReadDocumentAsync();

        Assert.Equal(
            [
                "abandonRun", "chooseRunTheme", "dismissRunChallenge", "getRunChallenge", "getRunComparison", "getRunHistory", "getRunHits", "getRunPastPreview", "getRunSession", "getRunsMe", "joinRun",
                "launchRun", "receiveRunChallenge", "refreshRunPreview", "startRunClock", "submitRunAnswer", "updateRunListening",
            ],
            OperationIds(document).Order(StringComparer.Ordinal));
        Assert.All(document["paths"]!.AsObject().Select(p => p.Key), path =>
            Assert.StartsWith("/api/runs", path, StringComparison.Ordinal));
    }

    [Fact]
    public async Task Les_routes_de_la_partie_sans_corps_n_en_declarent_pas()
    {
        var document = await ReadDocumentAsync();

        // Le défi, la partie ou le lancement sont chargés par Wolverine : jamais un corps de requête.
        foreach (var id in new[] { "launchRun", "joinRun", "refreshRunPreview", "abandonRun", "getRunsMe", "getRunChallenge", "getRunComparison", "getRunSession" })
            Assert.Null(Operation(document, id)["requestBody"]);
        Assert.NotNull(Operation(document, "submitRunAnswer")["requestBody"]);
        Assert.NotNull(Operation(document, "updateRunListening")["requestBody"]);
        Assert.NotNull(Operation(document, "chooseRunTheme")["requestBody"]);
        Assert.NotNull(Operation(document, "launchRun")["responses"]!["429"]);
        Assert.NotNull(Operation(document, "getRunChallenge")["responses"]!["429"]);
    }

    [Fact]
    public async Task La_comparaison_declare_ses_refus()
    {
        var document = await ReadDocumentAsync();

        Assert.Equal("/api/runs/challenges/{code}/comparison", PathOf(document, "getRunComparison"));
        Assert.Equal("get", MethodOf(document, "getRunComparison"));
        var responses = Operation(document, "getRunComparison")["responses"]!;
        // Fermée avant la fin de sa propre partie (409), playlist inconnue (404), sans identité (401), trop de lectures (429).
        foreach (var status in new[] { "401", "404", "409", "429" })
            Assert.NotNull(responses[status]);
    }
}
