using System.Net;
using System.Net.Http.Json;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.IntegrationTests.Daily;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace InSeconds.IntegrationTests.Playlists;

/// <summary>
/// Jouer un défi sur playlist par HTTP, **sans cookie** : lire le défi, demander les extraits, répondre. Rien n'est écrit pour le joueur (pas de partie), rien
/// n'identifie un morceau avant la réponse (piège 31) et la correction suit le barème du défi du jour.
/// </summary>
public class PlayPlaylistChallengeTests(PostgresFixture postgres) : IAsyncLifetime
{
    private readonly ScriptedPlaylistSource _deezer = new();
    private GameApi _game = null!;
    private HttpClient _anonymous = null!;
    private string _code = null!;

    public async ValueTask InitializeAsync()
    {
        _game = await GameApi.CreateAsync(
            await postgres.CreateDatabaseAsync(), tracks: 0, settings: null,
            services =>
            {
                services.RemoveAll<IPlaylistSource>();
                services.AddSingleton<IPlaylistSource>(_deezer);
            });
        _anonymous = _game.Api.CreateClient();
        var creator = await _game.NewPlayerAsync("Alice");
        _code = await AddChallengeAsync(creator.Id);
    }

    public ValueTask DisposeAsync() => _game.DisposeAsync();

    /// <summary>Un défi de cinq morceaux : « Artiste N », « Titre N (Live) » affiché « Titre N », numérotés de 1 à 5.</summary>
    private async Task<string> AddChallengeAsync(Guid creatorId)
    {
        using var scope = _game.Api.Services.CreateScope();
        var code = ChallengeCode.Generate();
        var tracks = Enumerable.Range(1, 5).Select(i => new PlaylistTrack(i, $"Artiste {i}", $"Titre {i} (Live)", $"Titre {i}", $"https://cdn.example/c{i}.jpg")).ToList();
        scope.ServiceProvider.GetRequiredService<IChallengeStore>().Add(Challenge.Create(code, creatorId, 42, "Soirée 90s", 7, tracks, new DateTimeOffset(2026, 12, 1, 0, 0, 0, TimeSpan.Zero)));
        await scope.ServiceProvider.GetRequiredService<InSeconds.Api.Infrastructure.Persistence.InSecondsDbContext>().SaveChangesAsync(Ct);
        return code;
    }

    private Task<HttpResponseMessage> AnswerAsync(int position, decimal seconds, string? artist, string? title, string? code = null, HttpClient? client = null) =>
        (client ?? _anonymous).PostAsJsonAsync($"/api/playlists/{code ?? _code}/answers", new SubmitPlaylistAnswer(position, seconds, artist, title), Ct);

