using System.Net;
using System.Net.Http.Json;
using System.Text;
using Microsoft.Extensions.DependencyInjection;
using InSeconds.Api.Modules.Catalogue.Application;
using static InSeconds.IntegrationTests.Catalogue.CatalogueApi;

namespace InSeconds.IntegrationTests.Catalogue;

/// <summary>
/// L'écran « Sources » : les playlists Deezer suivies (vérifiées chez Deezer avant d'être suivies), la répartition du pool par années, et le rythme
/// des suggestions. Le faux Deezer répond à <c>/playlist/{id}</c> par ce que chaque test pose.
/// </summary>
public class SourcesTests(PostgresFixture postgres) : IAsyncLifetime
{
    private const string Sources = "/api/admin/catalogue/sources";

    private CatalogueApi _app = null!;

    public async ValueTask InitializeAsync()
    {
        _app = CatalogueApi.Create(await postgres.CreateDatabaseAsync());
        _ = _app.Api.Server;
    }

    public ValueTask DisposeAsync() => _app.DisposeAsync();

    /// <summary>Deezer répond à <c>/playlist/{id}</c> avec ce corps (200).</summary>
    private void ServePlaylistInfo(long id, string body) =>
        _app.Deezer.Intercept = (request, _) => Task.FromResult<HttpResponseMessage?>(
            request.RequestUri!.AbsolutePath == $"/playlist/{id}"
                ? new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(body, Encoding.UTF8, "application/json") }
                : null);

    private Task<HttpResponseMessage> PostAsync(string path, string input) => _app.Admin().PostAsJsonAsync(path, new PlaylistRequest(input), Ct);

    private async Task<SourcesResponse> GetAsync() => (await _app.Admin().GetFromJsonAsync<SourcesResponse>(Sources, Ct))!;

    [Fact]
    public async Task Lecture_RendLaPlaylistDeDepart_LaJaugeEtLesReglages()
    {
        var sources = await GetAsync();

        var playlist = Assert.Single(sources.Playlists);
        Assert.Equal(5310238702, playlist.PlaylistId);
        Assert.Equal("Top Hits 2015", playlist.Title);
        Assert.Null(playlist.LastReadAt);
        Assert.False(sources.Enabled);
        Assert.Equal(SuggestionOptions.DefaultPerRun, sources.PerRun);
        Assert.Equal(PoolBalance.Bands.Count, sources.Pool.Bands.Count);
        Assert.Equal(PoolBalance.DefaultTargets, sources.Pool.Bands.Select(b => b.TargetPercent));
    }

    [Fact]
    public async Task Lecture_CompteLesCandidatsSansFans_EcartesEtIntrouvablesExclus()
    {
        await _app.Api.ExecuteAsync(
            "INSERT INTO catalogue.candidates (id, deezer_track_id, status, preview_status, artist_fans, dismissed_at, created_at) VALUES " +
            "(nextval('catalogue.candidates_hilo'), 1, 1, 1, NULL, NULL, now()), " +      // lu, sans fans : compté
            "(nextval('catalogue.candidates_hilo'), 2, 1, 1, 10, NULL, now()), " +        // ses fans sont connus
            "(nextval('catalogue.candidates_hilo'), 3, 1, 1, NULL, now(), now()), " +     // écarté
            "(nextval('catalogue.candidates_hilo'), 4, 2, 0, NULL, NULL, now()), " +      // introuvable chez Deezer
            "(nextval('catalogue.candidates_hilo'), 5, 0, 0, NULL, NULL, now())");        // pas encore lu : sa lecture normale suffit

        Assert.Equal(1, (await GetAsync()).CandidatesWithoutFans);
    }

    private async Task<CatalogueApi> CreateYoutubeAppAsync(params (string Key, string Value)[] settings)
    {
        var app = CatalogueApi.Create(await postgres.CreateDatabaseAsync(), settings.ToDictionary(s => s.Key, s => s.Value));
        _ = app.Api.Server;
        return app;
    }

    [Fact]
    public async Task GetSources_PorteLEtatYouTube()
    {
        // Par defaut : cle de test presente, les deux interrupteurs fermes, rien en attente ni cherche.
        var initial = (await GetAsync()).Youtube;
        Assert.Equal(new YoutubeSourceStatus(true, false, false, 0, 0), initial);

        // Cle absente.
        await using (var noKey = await CreateYoutubeAppAsync(("YouTube:ApiKey", "")))
            Assert.False((await noKey.Admin().GetFromJsonAsync<SourcesResponse>(Sources, Ct))!.Youtube.Configured);

        // Les deux interrupteurs, separement.
        await using (var general = await CreateYoutubeAppAsync(("Catalogue:Youtube:Enabled", "true")))
        {
            var status = (await general.Admin().GetFromJsonAsync<SourcesResponse>(Sources, Ct))!.Youtube;
            Assert.True(status.Enabled);
            Assert.False(status.FindClipsEnabled);
        }

        await using var open = await CreateYoutubeAppAsync(("Catalogue:Youtube:Enabled", "true"), ("Catalogue:Youtube:FindClipsEnabled", "true"));
        await open.Api.ExecuteAsync(
            "INSERT INTO catalogue.candidates (id, deezer_track_id, status, artist, title, preview_status, created_at) VALUES " +
            "(nextval('catalogue.candidates_hilo'), 1, 1, 'A', 'T', 1, now()), (nextval('catalogue.candidates_hilo'), 2, 1, 'B', 'U', 1, now())");
        open.Api.Services.GetRequiredService<SearchQuotaGate>().RecordSearch();
        open.Api.Services.GetRequiredService<SearchQuotaGate>().RecordSearch();

        var full = (await open.Admin().GetFromJsonAsync<SourcesResponse>(Sources, Ct))!.Youtube;

        Assert.Equal(new YoutubeSourceStatus(true, true, true, 2, 2), full);
        Assert.Empty(open.Api.FakeYouTube.Requests);
    }

    [Fact]
    public async Task Jauge_CompteLesMorceauxActifsParTrancheDAnnees()
    {
        await _app.AddAsync(101);
        await _app.AddAsync(102);
        await _app.AddAsync(103);
        await _app.Api.ExecuteAsync("UPDATE catalogue.tracks SET release_year = 2005 WHERE deezer_track_id = 101");
        await _app.Api.ExecuteAsync("UPDATE catalogue.tracks SET release_year = 2016 WHERE deezer_track_id = 102");
        await _app.Api.ExecuteAsync("UPDATE catalogue.tracks SET release_year = 2016, disabled_at = now() WHERE deezer_track_id = 103");

        var pool = (await GetAsync()).Pool;

        Assert.Equal(2, pool.Total);
        Assert.Equal(1, pool.Bands[0].Count);
        Assert.Equal(1, pool.Bands[2].Count);
        Assert.Equal(50, pool.Bands[2].Percent);
    }

    [Fact]
    public async Task Verifier_LitLeTitreEtLaTailleChezDeezer_SansSuivre()
    {
        ServePlaylistInfo(888, """{"id":888,"title":"Hits France 2020","nb_tracks":50}""");

        var response = await PostAsync($"{Sources}/playlists/check", "https://www.deezer.com/fr/playlist/888?utm_source=x");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var checkedPlaylist = (await response.Content.ReadFromJsonAsync<CheckedPlaylist>(Ct))!;
        Assert.Equal(new CheckedPlaylist(888, "Hits France 2020", 50, false), checkedPlaylist);
        Assert.Single((await GetAsync()).Playlists);
    }

    [Theory]
    [InlineData("pas une playlist")]
    [InlineData("https://www.deezer.com/fr/album/888")]
    [InlineData("")]
    public async Task Verifier_UneEntreeIllisible_Est400(string input)
    {
        var response = await PostAsync($"{Sources}/playlists/check", input);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("catalogue.playlist_invalid", await ProblemCode(response));
    }

    [Fact]
    public async Task Verifier_PlaylistAbsenteChezDeezer_Est422()
    {
        ServePlaylistInfo(888, """{"error":{"type":"DataException","message":"no data","code":800}}""");

        var response = await PostAsync($"{Sources}/playlists/check", "888");

        Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode);
        Assert.Equal("catalogue.playlist_not_found", await ProblemCode(response));
    }

    [Fact]
    public async Task Piege16_Verifier_DeezerOccupe_Est503EtNeDitJamaisQuElleEstAbsente()
    {
        ServePlaylistInfo(888, """{"error":{"type":"Exception","message":"Quota limit exceeded","code":4}}""");

        var response = await PostAsync($"{Sources}/playlists/check", "888");

        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        Assert.Equal("catalogue.deezer_unavailable", await ProblemCode(response));
    }

    private const string ShortLink = "https://link.deezer.com/s/358V8tPOndvs5XFfLCmLq";

    /// <summary>Le lien court répond par les deux redirections réelles de Deezer ; <c>/playlist/{id}</c> rend la playlist.</summary>
    private void ServeShortLink(string target, long playlistId, string playlistBody) =>
        _app.Deezer.Intercept = (request, _) =>
        {
            var uri = request.RequestUri!;
            if (uri.Host == "link.deezer.com")
            {
                var location = uri.AbsolutePath.StartsWith("/s/", StringComparison.Ordinal) ? "https://link.deezer.com/?dest=x" : target;
                var redirect = new HttpResponseMessage(HttpStatusCode.MovedPermanently);
                redirect.Headers.Location = new Uri(location);
                return Task.FromResult<HttpResponseMessage?>(redirect);
            }

            return Task.FromResult<HttpResponseMessage?>(uri.AbsolutePath == $"/playlist/{playlistId}"
                ? new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(playlistBody, Encoding.UTF8, "application/json") }
                : null);
        };

    [Fact]
    public async Task Verifier_UnLienCourtDeezer_RetrouveLaPlaylist()
    {
        ServeShortLink("https://www.deezer.com/playlist/888?host=1&utm_source=user_sharing", 888, """{"id":888,"title":"Hits France 2020","nb_tracks":50}""");

        var response = await PostAsync($"{Sources}/playlists/check", ShortLink);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(new CheckedPlaylist(888, "Hits France 2020", 50, false), await response.Content.ReadFromJsonAsync<CheckedPlaylist>(Ct));
    }

    [Fact]
    public async Task Suivre_UnLienCourtDeezer_SuitLaPlaylist()
    {
        ServeShortLink("https://www.deezer.com/fr/playlist/888", 888, """{"id":888,"title":"Hits France 2020","nb_tracks":50}""");

        var response = await PostAsync($"{Sources}/playlists", ShortLink);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Contains((await GetAsync()).Playlists, p => p.PlaylistId == 888);
    }

    [Fact]
    public async Task Verifier_UnLienCourtVersUnAlbum_Est400()
    {
        ServeShortLink("https://www.deezer.com/fr/album/888", 888, "{}");

        var response = await PostAsync($"{Sources}/playlists/check", ShortLink);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("catalogue.playlist_invalid", await ProblemCode(response));
    }

    [Fact]
    public async Task Verifier_UnLienCourtVersUnHoteEtranger_Est400_SansLaSuivre()
    {
        ServeShortLink("https://evil.example/playlist/888", 888, "{}");

        var response = await PostAsync($"{Sources}/playlists/check", ShortLink);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.DoesNotContain(_app.Deezer.Requests, r => r.StartsWith("/playlist/", StringComparison.Ordinal));
    }

    [Fact]
    public async Task Piege16_Verifier_LienCourtEtDeezerEnPanne_Est503_PasLienInvalide()
    {
        _app.Deezer.Intercept = (_, _) => Task.FromResult<HttpResponseMessage?>(new HttpResponseMessage(HttpStatusCode.InternalServerError));

        var response = await PostAsync($"{Sources}/playlists/check", ShortLink);

        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        Assert.Equal("catalogue.deezer_unavailable", await ProblemCode(response));
    }

    [Fact]
    public async Task Suivre_AjouteLaPlaylist_UneDeuxiemeFoisEst409_EtRetirerLaRetire()
    {
        ServePlaylistInfo(888, """{"id":888,"title":"Hits France 2020","nb_tracks":50}""");

        var first = await PostAsync($"{Sources}/playlists", "888");
        var second = await PostAsync($"{Sources}/playlists", "888");

        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, second.StatusCode);
        Assert.Equal("catalogue.playlist_already_followed", await ProblemCode(second));
        Assert.Equal(2, (await GetAsync()).Playlists.Count);

        var removed = await _app.Admin().DeleteAsync($"{Sources}/playlists/888", Ct);

        Assert.Equal(HttpStatusCode.NoContent, removed.StatusCode);
        Assert.Equal(5310238702, Assert.Single((await GetAsync()).Playlists).PlaylistId);
    }

    [Fact]
    public async Task Suivre_AuDelaDuPlafond_Est409()
    {
        for (var i = 1; i < FollowedPlaylistLimit; i++)
            await _app.Api.ExecuteAsync(
                $"INSERT INTO catalogue.followed_playlists (deezer_playlist_id, title, track_count, added_at) VALUES ({i}, 'P{i}', 10, now())");
        ServePlaylistInfo(888, """{"id":888,"title":"Une de trop","nb_tracks":50}""");

        var response = await PostAsync($"{Sources}/playlists", "888");

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal("catalogue.too_many_playlists", await ProblemCode(response));
    }

    [Fact]
    public async Task Suivre_DeuxFoisAuMemeMoment_LeSecondEst409PasUn500()
    {
        ServePlaylistInfo(888, """{"id":888,"title":"Hits France 2020","nb_tracks":50}""");

        var responses = await Task.WhenAll(PostAsync($"{Sources}/playlists", "888"), PostAsync($"{Sources}/playlists", "888"));

        Assert.Equal([HttpStatusCode.OK, HttpStatusCode.Conflict], responses.Select(r => r.StatusCode).Order());
        Assert.Equal(2, (await GetAsync()).Playlists.Count);
    }

    [Fact]
    public async Task Lancer_InterrupteurOuvert_LanceUnPassageEnArrierePlan()
    {
        await _app.Admin().PutAsJsonAsync($"{Sources}/settings", new UpdateSourcesSettings(true, 20), Ct);

        var response = await _app.Admin().PostAsync($"{Sources}/run", null, Ct);

        Assert.True((await response.Content.ReadFromJsonAsync<RunSuggestionsResponse>(Ct))!.Started);
        await Waiting.UntilAsync(
            () => _app.Deezer.Requests.Any(r => r.StartsWith("/playlist/5310238702/tracks", StringComparison.Ordinal)),
            "Le passage lancé à la main n'a pas lu la playlist suivie.", Ct);
    }

    private const int FollowedPlaylistLimit = InSeconds.Api.Modules.Catalogue.Domain.FollowedPlaylist.MaxFollowed;

    [Fact]
    public async Task Reglages_SontPrisEnCompteToutDeSuite()
    {
        var response = await _app.Admin().PutAsJsonAsync($"{Sources}/settings", new UpdateSourcesSettings(true, 12), Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var sources = await GetAsync();
        Assert.True(sources.Enabled);
        Assert.Equal(12, sources.PerRun);
    }

    [Fact]
    public async Task ReglagesYoutube_SontPrisEnCompteToutDeSuite()
    {
        var response = await _app.Admin().PutAsJsonAsync($"{Sources}/youtube-settings", new UpdateYoutubeSettings(true, true), Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var youtube = (await GetAsync()).Youtube;
        Assert.True(youtube.Enabled);
        Assert.True(youtube.FindClipsEnabled);

        await _app.Admin().PutAsJsonAsync($"{Sources}/youtube-settings", new UpdateYoutubeSettings(true, false), Ct);

        youtube = (await GetAsync()).Youtube;
        Assert.True(youtube.Enabled);
        Assert.False(youtube.FindClipsEnabled);
    }

    [Fact]
    public async Task Reglages_UnNombreHorsBornes_Est400()
    {
        var response = await _app.Admin().PutAsJsonAsync($"{Sources}/settings", new UpdateSourcesSettings(true, 0), Ct);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Lancer_InterrupteurFerme_NeLanceRien()
    {
        var response = await _app.Admin().PostAsync($"{Sources}/run", null, Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.False((await response.Content.ReadFromJsonAsync<RunSuggestionsResponse>(Ct))!.Started);
        Assert.DoesNotContain(_app.Deezer.Requests, r => r.StartsWith("/playlist/", StringComparison.Ordinal));
    }

    [Fact]
    public async Task LesRoutesSontReserveesAuxAdmins()
    {
        Assert.Equal(HttpStatusCode.Unauthorized, (await _app.Api.CreateClient().GetAsync(Sources, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await _app.Api.CreateClient().PostAsync($"{Sources}/run", null, Ct)).StatusCode);
    }

    private static async Task<string?> ProblemCode(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>(Ct)).GetProperty("code").GetString();
}
