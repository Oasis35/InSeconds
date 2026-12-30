using System.Net;
using InSeconds.Api.Infrastructure.Seo;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.IntegrationTests.Daily;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace InSeconds.IntegrationTests.Playlists;

/// <summary>
/// Jouer un défi sur playlist par HTTP : lire le défi et les extraits (sans cookie), puis la partie d'un joueur identifié (démarrer ou reprendre, écoute,
/// indice, réponse) avec les mêmes règles que le défi du jour. Rien n'identifie un morceau avant la réponse (piège 31) et rien ne compte hors du défi.
/// </summary>
public class PlayPlaylistChallengeTests(PostgresFixture postgres) : IAsyncLifetime
{
    private readonly ScriptedPlaylistSource _deezer = new();
    /// <summary>Une adresse d'image à laquelle le faux Deezer répond.</summary>
    private const string CoverUrl = "https://cdn-images.dzcdn.net/images/playlist/x/250x250.jpg";

    private GameApi _game = null!;
    private HttpClient _anonymous = null!;
    private Gamer _player = null!;
    private Gamer _creator = null!;
    private string _code = null!;

    public async ValueTask InitializeAsync()
    {
        _game = await GameApi.CreateAsync(
            await postgres.CreateDatabaseAsync(), tracks: 0, settings: new Dictionary<string, string> { ["Daily:RetryScorePercent"] = "70" },
            services =>
            {
                services.RemoveAll<IPlaylistSource>();
                services.AddSingleton<IPlaylistSource>(_deezer);
            });
        _anonymous = _game.Api.CreateClient();
        _player = await _game.NewPlayerAsync();
        _creator = await _game.NewPlayerAsync("Alice");
        _code = await AddChallengeAsync(_creator.Id);
        // Années « inconnues » déjà notées : rien n'est cherché en arrière-plan, les indices ne changent pas en cours de test.
        await _game.Api.ExecuteAsync("INSERT INTO catalogue.track_release_years (deezer_track_id, created_at) SELECT id, now() FROM generate_series(1, 5) AS id");
    }

    public ValueTask DisposeAsync() => _game.DisposeAsync();

    /// <summary>Un défi de cinq morceaux : « Artiste N », « Titre N (Live) » affiché « Titre N », numérotés de 1 à 5.</summary>
    private async Task<string> AddChallengeAsync(Guid creatorId)
    {
        using var scope = _game.Api.Services.CreateScope();
        var code = ChallengeCode.Generate();
        var tracks = Enumerable.Range(1, 5).Select(i => new PlaylistTrack(i, $"Artiste {i}", $"Titre {i} (Live)", $"Titre {i}", $"https://cdn.example/c{i}.jpg")).ToList();
        scope.ServiceProvider.GetRequiredService<IChallengeStore>().Add(Challenge.Create(code, creatorId, 42, "Soirée 90s", null, 7, tracks, new DateTimeOffset(2026, 12, 1, 0, 0, 0, TimeSpan.Zero)));
        await scope.ServiceProvider.GetRequiredService<InSeconds.Api.Infrastructure.Persistence.InSecondsDbContext>().SaveChangesAsync(Ct);
        return code;
    }

    private Task<HttpResponseMessage> StartRawAsync(HttpClient? client = null, string? code = null) =>
        (client ?? _player.Client).PostAsync($"/api/playlists/{code ?? _code}/sessions", null, Ct);