    private async Task<PlaylistAnswerResponse> AnsweredAsync(int position, decimal seconds, string? artist, string? title)
    {
        var response = await AnswerAsync(position, seconds, artist, title);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<PlaylistAnswerResponse>(Ct))!;
    }

    // --- lire le défi ---

    [Fact]
    public async Task Lecture_SansCookie_RendLeTitre_LeNombreDeMorceaux_EtLeBareme()
    {
        var response = await _anonymous.GetAsync($"/api/playlists/{_code}", Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var view = (await response.Content.ReadFromJsonAsync<PlaylistChallengeView>(Ct))!;
        Assert.Equal((_code, "Soirée 90s", 5), (view.Code, view.PlaylistTitle, view.TrackCount));
        Assert.Equal([0.5m, 1m, 1.5m, 2m, 3m, 5m, 10m], view.AllowedDurationsSeconds);
        Assert.Equal((0.5m, 1000), (view.DurationScores[0].Seconds, view.DurationScores[0].Score));
    }

    [Fact]
    public async Task Lecture_LeCodeSAccepteEnMinuscules_EtAvecDesEspaces()
    {
        Assert.Equal(HttpStatusCode.OK, (await _anonymous.GetAsync($"/api/playlists/{_code.ToLowerInvariant()}", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await _anonymous.GetAsync($"/api/playlists/%20{_code}%20", Ct)).StatusCode);
    }

    [Theory]
    [InlineData("ZZZZZZZZ")]
    [InlineData("abc")]
    [InlineData("ABCD2340")]
    public async Task Lecture_UnCodeInconnuOuMalEcrit_404_ToujoursLeMemeCode(string code)
    {
        foreach (var path in new[] { $"/api/playlists/{code}", $"/api/playlists/{code}/previews" })
        {
            var response = await _anonymous.GetAsync(path, Ct);

            Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
            Assert.Equal(PlaylistsErrorCodes.ChallengeNotFound, await CodeOfAsync(response));
        }
    }

    [Fact]
    public async Task Piege31_LaLectureEtLesExtraits_NeDisentRienDesMorceaux()
    {
        var challenge = await (await _anonymous.GetAsync($"/api/playlists/{_code}", Ct)).Content.ReadAsStringAsync(Ct);
        var previews = await (await _anonymous.GetAsync($"/api/playlists/{_code}/previews", Ct)).Content.ReadAsStringAsync(Ct);

        foreach (var body in new[] { challenge, previews })
        {
            Assert.DoesNotContain("Artiste", body, StringComparison.Ordinal);
            Assert.DoesNotContain("Titre", body, StringComparison.Ordinal);
            Assert.DoesNotContain("cover", body, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("deezerTrackId", body, StringComparison.OrdinalIgnoreCase);
        }
    }

    // --- les extraits ---

    [Fact]
    public async Task Extraits_UneAdresseParRang_EtVidePourUnMorceauSansExtrait()
    {
        _deezer.WithoutPreview.Add(3);

        var response = await _anonymous.GetFromJsonAsync<PlaylistPreviewsResponse>($"/api/playlists/{_code}/previews", Ct);

        Assert.Equal([1, 2, 3, 4, 5], response!.Tracks.Select(t => t.Position));
        Assert.All(response.Tracks.Where(t => t.Position != 3), t => Assert.StartsWith("https://cdn.example/p", t.PreviewUrl, StringComparison.Ordinal));
        Assert.Equal(string.Empty, response.Tracks.Single(t => t.Position == 3).PreviewUrl);
    }

    [Fact]
    public async Task Piege16_Extraits_DeezerQuiNeRepondPas_Donne503_JamaisUneAdresseVide()
    {
        _deezer.UnavailablePreview.Add(2);

        var response = await _anonymous.GetAsync($"/api/playlists/{_code}/previews", Ct);

        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        Assert.Contains("playlists.deezer_unavailable", await response.Content.ReadAsStringAsync(Ct), StringComparison.Ordinal);
    }

    // --- répondre ---

    [Fact]
    public async Task Reponse_ArtisteEtTitreJustes_AuPlusCourtPalier_1000Points_Et_LeMorceauEstRevele()
    {
        var answer = await AnsweredAsync(2, 0.5m, "Artiste 2", "Titre 2");

        Assert.Equal((true, true, 1000), (answer.ArtistCorrect, answer.TitleCorrect, answer.Score));
        Assert.Equal(("Artiste 2", "Titre 2", 2L, "https://cdn.example/c2.jpg", 0.5m), (answer.CorrectArtist, answer.CorrectTitle, answer.DeezerTrackId, answer.CoverUrl, answer.ListenedSeconds));
    }

    [Theory]
    [InlineData("artiste 4", "TITRE 4", true, true)] // casse
    [InlineData("Artiste 4", "Titre 4 (Live)", true, true)] // le titre brut de Deezer
    [InlineData("Artist 4", "Titr 4", true, true)] // une faute de frappe
    [InlineData("Artiste 4", "Autre chose", true, false)]
    [InlineData("Quelqu'un d'autre", "Titre 4", false, true)]
    [InlineData("Personne", "Rien", false, false)]
    public async Task Reponse_LaCorrectionSepareArtisteEtTitre_AvecLaToleranceDuDefiDuJour(string artist, string title, bool artistOk, bool titleOk)
    {
        var answer = await AnsweredAsync(4, 1m, artist, title);

        Assert.Equal((artistOk, titleOk), (answer.ArtistCorrect, answer.TitleCorrect));
    }

    [Theory]
    [InlineData(0.5, true, true, 1000)]
    [InlineData(2, true, true, 550)]
    [InlineData(10, true, true, 100)]
    [InlineData(1, true, false, 425)] // la moitié : un seul des deux trouvé
    [InlineData(1, false, false, 0)]
    public async Task Reponse_LePointsSuiventLeBaremeDuDefiDuJour(double seconds, bool artistOk, bool titleOk, int expected)
    {
        var answer = await AnsweredAsync(1, (decimal)seconds, artistOk ? "Artiste 1" : "?", titleOk ? "Titre 1" : "?");

        Assert.Equal(expected, answer.Score);
    }

    [Fact]
    public async Task Reponse_UnMorceauPasse_ZeroPoint_MaisLeMorceauSeDevoile()
    {
        var answer = await AnsweredAsync(5, 0, null, null);

        Assert.Equal((false, false, 0, "Artiste 5"), (answer.ArtistCorrect, answer.TitleCorrect, answer.Score, answer.CorrectArtist));
    }

    [Theory]
    [InlineData(0, 1)] // aucun morceau 0
    [InlineData(6, 1)] // le défi n'en a que cinq
    [InlineData(1, 0.7)] // pas un palier
    [InlineData(1, -1)]
    public async Task Reponse_UnMorceauHorsDefiOuUneDureeQuiNEstPasUnPalier_400(int position, double seconds)
    {
        var response = await AnswerAsync(position, (decimal)seconds, "Artiste 1", "Titre 1");

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Reponse_UnePositionOuUneDureeInvalide_PorteLeCodeDeLAPI()
    {
        var response = await AnswerAsync(6, 1, "Artiste 1", "Titre 1");

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(PlaylistsErrorCodes.InvalidAnswer, await CodeOfAsync(response));
    }

    [Fact]
    public async Task Reponse_UnTexteTropLong_400()
    {
        Assert.Equal(HttpStatusCode.BadRequest, (await AnswerAsync(1, 1, new string('a', 201), "Titre 1")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await AnswerAsync(1, 1, "Artiste 1", new string('a', 301))).StatusCode);
    }

    [Fact]
    public async Task Reponse_UnCodeInconnu_404()
    {
        var response = await AnswerAsync(1, 1, "Artiste 1", "Titre 1", code: "ZZZZZZZZ");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal(PlaylistsErrorCodes.ChallengeNotFound, await CodeOfAsync(response));
    }

    [Fact]
    public async Task Reponse_UnInviteConnecte_JoueAussi_SansRienEcrireePourLui()
    {
        var guest = await _game.NewPlayerAsync();

        var response = await AnswerAsync(1, 1, "Artiste 1", "Titre 1", client: guest.Client);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        // Pas de partie, pas de série, pas de score : le défi ne compte pour rien.
        Assert.Equal(0L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM daily.sessions"));
        Assert.Equal(0L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM daily.answers"));
        Assert.Equal(0L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM daily.streaks"));
    }

    [Fact]
    public async Task Reponse_TientAJourLaDateDeDerniereParty_ReferenceDeLaPurge()
    {
        Assert.Equal(0L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_challenges WHERE last_played_at IS NOT NULL"));

        await AnsweredAsync(1, 1, "Artiste 1", "Titre 1");

        Assert.Equal(1L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_challenges WHERE last_played_at IS NOT NULL"));
    }

    [Fact]
    public async Task Bareme_EstCeluiDuDefiDuJour_Paliers()
    {
        var daily = (await _game.Api.CreateClient().GetFromJsonAsync<System.Text.Json.Nodes.JsonObject>("/api/daily/settings", Ct))!;
        var view = (await _anonymous.GetFromJsonAsync<PlaylistChallengeView>($"/api/playlists/{_code}", Ct))!;

        Assert.Equal(
            daily["allowedDurationsSeconds"]!.AsArray().Select(n => n!.GetValue<decimal>()),
            view.AllowedDurationsSeconds);
    }

    [Fact]
    public async Task Bareme_SuitLesReglagesDuDefiDuJour_ALaChaud()
    {
        await _game.SetSettingAsync("Daily:AllowedDurationsSeconds", "[1,2]");
        await _game.SetSettingAsync("Daily:DurationScores", """[{"seconds":1,"score":500},{"seconds":2,"score":200}]""");

        var view = (await _anonymous.GetFromJsonAsync<PlaylistChallengeView>($"/api/playlists/{_code}", Ct))!;
        var half = await _anonymous.PostAsJsonAsync($"/api/playlists/{_code}/answers", new { position = 1, listenedSeconds = 1, artist = "Artiste 1", title = "Titre 1" }, Ct);
        var refused = await _anonymous.PostAsJsonAsync($"/api/playlists/{_code}/answers", new { position = 1, listenedSeconds = 0.5, artist = "Artiste 1", title = "Titre 1" }, Ct);

        Assert.Equal([1m, 2m], view.AllowedDurationsSeconds);
        Assert.Equal(500, (await half.Content.ReadFromJsonAsync<PlaylistAnswerResponse>(Ct))!.Score);
        Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
    }

    private static async Task<string?> CodeOfAsync(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<ProblemDetails>(Ct))!.Extensions["code"]?.ToString();

    private static CancellationToken Ct => TestContext.Current.CancellationToken;
}
