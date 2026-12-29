using System.Net.Http.Json;
using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Testing.MusicBrainz;
using Microsoft.Extensions.DependencyInjection;
using static InSeconds.IntegrationTests.Catalogue.CatalogueApi;

namespace InSeconds.IntegrationTests.Catalogue;

/// <summary>La ligne MusicBrainz de l'écran « Sources » : ce qui est vérifié, ce qui attend, et « Vérifier ».</summary>
public class PoolYearCheckTests(PostgresFixture postgres) : IAsyncLifetime
{
    private const string Sources = "/api/admin/catalogue/sources";

    private CatalogueApi _app = null!;

    public async ValueTask InitializeAsync()
    {
        _app = CatalogueApi.Create(await postgres.CreateDatabaseAsync());
        _ = _app.Api.Server;
    }

    public ValueTask DisposeAsync() => _app.DisposeAsync();

    private Task<int> InsertAsync(string artist, string? isrc, bool disabled = false) => _app.Api.ScalarAsync<int>(
        "INSERT INTO catalogue.tracks (id, deezer_track_id, artist, title, release_year, preview_status, created_at, updated_at, isrc, disabled_at) " +
        $"VALUES (nextval('catalogue.tracks_hilo'), {Math.Abs(artist.GetHashCode())}, '{artist}', 'Titre', 2008, 1, now(), now(), " +
        $"{(isrc is null ? "NULL" : $"'{isrc}'")}, {(disabled ? "now()" : "NULL")}) RETURNING id")!;

    private async Task<MusicBrainzSourceStatus> StatusAsync() =>
        (await _app.Admin().GetFromJsonAsync<SourcesResponse>(Sources, Ct))!.MusicBrainz;

    [Fact]
    public async Task Lecture_CompteLesVerifiesEtListeCeuxQuiAttendent()
    {
        var waiting = await InsertAsync("Abba", "SEAYD7601020");
        var withoutCode = await InsertAsync("Queen", null);
        var done = await InsertAsync("Zz Top", "USWB18300001");
        await InsertAsync("Désactivé", null, disabled: true);
        await _app.Api.ExecuteAsync($"UPDATE catalogue.tracks SET music_brainz_checked_at = now() WHERE id = {done}");
        var before = await StatusAsync();

        Assert.True(before.Enabled);
        // La base de départ a ses propres morceaux, sans réponse eux aussi.
        Assert.Equal(before.PoolTotal - before.Waiting.Count, before.PoolChecked);
        Assert.Equal(1, before.LastCheckedCount);
        Assert.NotNull(before.LastCheckedAt);
        Assert.Contains(new UncheckedTrack(waiting, "Abba", "Titre", true), before.Waiting);
        Assert.Contains(new UncheckedTrack(withoutCode, "Queen", "Titre", false), before.Waiting);
        Assert.DoesNotContain(before.Waiting, t => t.Id == done || t.Artist == "Désactivé");
    }

    [Fact]
    public async Task Verifier_DemandeLesMorceauxEnAttente_EtCorrigeLAnnee()
    {
        var track = await InsertAsync("Abba", "SEAYD7601020");
        _app.Api.Services.GetRequiredService<FakeMusicBrainzState>().Years["SEAYD7601020"] = 1976;

        var response = await _app.Admin().PostAsync($"{Sources}/musicbrainz", null, Ct);
        var queued = (await response.Content.ReadFromJsonAsync<VerifyMusicBrainzResponse>(Ct))!.Queued;
        await Waiting.MessagesHandledAsync(_app.Api, Ct);

        Assert.True(queued >= 1);
        Assert.Equal(1976, await _app.Api.ScalarAsync<int>($"SELECT release_year::int FROM catalogue.tracks WHERE id = {track}"));
        Assert.DoesNotContain((await StatusAsync()).Waiting, t => t.Id == track);
    }
}