    private async Task<StartPlaylistSessionResponse> StartAsync(HttpClient? client = null)
    {
        var response = await StartRawAsync(client);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<StartPlaylistSessionResponse>(Ct))!;
    }

    private Task<HttpResponseMessage> ListenAsync(int sessionId, int position, decimal seconds, HttpClient? client = null) =>
        (client ?? _player.Client).PatchAsJsonAsync($"/api/playlists/sessions/{sessionId}/listening", new UpdatePlaylistListening(position, seconds), Ct);

    private Task<HttpResponseMessage> HintAsync(int sessionId, int position, HttpClient? client = null) =>
        (client ?? _player.Client).PostAsJsonAsync($"/api/playlists/sessions/{sessionId}/hints", new RequestPlaylistHint(position), Ct);

    private Task<HttpResponseMessage> AnswerAsync(int sessionId, int position, decimal seconds, string? artist, string? title, HttpClient? client = null) =>
        (client ?? _player.Client).PostAsJsonAsync($"/api/playlists/sessions/{sessionId}/answers", new SubmitPlaylistAnswer(position, seconds, artist, title), Ct);

    private async Task<PlaylistAnswerResponse> AnsweredAsync(int sessionId, int position, decimal seconds, string? artist, string? title)
    {
        var response = await AnswerAsync(sessionId, position, seconds, artist, title);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<PlaylistAnswerResponse>(Ct))!;
    }

    private Task<PlaylistAnswerResponse> AnswerRightAsync(int sessionId, int position, decimal seconds = 1m) =>
        AnsweredAsync(sessionId, position, seconds, $"Artiste {position}", $"Titre {position}");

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
        // Les règles du défi du jour : seconde tentative et indices (le front en tire les points en jeu et la rangée d'indices).
        Assert.Equal((70, 2), (view.RetryScorePercent, view.HintsPerChallenge));
        Assert.Equal([1m, 3m, 5m, 10m], view.HintUnlockSeconds);
    }

    [Fact]
    public async Task TitreDePartage_LeNomDeLaPlaylist_SansCookie()
    {
        var tags = await _anonymous.GetStringAsync($"/api/playlists/{_code}/share-title", Ct);

        Assert.Equal(ShareTitle.Tags("Soirée 90s : tu les reconnais ?"), tags);
    }

    [Fact]
    public async Task TitreDePartage_TitreMasque_Vide_EtCodeInconnu_404()
    {
        await _game.Api.ExecuteAsync("INSERT INTO playlists.title_masks (playlist_id, masked_at) VALUES (42, now())");

        Assert.Equal("", await _anonymous.GetStringAsync($"/api/playlists/{_code}/share-title", Ct));
        Assert.Equal(HttpStatusCode.NotFound, (await _anonymous.GetAsync("/api/playlists/ZZZZZZZZ/share-title", Ct)).StatusCode);
    }

    [Fact]
    public async Task ImageDePartage_LaPochetteDansLeCadre_JamaisGardee()
    {
        await _game.Api.ExecuteAsync($"UPDATE playlists.playlist_challenges SET playlist_cover_url = '{CoverUrl}'");

        var response = await _anonymous.GetAsync($"/api/playlists/{_code}/share-image", Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("image/jpeg", response.Content.Headers.ContentType?.MediaType);
        Assert.True(response.Headers.CacheControl?.NoStore);
        Assert.Equal([0xFF, 0xD8], (await response.Content.ReadAsByteArrayAsync(Ct))[..2]);
    }

    [Fact]
    public async Task ImageDePartage_SansPochette_TitreMasque_OuCodeInconnu_404()
    {
        Assert.Equal(HttpStatusCode.NotFound, (await _anonymous.GetAsync($"/api/playlists/{_code}/share-image", Ct)).StatusCode);
        Assert.Contains("playlists.share_image_unavailable", await (await _anonymous.GetAsync($"/api/playlists/{_code}/share-image", Ct)).Content.ReadAsStringAsync(Ct));
        Assert.Equal(HttpStatusCode.NotFound, (await _anonymous.GetAsync("/api/playlists/ZZZZZZZZ/share-image", Ct)).StatusCode);

        await _game.Api.ExecuteAsync($"UPDATE playlists.playlist_challenges SET playlist_cover_url = '{CoverUrl}'");
        await _game.Api.ExecuteAsync("INSERT INTO playlists.title_masks (playlist_id, masked_at) VALUES (42, now())");
        Assert.Equal(HttpStatusCode.NotFound, (await _anonymous.GetAsync($"/api/playlists/{_code}/share-image", Ct)).StatusCode);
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
            // L'image de la playlist (exception assumée, une seule adresse) n'est pas la pochette d'un morceau : aucune adresse de pochette de morceau.
            Assert.DoesNotContain("cdn.example/c", body, StringComparison.OrdinalIgnoreCase);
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

    // --- démarrer ---

    [Fact]
    public async Task Demarrage_SansIdentite_401()
    {
        var response = await _anonymous.PostAsync($"/api/playlists/{_code}/sessions", null, Ct);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Demarrage_UnCodeInconnu_404_ToujoursLeMemeCode()
    {
        var response = await StartRawAsync(code: "ZZZZZZZZ");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal(PlaylistsErrorCodes.ChallengeNotFound, await CodeOfAsync(response));
    }

    [Fact]
    public async Task Demarrage_CreeLaPartie_RendLesExtraits_EtLeStockDIndices()
    {
        var start = await StartAsync();

        Assert.Equal((false, false, 1, 0, 2), (start.IsResuming, start.IsCompleted, start.NextPosition, start.TotalScore, start.HintsRemaining));
        Assert.Equal([1, 2, 3, 4, 5], start.Tracks.Select(t => t.Position));
        Assert.All(start.Tracks, t => Assert.StartsWith("https://cdn.example/p", t.PreviewUrl, StringComparison.Ordinal));
        Assert.Null(start.CurrentTrack);
        Assert.Equal(1L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.play_sessions"));
    }

    [Fact]
    public async Task Piege31_LeDemarrage_NeDitRienDesMorceaux()
    {
        var body = await (await StartRawAsync()).Content.ReadAsStringAsync(Ct);

        Assert.DoesNotContain("Artiste", body, StringComparison.Ordinal);
        Assert.DoesNotContain("Titre", body, StringComparison.Ordinal);
        Assert.DoesNotContain("cover", body, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("deezerTrackId", body, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Demarrage_UnMorceauSansExtrait_AUneAdresseVide()
    {
        _deezer.WithoutPreview.Add(3);

        var start = await StartAsync();

        Assert.Equal(string.Empty, start.Tracks.Single(t => t.Position == 3).PreviewUrl);
    }

    [Fact]
    public async Task Piege16_Demarrage_DeezerQuiNeRepondPas_503_EtAucunePartie()
    {
        _deezer.UnavailablePreview.Add(2);

        var response = await StartRawAsync();

        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        Assert.Equal(PlaylistsErrorCodes.DeezerUnavailable, await CodeOfAsync(response));
    }

    [Fact]
    public async Task Demarrage_DeuxFois_RepriseDeLaMemePartie()
    {
        var first = await StartAsync();
        await AnswerRightAsync(first.SessionId, 1);
        await ListenAsync(first.SessionId, 2, 3m);

        var resumed = await StartAsync();

        Assert.Equal((first.SessionId, true, 2), (resumed.SessionId, resumed.IsResuming, resumed.NextPosition));
        var done = Assert.Single(resumed.CompletedAnswers);
        Assert.Equal((1, "Artiste 1", "Titre 1", 1L), (done.Position, done.CorrectArtist, done.CorrectTitle, done.DeezerTrackId));
        Assert.Equal((2, 3m), (resumed.CurrentTrack!.Position, resumed.CurrentTrack.ListenedSeconds));
        Assert.Equal(1L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.play_sessions"));
    }

    // --- abandonner ---

    private Task<HttpResponseMessage> AbandonAsync(int sessionId, HttpClient? client = null) =>
        (client ?? _player.Client).PostAsync($"/api/playlists/sessions/{sessionId}/abandon", null, Ct);

    [Fact]
    public async Task Abandon_ClosLaPartie_GardeLeScoreDesMorceauxRepondus_EtLaPartieNeSeReprendPlus()
    {
        var first = await StartAsync();
        var answered = await AnswerRightAsync(first.SessionId, 1);
        await ListenAsync(first.SessionId, 2, 3m);

        var abandoned = await AbandonAsync(first.SessionId);
        Assert.Equal(HttpStatusCode.NoContent, abandoned.StatusCode);

        var reopened = await StartAsync();
        Assert.Equal((first.SessionId, true, true), (reopened.SessionId, reopened.IsResuming, reopened.IsCompleted));
        Assert.Empty(reopened.Tracks);
        Assert.Null(reopened.CurrentTrack);
        var kept = Assert.Single(reopened.CompletedAnswers);
        Assert.Equal((1, answered.Score), (kept.Position, kept.Score));
        Assert.Equal(answered.Score, reopened.TotalScore);
        Assert.Equal((short)2, await _game.Api.ScalarAsync<short>("SELECT status FROM playlists.play_sessions"));
    }

    [Fact]
    public async Task Abandon_UnePartieAbandonnee_NeRepondPlus_NiNeSAbandonneDeuxFois()
    {
        var first = await StartAsync();
        Assert.Equal(HttpStatusCode.NoContent, (await AbandonAsync(first.SessionId)).StatusCode);

        var again = await AbandonAsync(first.SessionId);
        var late = await AnswerAsync(first.SessionId, 1, 1m, "Artiste 1", "Titre 1");

        Assert.Equal(HttpStatusCode.Conflict, again.StatusCode);
        Assert.Equal(PlaylistsErrorCodes.AlreadyPlayed, await CodeOfAsync(again));
        Assert.Equal(PlaylistsErrorCodes.AlreadyPlayed, await CodeOfAsync(late));
    }

    [Fact]
    public async Task Abandon_LaPartieDUnAutreJoueur_EstInconnue_404()
    {
        var first = await StartAsync();

        var refused = await AbandonAsync(first.SessionId, _creator.Client);

        Assert.Equal(HttpStatusCode.NotFound, refused.StatusCode);
        Assert.Equal(PlaylistsErrorCodes.SessionNotFound, await CodeOfAsync(refused));
        Assert.Equal((short)0, await _game.Api.ScalarAsync<short>("SELECT status FROM playlists.play_sessions"));
    }

    [Fact]
    public async Task Abandon_SansIdentite_401()
    {
        var response = await _anonymous.PostAsync("/api/playlists/sessions/1/abandon", null, Ct);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Demarrage_ChaqueJoueurALaSienne()
    {
        var other = await _game.NewPlayerAsync();

        var mine = await StartAsync();
        var theirs = await StartAsync(other.Client);

        Assert.NotEqual(mine.SessionId, theirs.SessionId);
        await AnswerRightAsync(mine.SessionId, 1);
        Assert.Equal(1, (await StartAsync(other.Client)).NextPosition);
    }

    [Fact]
    public async Task Demarrage_SeulLeCreateurPeutTirerCinqAutres()
    {
        Assert.False((await StartAsync()).CanRedraw);
        Assert.True((await StartAsync(_creator.Client)).CanRedraw);
    }

    [Fact]
    public async Task Demarrage_LeCreateurVoitOuEnEstSurLaPlaylist_UnAmiNenVoitRien()
    {
        var mine = await StartAsync(_creator.Client);

        Assert.Equal((5, (int?)null, (int?)null), (mine.Progress!.SeenTracks, mine.Progress.PlayableTracks, mine.Progress.PreviousBest));
        Assert.Null((await StartAsync()).Progress);
    }

    [Fact]
    public async Task Demarrage_LeRecordDuCreateur_ExclutLaPartieDuDefiCourant_EtVientDesAutresParties()
    {
        var first = await StartAsync(_creator.Client);
        for (var position = 1; position <= 5; position++)
            Assert.Equal(HttpStatusCode.OK, (await AnswerAsync(first.SessionId, position, 1m, $"Artiste {position}", $"Titre {position}", _creator.Client)).StatusCode);
        var other = await AddChallengeAsync(_creator.Id);

        var again = await (await StartRawAsync(_creator.Client, other)).Content.ReadFromJsonAsync<StartPlaylistSessionResponse>(Ct);

        Assert.Equal(850 * 5, again!.Progress!.PreviousBest);
        // Les mêmes cinq morceaux sur la même playlist : toujours cinq morceaux vus, et la partie du défi qu'on rouvre ne compte pas dans son propre « avant ».
        Assert.Equal(5, again.Progress.SeenTracks);
        Assert.Null((await StartAsync(_creator.Client)).Progress!.PreviousBest);
    }

    // --- classement anonyme du lien et score à battre ---

    /// <summary>Joue les cinq morceaux : les <paramref name="found"/> premiers justes (850 points chacun à 1 s), les autres laissés à blanc (0 point). Rend la dernière réponse.</summary>
    private async Task<(StartPlaylistSessionResponse Started, PlaylistAnswerResponse Last)> PlayAllAsync(Gamer gamer, int found, string? code = null)
    {
        var response = await StartRawAsync(gamer.Client, code);
        var started = (await response.Content.ReadFromJsonAsync<StartPlaylistSessionResponse>(Ct))!;
        PlaylistAnswerResponse? last = null;
        for (var position = 1; position <= 5; position++)
        {
            Assert.Equal(HttpStatusCode.NoContent, (await ListenAsync(started.SessionId, position, 1m, gamer.Client)).StatusCode);
            var answer = await AnswerAsync(started.SessionId, position, 1m, position <= found ? $"Artiste {position}" : null, position <= found ? $"Titre {position}" : null, gamer.Client);
            Assert.Equal(HttpStatusCode.OK, answer.StatusCode);
            last = (await answer.Content.ReadFromJsonAsync<PlaylistAnswerResponse>(Ct))!;
        }

        return (started, last!);
    }

    [Fact]
    public async Task Classement_LeScoreDuCreateurSeLitSurLeLien_ApresSaPartieTerminee_SansIdentifiant()
    {
        Assert.Null((await _anonymous.GetFromJsonAsync<PlaylistChallengeView>($"/api/playlists/{_code}", Ct))!.CreatorScore);
        // Sa partie en cours ne compte pas : seul un score final est un score à battre.
        var started = await StartAsync(_creator.Client);
        await ListenAsync(started.SessionId, 1, 1m, _creator.Client);
        await AnswerAsync(started.SessionId, 1, 1m, "Artiste 1", "Titre 1", _creator.Client);
        Assert.Null((await _anonymous.GetFromJsonAsync<PlaylistChallengeView>($"/api/playlists/{_code}", Ct))!.CreatorScore);

        for (var position = 2; position <= 5; position++)
        {
            await ListenAsync(started.SessionId, position, 1m, _creator.Client);
            await AnswerAsync(started.SessionId, position, 1m, $"Artiste {position}", $"Titre {position}", _creator.Client);
        }

        var view = (await _anonymous.GetFromJsonAsync<PlaylistChallengeView>($"/api/playlists/{_code}", Ct))!;
        Assert.Equal(850 * 5, view.CreatorScore);
        // Un nombre, jamais un identifiant de joueur ni un morceau (piège 31).
        var json = await (await _anonymous.GetAsync($"/api/playlists/{_code}", Ct)).Content.ReadAsStringAsync(Ct);
        Assert.DoesNotContain(_creator.Id.ToString(), json, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("Artiste 1", json, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Signature_LeLienDitLePseudoDuCompteDuCreateur_SansIdentifiant_QuiQueSoitLeLecteur()
    {
        // Toujours le pseudo du compte (« Défi lancé par Alice »), lisible sans cookie par qui a le lien ; jamais l'identifiant du joueur.
        var view = (await _anonymous.GetFromJsonAsync<PlaylistChallengeView>($"/api/playlists/{_code}", Ct))!;
        Assert.Equal("Alice", view.CreatorPseudo);
        Assert.Equal("Alice", (await _player.Client.GetFromJsonAsync<PlaylistChallengeView>($"/api/playlists/{_code}", Ct))!.CreatorPseudo);
        var json = await (await _anonymous.GetAsync($"/api/playlists/{_code}", Ct)).Content.ReadAsStringAsync(Ct);
        Assert.DoesNotContain(_creator.Id.ToString(), json, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Signature_UnCreateurSansCompte_NeSigneRien()
    {
        await _game.Api.ExecuteAsync($"DELETE FROM players.accounts WHERE player_id = '{_creator.Id}'");
        Assert.Null((await _anonymous.GetFromJsonAsync<PlaylistChallengeView>($"/api/playlists/{_code}", Ct))!.CreatorPseudo);
    }

    [Fact]
    public async Task Classement_LaDerniereReponseDitLaPlaceParmiLesPartiesTerminees_LesEgalitesPartagentLaMeilleure()
    {
        Assert.Equal(new LinkStanding(1, 1), (await PlayAllAsync(_creator, 5)).Last.Standing);
        var second = await _game.NewPlayerAsync("Bob");
        // 3 morceaux sur 5 : sous le créateur.
        Assert.Equal(new LinkStanding(2, 2), (await PlayAllAsync(second, 3)).Last.Standing);
        var third = await _game.NewPlayerAsync("Carla");
        // Autant que le créateur : à égalité, la meilleure place.
        Assert.Equal(new LinkStanding(1, 3), (await PlayAllAsync(third, 5)).Last.Standing);
        // Une réponse qui ne termine pas la partie ne dit rien de la place.
        var fourth = await _game.NewPlayerAsync("Dan");
        var started = await StartAsync(fourth.Client);
        await ListenAsync(started.SessionId, 1, 1m, fourth.Client);
        var partial = await AnswerAsync(started.SessionId, 1, 1m, "Artiste 1", "Titre 1", fourth.Client);
        Assert.Null((await partial.Content.ReadFromJsonAsync<PlaylistAnswerResponse>(Ct))!.Standing);
    }

    [Fact]
    public async Task Classement_LaReprisePourUnePartieTerminee_RendLaMemePlace_EtUneAbandonneeNeCompteNiNeClassePas()
    {
        await PlayAllAsync(_creator, 5);
        var player = await PlayAllAsync(_player, 2);
        Assert.Equal(new LinkStanding(2, 2), player.Last.Standing);
        Assert.Equal(new LinkStanding(2, 2), (await StartAsync()).Standing);

        var quitter = await _game.NewPlayerAsync("Elsa");
        var started = await StartAsync(quitter.Client);
        await ListenAsync(started.SessionId, 1, 1m, quitter.Client);
        await AnswerAsync(started.SessionId, 1, 1m, "Artiste 1", "Titre 1", quitter.Client);
        Assert.Equal(HttpStatusCode.NoContent, (await quitter.Client.PostAsync($"/api/playlists/sessions/{started.SessionId}/abandon", null, Ct)).StatusCode);

        // Abandonnée : aucune place, et elle ne change pas celle des autres.
        Assert.Null((await StartAsync(quitter.Client)).Standing);
        Assert.Equal(new LinkStanding(2, 2), (await StartAsync()).Standing);
    }

    // --- répondre ---

    [Fact]
    public async Task Reponse_ArtisteEtTitreJustes_AuPlusCourtPalier_1000Points_Et_LeMorceauEstRevele()
    {
        var start = await StartAsync();

        var answer = await AnsweredAsync(start.SessionId, 1, 0.5m, "Artiste 1", "Titre 1");

        Assert.Equal((true, true, 1000, 1000, false), (answer.ArtistCorrect, answer.TitleCorrect, answer.Score, answer.TotalScore, answer.Retry));
        Assert.Equal(("Artiste 1", "Titre 1", 1L, "https://cdn.example/c1.jpg", 0.5m), (answer.CorrectArtist, answer.CorrectTitle, answer.DeezerTrackId, answer.CoverUrl, answer.ListenedSeconds));
    }

    [Theory]
    [InlineData("artiste 1", "TITRE 1", true, true)] // casse
    [InlineData("Artiste 1", "Titre 1 (Live)", true, true)] // le titre brut de Deezer
    [InlineData("Artist 1", "Titr 1", true, true)] // une faute de frappe
    public async Task Reponse_LaCorrectionAvecLaToleranceDuDefiDuJour(string artist, string title, bool artistOk, bool titleOk)
    {
        var start = await StartAsync();

        var answer = await AnsweredAsync(start.SessionId, 1, 1m, artist, title);

        Assert.Equal((artistOk, titleOk), (answer.ArtistCorrect, answer.TitleCorrect));
    }

    [Theory]
    [InlineData(0.5, 1000)]
    [InlineData(2, 550)]
    [InlineData(10, 100)]
    public async Task Reponse_LePointsSuiventLeBaremeDuDefiDuJour(double seconds, int expected)
    {
        var start = await StartAsync();

        var answer = await AnsweredAsync(start.SessionId, 1, (decimal)seconds, "Artiste 1", "Titre 1");

        Assert.Equal(expected, answer.Score);
    }

    [Fact]
    public async Task Reponse_UnMorceauPasse_ZeroPoint_MaisLeMorceauSeDevoile()
    {
        var start = await StartAsync();

        var answer = await AnsweredAsync(start.SessionId, 1, 0, null, null);

        Assert.Equal((false, false, 0, "Artiste 1", false), (answer.ArtistCorrect, answer.TitleCorrect, answer.Score, answer.CorrectArtist, answer.Retry));
    }

    [Fact]
    public async Task Reponse_SansRienDeJuste_AuxPaliersEcoutes_OuvreLaSecondeTentative_SansRienReveler()
    {
        var start = await StartAsync();

        var first = await AnsweredAsync(start.SessionId, 1, 1m, "Artiste 1", "Faux");

        Assert.Equal((true, true, false, false, 0), (first.Retry, first.ArtistCorrect, first.Completed, first.TitleCorrect, first.Score));
        Assert.Equal((string.Empty, string.Empty, 0L, null), (first.CorrectArtist, first.CorrectTitle, first.DeezerTrackId, first.CoverUrl));
        Assert.Equal(0L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.play_answers"));
    }

    [Fact]
    public async Task Piege51_LaSecondeTentative_EstDefinitive_ReduiteDuPourcentage_EtLePalierDevientLePlancher()
    {
        var start = await StartAsync();
        await AnsweredAsync(start.SessionId, 1, 2m, "Artiste 1", "Faux");

        var plancher = await AnswerAsync(start.SessionId, 1, 1m, "Artiste 1", "Titre 1");
        var second = await AnsweredAsync(start.SessionId, 1, 2m, "Artiste 1", "Titre 1");

        Assert.Equal(HttpStatusCode.BadRequest, plancher.StatusCode);
        Assert.Equal((false, true, 550 * InSeconds.Api.Modules.Daily.Application.DailyOptions.DefaultRetryScorePercent / 100), (second.Retry, second.Completed == false, second.Score));
        Assert.Equal(1L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.play_answers"));
    }

    [Fact]
    public async Task GarderSaReponse_LaMoitieDuPalier_SansReduction_SinonRefus()
    {
        var start = await StartAsync();
        var nothing = await _player.Client.PostAsJsonAsync(
            $"/api/playlists/sessions/{start.SessionId}/answers", new SubmitPlaylistAnswer(1, 2m, null, null, KeepFound: true), Ct);
        await AnsweredAsync(start.SessionId, 1, 2m, "Artiste 1", "Faux");
        Assert.Equal(2m, (await StartAsync()).CurrentTrack!.FailedSeconds);

        var kept = await _player.Client.PostAsJsonAsync(
            $"/api/playlists/sessions/{start.SessionId}/answers", new SubmitPlaylistAnswer(1, 2m, null, null, KeepFound: true), Ct);

        Assert.Equal(PlaylistsErrorCodes.NothingToKeep, await CodeOfAsync(nothing));
        var answer = (await kept.Content.ReadFromJsonAsync<PlaylistAnswerResponse>(Ct))!;
        Assert.Equal((false, true, false, 275), (answer.Retry, answer.ArtistCorrect, answer.TitleCorrect, answer.Score));
    }

    [Fact]
    public async Task Piege51_LaReprise_RouvreLaSecondeTentative_AvecCeQuiEtaitTrouve()
    {
        var start = await StartAsync();
        await AnsweredAsync(start.SessionId, 1, 1m, "Artiste 1", "Faux");

        var current = (await StartAsync()).CurrentTrack!;

        Assert.Equal((1, 1, 1m, true, false), (current.Position, current.FailedAttempts, current.ListenedSeconds, current.ArtistFound, current.TitleFound));
    }

    [Fact]
    public async Task Piege35_LePlancherDEcoute_RefuseUnPalierPlusCourtQueCeQueLeServeurAVu()
    {
        var start = await StartAsync();
        Assert.Equal(HttpStatusCode.NoContent, (await ListenAsync(start.SessionId, 1, 5m)).StatusCode);

        var refused = await AnswerAsync(start.SessionId, 1, 1m, "Artiste 1", "Titre 1");
        var accepted = await AnswerAsync(start.SessionId, 1, 5m, "Artiste 1", "Titre 1");

        Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
        Assert.Equal(PlaylistsErrorCodes.ListenedBelowMinimum, await CodeOfAsync(refused));
        Assert.Equal(HttpStatusCode.OK, accepted.StatusCode);
    }

    [Fact]
    public async Task Piege35_LeVerrouDuMorceau_OnNePasseNiAUnAutreNiAUnMorceauDejaRepondu()
    {
        var start = await StartAsync();

        var ahead = await AnswerAsync(start.SessionId, 2, 1m, "Artiste 2", "Titre 2");
        await AnswerRightAsync(start.SessionId, 1);
        var again = await AnswerAsync(start.SessionId, 1, 1m, "Artiste 1", "Titre 1");

        Assert.Equal(PlaylistsErrorCodes.TrackLockNotReleased, await CodeOfAsync(ahead));
        Assert.Equal(PlaylistsErrorCodes.AlreadyAnswered, await CodeOfAsync(again));
        Assert.Equal(HttpStatusCode.Conflict, ahead.StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, again.StatusCode);
    }

    [Theory]
    [InlineData(6, 1)] // le défi n'en a que cinq
    [InlineData(1, 0.7)] // pas un palier
    [InlineData(1, -1)]
    public async Task Reponse_UnMorceauHorsDefiOuUneDureeQuiNEstPasUnPalier_400(int position, double seconds)
    {
        var start = await StartAsync();

        var response = await AnswerAsync(start.SessionId, position, (decimal)seconds, "Artiste 1", "Titre 1");

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(PlaylistsErrorCodes.InvalidAnswer, await CodeOfAsync(response));
    }

    [Fact]
    public async Task Reponse_UneEcouteQuiNEstPasUnPalier_400()
    {
        var start = await StartAsync();

        Assert.Equal(HttpStatusCode.BadRequest, (await ListenAsync(start.SessionId, 1, 0.7m)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await AnswerAsync(start.SessionId, 0, 1, "Artiste 1", "Titre 1")).StatusCode);
    }

    [Fact]
    public async Task Reponse_UnTexteTropLong_400()
    {
        var start = await StartAsync();

        Assert.Equal(HttpStatusCode.BadRequest, (await AnswerAsync(start.SessionId, 1, 1, new string('a', 201), "Titre 1")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await AnswerAsync(start.SessionId, 1, 1, "Artiste 1", new string('a', 301))).StatusCode);
    }

    [Fact]
    public async Task Reponse_LaPartieDUnAutreJoueur_404_CommeUnePartieInconnue()
    {
        var start = await StartAsync();
        var other = await _game.NewPlayerAsync();

        var answer = await AnswerAsync(start.SessionId, 1, 1, "Artiste 1", "Titre 1", other.Client);
        var listen = await ListenAsync(start.SessionId, 1, 1m, other.Client);
        var hint = await HintAsync(start.SessionId, 1, other.Client);
        var unknown = await AnswerAsync(999_999, 1, 1, "Artiste 1", "Titre 1");

        foreach (var response in new[] { answer, listen, hint, unknown })
        {
            Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
            Assert.Equal(PlaylistsErrorCodes.SessionNotFound, await CodeOfAsync(response));
        }
    }

    [Fact]
    public async Task Reponse_SansIdentite_401()
    {
        var start = await StartAsync();

        var response = await _anonymous.PostAsJsonAsync($"/api/playlists/sessions/{start.SessionId}/answers", new SubmitPlaylistAnswer(1, 1, "Artiste 1", "Titre 1"), Ct);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Fin_LeDernierMorceauTermineLaPartie_EtLaRepriseMontreToutRevele()
    {
        var start = await StartAsync();
        PlaylistAnswerResponse? last = null;
        for (var position = 1; position <= 5; position++)
            last = await AnswerRightAsync(start.SessionId, position);

        Assert.Equal((true, 850 * 5), (last!.Completed, last.TotalScore));
        var after = await StartAsync();
        Assert.Equal((true, true, 6, 850 * 5), (after.IsCompleted, after.IsResuming, after.NextPosition, after.TotalScore));
        Assert.Empty(after.Tracks);
        Assert.Equal([1, 2, 3, 4, 5], after.CompletedAnswers.Select(a => a.Position));
        Assert.Null(after.CurrentTrack);
        var late = await AnswerAsync(start.SessionId, 1, 1, "Artiste 1", "Titre 1");
        Assert.Equal(PlaylistsErrorCodes.AlreadyPlayed, await CodeOfAsync(late));
    }

    [Fact]
    public async Task Fin_NeCompteQueDansLeDefi_RienPourLaSerieLeClassementOuLesGroupes()
    {
        var start = await StartAsync();
        for (var position = 1; position <= 5; position++)
            await AnswerRightAsync(start.SessionId, position);

        Assert.Equal(0L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM daily.sessions"));
        Assert.Equal(0L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM daily.answers"));
        Assert.Equal(0L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM daily.streaks"));
    }

    [Fact]
    public async Task Reponse_TientAJourLaDateDeDerniereParty_ReferenceDeLaPurge()
    {
        var start = await StartAsync();
        Assert.Equal(0L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_challenges WHERE last_played_at IS NOT NULL"));

        await AnswerRightAsync(start.SessionId, 1);

        Assert.Equal(1L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_challenges WHERE last_played_at IS NOT NULL"));
    }

    [Fact]
    public async Task Reponse_LeTexteTapeNEstJamaisStocke()
    {
        var start = await StartAsync();

        await AnsweredAsync(start.SessionId, 1, 1m, "Un texte tapé très reconnaissable", "Autre texte tapé");

        var columns = await _game.Api.ScalarAsync<long>(
            "SELECT count(*) FROM information_schema.columns WHERE table_schema = 'playlists' AND table_name = 'play_answers' AND data_type IN ('text', 'character varying')");
        Assert.Equal(0L, columns);
    }

    // --- indices ---

    [Fact]
    public async Task Piege55_Indice_PasAvantLePremierSeuilDEcoute_409()
    {
        var start = await StartAsync();

        var response = await HintAsync(start.SessionId, 1);

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal(PlaylistsErrorCodes.HintLocked, await CodeOfAsync(response));
    }

    [Fact]
    public async Task Piege55_Indice_LeNiveauSeDeduitDeLEcouteVueParLeServeur_EtSeFigeALaPrise()
    {
        var start = await StartAsync();
        await ListenAsync(start.SessionId, 1, 1m);

        var first = (await (await HintAsync(start.SessionId, 1)).Content.ReadFromJsonAsync<PlaylistHintResponse>(Ct))!;
        await ListenAsync(start.SessionId, 1, 10m);
        var again = (await (await HintAsync(start.SessionId, 1)).Content.ReadFromJsonAsync<PlaylistHintResponse>(Ct))!;

        Assert.Equal((1, 1), (first.Level, again.Level));
        Assert.Equal((1, 1), (first.HintsRemaining, again.HintsRemaining));
        Assert.Equal(first.Facts, again.Facts);
        Assert.DoesNotContain(first.Facts, f => f.Value.Contains("Artiste", StringComparison.Ordinal));
    }

    [Fact]
    public async Task Indice_NiveauUn_DonneLaDecennie_QuandLAnneeEstConnue_AussiALaReprise()
    {
        await _game.Api.ExecuteAsync("UPDATE catalogue.track_release_years SET deezer_year = 1994 WHERE deezer_track_id = 1");
        var start = await StartAsync();
        await ListenAsync(start.SessionId, 1, 1m);

        var hint = (await (await HintAsync(start.SessionId, 1)).Content.ReadFromJsonAsync<PlaylistHintResponse>(Ct))!;
        var resumed = await StartAsync();

        Assert.Equal([new PlaylistHintFact("decade", "1990")], hint.Facts);
        Assert.Equal([new PlaylistHintFact("decade", "1990")], resumed.CurrentTrack!.Hint!.Facts);
    }

    [Fact]
    public async Task Piege55_Indice_LAnneeTrouveeApresLaPrise_NeChangeRienALaReprise()
    {
        var start = await StartAsync();
        await ListenAsync(start.SessionId, 1, 1m);
        var hint = (await (await HintAsync(start.SessionId, 1)).Content.ReadFromJsonAsync<PlaylistHintResponse>(Ct))!;

        await _game.Api.ExecuteAsync("UPDATE catalogue.track_release_years SET deezer_year = 1994 WHERE deezer_track_id = 1");
        var resumed = await StartAsync();

        Assert.Equal("artist_initials", Assert.Single(hint.Facts).Kind);
        Assert.Equal(hint.Facts, resumed.CurrentTrack!.Hint!.Facts);
    }

    [Fact]
    public async Task Demarrage_ChercheLesAnneesQuiManquent()
    {
        await _game.Api.ExecuteAsync("DELETE FROM catalogue.track_release_years");

        await StartAsync();

        await Waiting.UntilAsync(
            async () => await _game.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.track_release_years WHERE deezer_year = 2015") == 5,
            "Les années du défi n'ont pas été cherchées.", Ct);
    }

    [Fact]
    public async Task Piege55_Indice_LeStockEstPourToutLeDefi_Puis409()
    {
        var start = await StartAsync();
        for (var position = 1; position <= 2; position++)
        {
            await ListenAsync(start.SessionId, position, 1m);
            Assert.Equal(HttpStatusCode.OK, (await HintAsync(start.SessionId, position)).StatusCode);
            await AnswerRightAsync(start.SessionId, position);
        }

        await ListenAsync(start.SessionId, 3, 1m);
        var refused = await HintAsync(start.SessionId, 3);

        Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);
        Assert.Equal(PlaylistsErrorCodes.HintLimitReached, await CodeOfAsync(refused));
    }

    [Fact]
    public async Task Piege55_Indice_LaRepriseRendLIndiceDejaPris_JamaisCeluiDUnMorceauNonDemande()
    {
        var start = await StartAsync();
        await ListenAsync(start.SessionId, 1, 1m);
        await HintAsync(start.SessionId, 1);

        var resumed = await StartAsync();

        Assert.Equal((1, 1), (resumed.CurrentTrack!.Hint!.Level, resumed.HintsRemaining));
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
        await _game.SetSettingAsync("Daily:RetryScorePercent", "0");
        var start = await StartAsync();

        var view = (await _anonymous.GetFromJsonAsync<PlaylistChallengeView>($"/api/playlists/{_code}", Ct))!;
        var refused = await AnswerAsync(start.SessionId, 1, 0.5m, "Artiste 1", "Titre 1");
        var half = await AnsweredAsync(start.SessionId, 1, 1m, "Artiste 1", "Faux");

        Assert.Equal([1m, 2m], view.AllowedDurationsSeconds);
        Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
        // Seconde tentative fermée au Daily : une réponse incomplète est notée tout de suite, la moitié du palier.
        Assert.Equal((false, 250), (half.Retry, half.Score));
    }

    private static async Task<string?> CodeOfAsync(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<ProblemDetails>(Ct))!.Extensions["code"]?.ToString();

    private static CancellationToken Ct => TestContext.Current.CancellationToken;
}
