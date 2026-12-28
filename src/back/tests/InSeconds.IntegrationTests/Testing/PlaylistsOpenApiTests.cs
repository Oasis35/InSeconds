namespace InSeconds.IntegrationTests.Testing;

/// <summary>Document OpenAPI du module Playlists (les défis sur playlist) : servi par l'hôte de test seulement, pour générer le client NSwag du front.</summary>
public class PlaylistsOpenApiTests(PostgresFixture postgres) : OpenApiDocumentTests(postgres, "playlists")
{
    [Fact]
    public async Task L_hote_de_test_sert_le_document_du_module_Playlists()
    {
        var document = await ReadDocumentAsync();

        Assert.Equal(["abandonPlaylistSession", "addPlaylistTrack", "createHandMadePlaylistChallenge", "createPlaylistChallenge", "deleteAdminDeletedPlaylist", "deletePlaylist", "deletePlaylistImport", "editHandMadePool", "endPlaylistGroupChallenge", "getAdminPlayerPlaylists", "getAdminPlaylist", "getAdminPlaylistActivity", "getAdminPlaylistHistory", "getAdminPlaylistRun", "getHandMadePool", "getMyPlaylists", "getPlaylistChallenge", "getPlaylistCreatorGroups", "getPlaylistDeletionImpact", "getPlaylistGroupChallengeDetail", "getPlaylistGroupChallenges", "getPlaylistImports", "getPlaylistPreviews", "getUnavailablePlaylistTracks", "listAdminDeletedPlaylists", "listAdminPlaylists", "maskAdminPlaylistTitle", "openPlaylistGroupChallenge", "preparePlaylist", "redrawPlaylistChallenge", "refreshAdminPlaylist", "reportPlaylistProblem", "requestPlaylistHint", "searchHandMadeTracks", "searchPlaylistTracks", "startPlaylistImport", "startPlaylistSession", "submitPlaylistAnswer", "unmaskAdminPlaylistTitle", "updatePlaylistListening"], OperationIds(document).Order(StringComparer.Ordinal));
        // Les routes du jeu, plus l'écran Playlists de l'admin (`/api/admin/playlists`).
        Assert.All(document["paths"]!.AsObject().Select(p => p.Key), path => Assert.True(path.StartsWith("/api/playlists", StringComparison.Ordinal) || path.StartsWith("/api/admin/playlists", StringComparison.Ordinal)));
        Assert.NotNull(Operation(document, "getAdminPlaylist")["responses"]!["404"]);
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
    public async Task Le_nouveau_tirage_est_reserve_a_son_createur_et_declare_ses_refus()
    {
        var document = await ReadDocumentAsync();

        Assert.Null(Operation(document, "redrawPlaylistChallenge")["requestBody"]);
        foreach (var status in new[] { "401", "403", "404", "409", "429", "503" })
            Assert.NotNull(Operation(document, "redrawPlaylistChallenge")["responses"]![status]);
    }

    [Fact]
    public async Task La_lecture_du_defi_et_des_extraits_est_publique_et_declare_son_404()
    {
        var document = await ReadDocumentAsync();

        foreach (var id in new[] { "getPlaylistChallenge", "getPlaylistPreviews" })
        {
            Assert.Null(Operation(document, id)["requestBody"]);
            Assert.NotNull(Operation(document, id)["responses"]!["404"]);
            Assert.Null(Operation(document, id)["security"]);
        }
        Assert.NotNull(Operation(document, "getPlaylistPreviews")["responses"]!["503"]);
    }

    [Fact]
    public async Task La_partie_exige_une_identite_et_declare_ses_refus()
    {
        var document = await ReadDocumentAsync();

        foreach (var id in new[] { "startPlaylistSession", "updatePlaylistListening", "requestPlaylistHint", "submitPlaylistAnswer" })
        {
            Assert.NotNull(Operation(document, id)["responses"]!["401"]);
            Assert.NotNull(Operation(document, id)["responses"]!["404"]);
            Assert.NotNull(Operation(document, id)["responses"]!["429"]);
        }
        foreach (var id in new[] { "updatePlaylistListening", "requestPlaylistHint", "submitPlaylistAnswer" })
        {
            Assert.NotNull(Operation(document, id)["requestBody"]);
            Assert.NotNull(Operation(document, id)["responses"]!["409"]);
        }
        Assert.NotNull(Operation(document, "startPlaylistSession")["responses"]!["503"]);
    }

    [Fact]
    public async Task Retrouver_un_morceau_perdu_est_reserve_au_createur_et_declare_ses_refus()
    {
        var document = await ReadDocumentAsync();

        Assert.Null(Operation(document, "searchPlaylistTracks")["requestBody"]);
        Assert.NotNull(Operation(document, "addPlaylistTrack")["requestBody"]);
        foreach (var id in new[] { "searchPlaylistTracks", "addPlaylistTrack" })
            foreach (var status in new[] { "401", "403", "404", "409", "429", "503" })
                Assert.NotNull(Operation(document, id)["responses"]![status]);
    }

    [Fact]
    public async Task Les_titres_indisponibles_sont_reserves_au_createur_et_declarent_leurs_refus()
    {
        var document = await ReadDocumentAsync();

        Assert.Null(Operation(document, "getUnavailablePlaylistTracks")["requestBody"]);
        foreach (var status in new[] { "401", "403", "404", "429" })
            Assert.NotNull(Operation(document, "getUnavailablePlaylistTracks")["responses"]![status]);
    }

    [Fact]
    public async Task La_suppression_est_reservee_au_createur_et_declare_ses_refus()
    {
        var document = await ReadDocumentAsync();

        Assert.Null(Operation(document, "deletePlaylist")["requestBody"]);
        foreach (var id in new[] { "deletePlaylist", "getPlaylistDeletionImpact" })
            foreach (var status in new[] { "401", "403", "404", "429" })
                Assert.NotNull(Operation(document, id)["responses"]![status]);
        Assert.NotNull(Operation(document, "deleteAdminDeletedPlaylist")["responses"]!["404"]);
    }
}
