using System.Net;
using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Modules.Catalogue.Contracts;
using static InSeconds.IntegrationTests.Catalogue.CatalogueApi;

namespace InSeconds.IntegrationTests.Catalogue;

/// <summary>Le sas face au catalogue : le morceau proche dans la liste, et les morceaux de l'artiste d'un candidat.</summary>
public class CandidateArtistTracksTests(PostgresFixture postgres) : IAsyncLifetime
{
    private const string Candidates = "/api/admin/catalogue/candidates";

    private CatalogueApi _app = null!;

    public async ValueTask InitializeAsync()
    {
        _app = CatalogueApi.Create(await postgres.CreateDatabaseAsync());
        _ = _app.Api.Server;
    }

    public ValueTask DisposeAsync() => _app.DisposeAsync();

    private Task InsertTrackAsync(int id, string artist, string title, string? isrc = null) => _app.Api.ExecuteAsync(
        "INSERT INTO catalogue.tracks (id, deezer_track_id, artist, title, preview_status, created_at, isrc) " +
        $"VALUES ({id}, {9000 + id}, '{artist}', '{title}', 1, now(), {(isrc is null ? "NULL" : $"'{isrc}'")})");

    private Task InsertCandidateAsync(int id, string artist, string title, string? isrc = null, bool dismissed = false) => _app.Api.ExecuteAsync(
        "INSERT INTO catalogue.candidates (id, deezer_track_id, status, artist, title, preview_status, created_at, isrc, dismissed_at) " +
        $"VALUES ({id}, {5000 + id}, 1, '{artist}', '{title}', 1, now(), {(isrc is null ? "NULL" : $"'{isrc}'")}, {(dismissed ? "now()" : "NULL")})");

    private async Task<IReadOnlyList<CandidateItem>> ListAsync() =>
        (await _app.Admin().GetFromJsonAsync<List<CandidateItem>>(Candidates, Ct))!;

    private async Task<IReadOnlyList<ArtistTrack>> ArtistTracksAsync(int candidateId) =>
        (await _app.Admin().GetFromJsonAsync<CandidateArtistTracks>($"{Candidates}/{candidateId}/artist-tracks", Ct))!.Tracks;

    [Fact]
    public async Task Liste_SignaleUneAutreVersionDuPool_PuisDuSas_EtRienPourUnArtisteNouveau()
    {
        await InsertTrackAsync(1, "Aya", "Djadja (Remix)");
        await InsertCandidateAsync(101, "Aya", "Djadja");
        await InsertCandidateAsync(102, "Boney", "Sunny");
        await InsertCandidateAsync(103, "Boney", "Sunny (Live)");
        await InsertCandidateAsync(104, "Gala", "Freed");

        var list = (await ListAsync()).ToDictionary(c => c.Id);

        Assert.Equal(new SimilarTrack("Djadja (Remix)", InSas: false), list[101].Similar);
        Assert.Equal(new SimilarTrack("Sunny (Live)", InSas: true), list[102].Similar);
        Assert.Null(list[104].Similar);
        Assert.Equal(1, list[101].ArtistPoolTrackCount);
    }

    [Fact]
    public async Task ArtistTracks_LesProchesDAbord_AvecLUsage_EtSansLesAutresArtistes()
    {
        await InsertTrackAsync(1, "Aya", "Copines");
        await InsertTrackAsync(2, "Aya", "Djadja (Remix)");
        await InsertTrackAsync(3, "Autre", "Djadja");
        await InsertTrackAsync(4, "Aya Feat Lui", "Autre nom", "FRAAA0000001");
        await InsertCandidateAsync(101, "Aya", "Djadja", "FRAAA0000001");
        await InsertCandidateAsync(102, "Aya", "Djadja (Live)");
        await InsertCandidateAsync(103, "Aya", "Djadja (Écarté)", dismissed: true);
        _app.Usage.Set(1, new TrackUsage(new DateOnly(2026, 10, 3), 2, null, false));

        var tracks = await ArtistTracksAsync(101);

        Assert.Equal(["Autre nom", "Djadja (Remix)", "Djadja (Live)", "Copines"], tracks.Select(t => t.Title));
        Assert.Equal(["recording", "title", "title", null], tracks.Select(t => t.Match));
        Assert.Equal([false, false, true, false], tracks.Select(t => t.InSas));
        Assert.Equal(2, tracks[3].UsageCount);
        Assert.Equal(new DateOnly(2026, 10, 3), tracks[3].LastUsedDate);
        Assert.Null(tracks[0].LastUsedDate);
    }

    [Fact]
    public async Task Liste_UnEcarteGardeLaComparaisonParIsrc()
    {
        await InsertTrackAsync(1, "Autre nom", "Autre titre", "FRAAA0000002");
        await InsertCandidateAsync(101, "Aya", "Djadja", "FRAAA0000002", dismissed: true);

        var list = await ListAsync();

        Assert.Equal(new SimilarTrack("Autre titre", InSas: false), Assert.Single(list).Similar);
    }

    [Fact]
    public async Task ArtistTracks_CandidatInconnu_404()
    {
        var response = await _app.Admin().GetAsync($"{Candidates}/999/artist-tracks", Ct);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task ArtistTracks_CandidatPasEncoreLu_ListeVide()
    {
        await _app.Api.ExecuteAsync(
            "INSERT INTO catalogue.candidates (id, deezer_track_id, status, preview_status, created_at) VALUES (101, 5101, 0, 0, now())");

        Assert.Empty(await ArtistTracksAsync(101));
    }
}
