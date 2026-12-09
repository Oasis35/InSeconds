namespace InSeconds.IntegrationTests.Testing;

/// <summary>Document OpenAPI du module Playlists (les défis sur playlist) : servi par l'hôte de test seulement, pour générer le client NSwag du front.</summary>
public class PlaylistsOpenApiTests(PostgresFixture postgres) : OpenApiDocumentTests(postgres, "playlists")
{
    [Fact]
    public async Task L_hote_de_test_sert_le_document_du_module_Playlists()
    {
        var document = await ReadDocumentAsync();

        Assert.Equal(["createPlaylistChallenge", "getPlaylistChallenge", "getPlaylistPreviews", "submitPlaylistAnswer"], OperationIds(document).Order(StringComparer.Ordinal));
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

    [Fact]
    public async Task Les_routes_de_jeu_sont_publiques_et_declarent_leur_404()
    {
        var document = await ReadDocumentAsync();

        foreach (var id in new[] { "getPlaylistChallenge", "getPlaylistPreviews" })
            Assert.Null(Operation(document, id)["requestBody"]);
        Assert.NotNull(Operation(document, "submitPlaylistAnswer")["requestBody"]);
        foreach (var id in new[] { "getPlaylistChallenge", "getPlaylistPreviews", "submitPlaylistAnswer" })
        {
            Assert.NotNull(Operation(document, id)["responses"]!["404"]);
            Assert.Null(Operation(document, id)["security"]);
        }
        Assert.NotNull(Operation(document, "submitPlaylistAnswer")["responses"]!["400"]);
    }
}
