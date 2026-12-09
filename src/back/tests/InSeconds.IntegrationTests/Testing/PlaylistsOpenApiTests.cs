namespace InSeconds.IntegrationTests.Testing;

/// <summary>Document OpenAPI du module Playlists (les défis sur playlist) : servi par l'hôte de test seulement, pour générer le client NSwag du front.</summary>
public class PlaylistsOpenApiTests(PostgresFixture postgres) : OpenApiDocumentTests(postgres, "playlists")
{
    [Fact]
    public async Task L_hote_de_test_sert_le_document_du_module_Playlists()
    {
        var document = await ReadDocumentAsync();

        Assert.Equal(["createPlaylistChallenge"], OperationIds(document).Order(StringComparer.Ordinal));
        Assert.All(document["paths"]!.AsObject().Select(p => p.Key), path => Assert.StartsWith("/api/playlists", path, StringComparison.Ordinal));
    }

    [Fact]
    public async Task La_creation_a_un_corps_et_declare_ses_refus()
    {
        var document = await ReadDocumentAsync();

        Assert.NotNull(Operation(document, "createPlaylistChallenge")["requestBody"]);
        foreach (var status in new[] { "400", "401", "403", "404", "409", "429", "503" })
            Assert.NotNull(Operation(document, "createPlaylistChallenge")["responses"]![status]);
    }
}
