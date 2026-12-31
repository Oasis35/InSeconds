namespace InSeconds.IntegrationTests.Testing;

/// <summary>Document OpenAPI du module Live (le train, en test) : servi par l'hôte de test seulement, pour générer le client NSwag du front.</summary>
public class LiveOpenApiTests(PostgresFixture postgres) : OpenApiDocumentTests(postgres, "live")
{
    [Fact]
    public async Task L_hote_de_test_sert_le_document_du_module_Live()
    {
        var document = await ReadDocumentAsync();

        Assert.Equal(["answerLive", "boardLive", "getAdminLive", "getAdminPlayerLive", "getLive", "getLiveAccess", "getLiveRecord", "getLiveStandings", "hintLive", "leaveLive", "listenLive", "reactLive", "voteLive"], OperationIds(document).Order(StringComparer.Ordinal));
        Assert.All(document["paths"]!.AsObject().Select(p => p.Key), path => Assert.True(path.StartsWith("/api/live", StringComparison.Ordinal) || path.StartsWith("/api/admin/live", StringComparison.Ordinal), path));
    }

    [Fact]
    public async Task Les_routes_declarent_leurs_refus()
    {
        var document = await ReadDocumentAsync();

        foreach (var id in new[] { "answerLive", "boardLive", "getLive", "getLiveRecord", "getLiveStandings", "hintLive", "leaveLive", "listenLive", "reactLive", "voteLive" })
            foreach (var status in new[] { "401", "403", "404", "429" })
                Assert.NotNull(Operation(document, id)["responses"]![status]);
        foreach (var id in new[] { "answerLive", "hintLive", "listenLive", "voteLive" })
            foreach (var status in new[] { "400", "409" })
                Assert.NotNull(Operation(document, id)["responses"]![status]);
    }
}
