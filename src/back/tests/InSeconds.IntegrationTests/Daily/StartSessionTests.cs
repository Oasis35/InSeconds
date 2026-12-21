using System.Net;
using System.Net.Http.Json;
using InSeconds.Api.Modules.Daily.Application;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using static InSeconds.IntegrationTests.Daily.DailyApi;

namespace InSeconds.IntegrationTests.Daily;

/// <summary>
/// Démarrer, reprendre et expirer une partie. Le front ne démarre qu'au clic ; la lecture du jour (<c>GET /api/daily/today</c>)
/// ne crée rien et ne génère rien.
/// </summary>
public class StartSessionTests(PostgresFixture postgres) : IAsyncLifetime
{
    private GameApi _game = null!;

    public async ValueTask InitializeAsync() => _game = await GameApi.CreateAsync(await postgres.CreateDatabaseAsync());

    public ValueTask DisposeAsync() => _game.DisposeAsync();

    [Fact]
    public async Task Demarrer_SansIdentite_401()
    {
        var response = await _game.Api.CreateClient().PostAsync("/api/daily/sessions", null, Ct);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Equal(0L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM daily.sessions"));
    }

    [Fact]
    public async Task Demarrer_SansDefi_LeGenereALaVolee_EtJoueLesMemesMorceauxQuePourTous()
    {
        var alice = await _game.NewPlayerAsync();
        var bob = await _game.NewPlayerAsync();

        var first = await alice.StartAsync();
        var second = await bob.StartAsync();

        Assert.False(first.IsResuming);
        Assert.Equal(1, first.NextPosition);
        Assert.Equal([1, 2, 3, 4, 5], first.Tracks.Select(t => t.Position));
        Assert.StartsWith("http", first.Tracks.Single(t => t.Position == 1).PreviewUrl);
        Assert.NotEqual(first.SessionId, second.SessionId);
        Assert.Equal(first.Tracks.Select(t => t.Position), second.Tracks.Select(t => t.Position));
        // Le défi est généré par le secours à la volée, marqué comme tel, et une seule fois.
        Assert.Equal(1, await _game.App.ChallengeCountAsync());
        Assert.Equal((short)InSeconds.Api.Modules.Daily.Domain.ChallengeOrigin.OnTheFly, await _game.App.OriginOfAsync(Today));
    }

    /// <summary>Un blob de forme de la version courante (30 s, 6 barres et 60 valeurs de basses par seconde), en base64 comme dans la réponse.</summary>
    private static (string Hex, string Base64) Blob(byte version = 1)
    {
        var bytes = new byte[4 + 180 + 1800];
        bytes[0] = version;
        bytes[1] = 30;
        bytes[2] = 6;
        bytes[3] = 60;
        return (Convert.ToHexString(bytes), Convert.ToBase64String(bytes));
    }

    [Fact]
    public async Task Demarrer_AvecForme_EnvoieLeBlobDeChaqueMorceau_SansRienJournaliser()
    {
        var logs = new CapturedLogs();
        await using var game = await GameApi.CreateAsync(
            await postgres.CreateDatabaseAsync(), configureServices: services => services.AddSingleton<ILoggerProvider>(logs));
        var alice = await game.NewPlayerAsync();
        await game.GenerateAsync();
        var (hex, base64) = Blob();
        await game.Api.ExecuteAsync($"UPDATE catalogue.tracks SET waveform = decode('{hex}', 'hex')");

        var started = await alice.StartAsync();

        Assert.All(started.Tracks, t => Assert.Equal(base64, t.Waveform));
        Assert.DoesNotContain(logs.Entries, e => e.EventId == 1203);
    }

    [Fact]
    public async Task Demarrer_SansForme_EnvoieNull_EtJournaliseUnWarningParMorceau()
    {
        var logs = new CapturedLogs();
        await using var game = await GameApi.CreateAsync(
            await postgres.CreateDatabaseAsync(), configureServices: services => services.AddSingleton<ILoggerProvider>(logs));
        var alice = await game.NewPlayerAsync();
        await game.GenerateAsync();

        var started = await alice.StartAsync();

        Assert.All(started.Tracks, t => Assert.Null(t.Waveform));
        var warnings = logs.Entries.Where(e => e.EventId == 1203).ToList();
        Assert.Equal(5, warnings.Count);
        Assert.All(warnings, w => Assert.Equal(LogLevel.Warning, w.Level));
        // L'identifiant en base suffit à retrouver le morceau : jamais d'artiste ni de titre dans le journal.
        Assert.DoesNotContain(warnings, w => w.Message.Contains("Artiste", StringComparison.Ordinal) || w.Message.Contains("Titre", StringComparison.Ordinal));
    }

    [Fact]
    public async Task Demarrer_FormeDUneAutreVersion_NEstPasEnvoyee()
    {
        await _game.GenerateAsync();
        var alice = await _game.NewPlayerAsync();
        var (hex, _) = Blob(version: 9);
        await _game.Api.ExecuteAsync($"UPDATE catalogue.tracks SET waveform = decode('{hex}', 'hex')");

        var started = await alice.StartAsync();

        Assert.All(started.Tracks, t => Assert.Null(t.Waveform));
    }

    [Fact]
    public async Task Demarrer_ReponseSansRienQuiDonneLaReponse_Piege31()
    {
        var alice = await _game.NewPlayerAsync();
        await _game.GenerateAsync();

        await _game.Api.ExecuteAsync("UPDATE catalogue.tracks SET cover_hash = 'abcdef0123456789'");

        var response = await alice.StartRawAsync();
        var body = await response.Content.ReadAsStringAsync(Ct);

        // Ni artiste, ni titre, ni identifiant Deezer, ni année, ni pochette : tout cela donnerait la réponse (deezer.com/track/{id},
        // recherche d'image inversée sur la pochette).
        Assert.DoesNotContain("Artiste", body, StringComparison.Ordinal);
        Assert.DoesNotContain("Titre", body, StringComparison.Ordinal);
        Assert.DoesNotContain("deezer", body, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("abcdef0123456789", body, StringComparison.Ordinal);
        Assert.DoesNotContain("cover", body, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("releaseYear", body, StringComparison.OrdinalIgnoreCase);
        foreach (var position in Enumerable.Range(1, 5))
            Assert.DoesNotContain((1000 + await _game.TrackAtAsync(Today, position)).ToString(System.Globalization.CultureInfo.InvariantCulture), body, StringComparison.Ordinal);
        // Les seules propriétés d'un morceau : sa position, son extrait et sa forme d'onde (une silhouette n'identifie pas le morceau).
        var tracks = System.Text.Json.JsonDocument.Parse(body).RootElement.GetProperty("tracks");
        Assert.All(tracks.EnumerateArray(), t => Assert.Equal(["position", "previewUrl", "waveform"], t.EnumerateObject().Select(p => p.Name)));
        // Une adresse mène à l'extrait entier : seule celle du morceau en cours part (piège 59).
        Assert.Equal([1], tracks.EnumerateArray().Where(t => t.GetProperty("previewUrl").ValueKind == System.Text.Json.JsonValueKind.String).Select(t => t.GetProperty("position").GetInt32()));
    }

    [Fact]
    public async Task Expiration_NeToucheJamaisUnePartieTerminee()
    {
        var alice = await _game.NewPlayerAsync();
        await _game.App.AddChallengeAsync(Today.AddDays(-1), 1, 2, 3, 4, 5);
        var old = await _game.Api.ScalarAsync<int>("SELECT nextval('daily.sessions_hilo')::int");
        await _game.Api.ExecuteAsync(
            $"""
            INSERT INTO daily.sessions (id, player_id, challenge_id, status, started_at, ended_at, total_score, total_listened_seconds)
            SELECT {old}, '{alice.Id}', id, 1, now(), now(), 4250, 5 FROM daily.challenges
            """);
        await _game.GenerateAsync();

        await alice.StartAsync();

        // Terminée hier, elle le reste : l'expiration ne vise que les parties encore en cours.
        Assert.Equal((short)1, await _game.Api.ScalarAsync<short>($"SELECT status FROM daily.sessions WHERE id = {old}"));
    }

    [Fact]
    public async Task Demarrer_PoolInsuffisant_503NoChallenge_EtRienNEstEcrit()
    {
        await using var empty = await GameApi.CreateAsync(await postgres.CreateDatabaseAsync(), tracks: 3);
        var alice = await empty.NewPlayerAsync();

        var response = await alice.StartRawAsync();

        await GameAsserts.ProblemAsync(response, HttpStatusCode.ServiceUnavailable, "daily.no_challenge");
        Assert.Equal(0L, await empty.Api.ScalarAsync<long>("SELECT count(*) FROM daily.sessions"));
        Assert.Equal(0L, await empty.Api.ScalarAsync<long>("SELECT count(*) FROM daily.challenges"));
    }

    [Theory]
    [InlineData(9_000_000_001L)] // Deezer répond « pas d'extrait »
    [InlineData(7_000_000_001L)] // Deezer répond « quota dépassé » : l'état est inconnu, le joueur peut passer
    public async Task Demarrer_MorceauSansExtraitUtilisable_AdresseVide_LeSuivantGardeLaSienne(long deezerId)
    {
        await _game.App.AddChallengeAsync(Today, 1, 2, 3, 4, 5);
        await _game.Api.ExecuteAsync($"UPDATE catalogue.tracks SET deezer_track_id = {deezerId} WHERE id = 3");
        var alice = await _game.NewPlayerAsync();
        var started = await alice.StartAsync();
        await alice.AnswerCorrectlyAsync(started.SessionId, 1, 1);
        var beforeThird = await alice.AnswerCorrectlyAsync(started.SessionId, 2, 1);

        // « Pas d'extrait » est une réponse déterminée (adresse vide) ; « Deezer n'a pas répondu » ne conclut rien (null, le front redemande, piège 16).
        // La réponse qui précède le morceau 3 le dit, la reprise aussi, et les autres morceaux n'ont rien.
        var expected = deezerId == 9_000_000_001L ? "" : null;
        Assert.Equal(expected, beforeThird.NextPreviewUrl);
        var resumed = await alice.StartAsync();

        Assert.Equal(3, resumed.NextPosition);
        Assert.Equal(expected, resumed.Tracks.Single(t => t.Position == 3).PreviewUrl);
        Assert.All(resumed.Tracks.Where(t => t.Position != 3), t => Assert.Null(t.PreviewUrl));
    }

    [Fact]
    public async Task Piege59_Reprendre_NeDonneQueLeMorceauEnCours()
    {
        var alice = await _game.NewPlayerAsync();
        var started = await alice.StartAsync();
        await alice.AnswerCorrectlyAsync(started.SessionId, 1, 1);
        await alice.AnswerCorrectlyAsync(started.SessionId, 2, 1);

        var resumed = await alice.StartAsync();

        Assert.True(resumed.IsResuming);
        Assert.Equal(3, resumed.NextPosition);
        Assert.StartsWith("http", resumed.Tracks.Single(t => t.Position == 3).PreviewUrl);
        Assert.All(resumed.Tracks.Where(t => t.Position != 3), t => Assert.Null(t.PreviewUrl));
    }

    [Fact]
    public async Task Piege59_LaReponseDonneLExtraitDuMorceauSuivant_JamaisApresLeDernier()
    {
        var alice = await _game.NewPlayerAsync();
        var started = await alice.StartAsync();

        var first = await alice.AnswerCorrectlyAsync(started.SessionId, 1, 1);
        var last = await alice.FinishAsync(started.SessionId, fromPosition: 2);

        Assert.StartsWith("http", first.NextPreviewUrl);
        Assert.True(last.Completed);
        Assert.Null(last.NextPreviewUrl);
    }

    [Fact]
    public async Task Demarrer_PartieEnCours_LaReprend_AvecSesReponses()
    {
        var alice = await _game.NewPlayerAsync();
        await _game.GenerateAsync();
        var started = await alice.StartAsync();
        var firstTrack = await _game.TrackAtAsync(Today, 1);
        var answer = await alice.AnswerCorrectlyAsync(started.SessionId, 1, 0.5m);

        var resumed = await alice.StartAsync();

        Assert.True(resumed.IsResuming);
        Assert.Equal(started.SessionId, resumed.SessionId);
        Assert.Equal(2, resumed.NextPosition);
        var done = Assert.Single(resumed.CompletedAnswers);
        // Le morceau répondu est révélé, les autres non.
        Assert.Equal((1, true, true, answer.Score, 0.5m), (done.Position, done.ArtistCorrect, done.TitleCorrect, done.Score, done.ListenedSeconds));
        Assert.Equal(($"Artiste {firstTrack}", $"Titre {firstTrack}", 1000L + firstTrack), (done.CorrectArtist, done.CorrectTitle, done.DeezerTrackId));
        Assert.Null(resumed.CurrentTrack);
        Assert.Equal(1L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM daily.sessions"));
    }

    [Fact]
    public async Task Demarrer_Reprise_RenduLePlancherDuMorceauEnCours()
    {
        var alice = await _game.NewPlayerAsync();
        await _game.GenerateAsync();
        var started = await alice.StartAsync();
        Assert.Equal(HttpStatusCode.NoContent, (await alice.ListenAsync(started.SessionId, 1, 10)).StatusCode);

        var resumed = await alice.StartAsync();

        var current = resumed.CurrentTrack!;
        Assert.Equal((1, 10m), (current.Position, current.ListenedSeconds));
    }

    [Fact]
    public async Task Demarrer_DeuxFoisEnMemeTemps_UneSeulePartie()
    {
        var alice = await _game.NewPlayerAsync();
        await _game.GenerateAsync();

        var responses = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => alice.StartRawAsync()));

        // Double clic, deux onglets : tous reçoivent la même partie, aucun n'échoue sur l'index unique.
        Assert.All(responses, r => Assert.Equal(HttpStatusCode.OK, r.StatusCode));
        var ids = await Task.WhenAll(responses.Select(async r => (await r.Content.ReadFromJsonAsync<StartSessionResponse>(Ct))!.SessionId));
        Assert.Single(ids.Distinct());
        Assert.Equal(1L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM daily.sessions"));
    }

    [Fact]
    public async Task Demarrer_PartieTerminee_409AlreadyPlayed_PartieAbandonnee_409Abandoned()
    {
        var done = await _game.NewPlayerAsync();
        var gaveUp = await _game.NewPlayerAsync();
        await _game.GenerateAsync();
        await done.FinishAsync((await done.StartAsync()).SessionId);
        await gaveUp.AbandonAsync((await gaveUp.StartAsync()).SessionId);

        await GameAsserts.ProblemAsync(await done.StartRawAsync(), HttpStatusCode.Conflict, "daily.already_played");
        await GameAsserts.ProblemAsync(await gaveUp.StartRawAsync(), HttpStatusCode.Conflict, "daily.abandoned");
        Assert.Equal(2L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM daily.sessions"));
    }

    [Fact]
    public async Task Expiration_UnePartieDHierRestee_EnCours_EstExpireeAuDemarrageDAujourdhui()
    {
        var alice = await _game.NewPlayerAsync();
        // Une partie commencée hier et jamais terminée : le joueur est parti sans abandonner.
        await _game.App.AddChallengeAsync(Today.AddDays(-1), 1, 2, 3, 4, 5);
        var old = await _game.Api.ScalarAsync<int>("SELECT nextval('daily.sessions_hilo')::int");
        await _game.Api.ExecuteAsync(
            $"""
            INSERT INTO daily.sessions (id, player_id, challenge_id, status, started_at, total_score, total_listened_seconds)
            SELECT {old}, '{alice.Id}', id, 0, now(), 0, 0 FROM daily.challenges
            """);
        await _game.GenerateAsync();

        var started = await alice.StartAsync();

        Assert.NotEqual(old, started.SessionId);
        Assert.False(started.IsResuming);
        // Expirée (pas abandonnée : les statistiques de l'admin distinguent le bouton de la sortie sans terminer), avec sa date de fin.
        Assert.Equal((short)3, await _game.Api.ScalarAsync<short>($"SELECT status FROM daily.sessions WHERE id = {old}"));
        Assert.NotNull(await _game.Api.ScalarAsync<DateTime?>($"SELECT ended_at FROM daily.sessions WHERE id = {old}"));
        Assert.Equal((short)0, await _game.Api.ScalarAsync<short>($"SELECT status FROM daily.sessions WHERE id = {started.SessionId}"));
    }

    // --- Minuit UTC : la frontière entre deux jours de jeu ---

    [Fact]
    public async Task Piege18_Minuit_UneSecondeAvantLeDefiDuJour_UneSecondeApresCeluiDuLendemain_EtLaVeilleNeSeTermineePlus()
    {
        var alice = await _game.NewPlayerAsync();
        var bob = await _game.NewPlayerAsync();
        await _game.GenerateAsync();
        _game.Time.SetUtcNow(new DateTimeOffset(Today.Year, Today.Month, Today.Day, 23, 59, 59, TimeSpan.Zero));

        // 23:59:59 : c'est encore le défi du jour.
        Assert.Equal("can_start", (await bob.TodayAsync()).State);
        var session = (await alice.StartAsync()).SessionId;
        await alice.AnswerCorrectlyAsync(session, 1, 1);

        // 00:00:00 : le jour de jeu a changé, rien n'est généré par la simple lecture.
        _game.Time.Advance(TimeSpan.FromSeconds(1));
        Assert.Equal("no_challenge", (await bob.TodayAsync()).State);
        Assert.Equal(1L, await _game.App.ChallengeCountAsync());

        // Pas de fenêtre de grâce (piège 18) : la partie commencée avant minuit est refusée, elle ne se termine pas sur la veille. Sinon on
        // pourrait lire les réponses de la veille, publiées à minuit, puis les saisir.
        await GameAsserts.ProblemAsync(await alice.AnswerAsync(session, 2, 1, "x", "y"), HttpStatusCode.Conflict, "daily.abandoned");
        Assert.Equal((short)0, await _game.Api.ScalarAsync<short>($"SELECT status FROM daily.sessions WHERE id = {session}"));

        // Le premier départ après minuit prend le défi du nouveau jour (généré à la volée), pas celui de la veille.
        var started = await bob.StartAsync();
        Assert.False(started.IsResuming);
        Assert.Equal(2L, await _game.App.ChallengeCountAsync());
        Assert.Equal(
            Today.AddDays(1),
            await _game.Api.ScalarAsync<DateOnly>(
                $"SELECT c.date FROM daily.sessions s JOIN daily.challenges c ON c.id = s.challenge_id WHERE s.id = {started.SessionId}"));
    }

    // --- GET /api/daily/today : lecture seule ---

    [Fact]
    public async Task Aujourdhui_SansDefi_NoChallenge_EtNeGenereRien_NiNeCreeAucunJoueur()
    {
        var today = await _game.Api.CreateClient().GetFromJsonAsync<TodayResponse>("/api/daily/today", Ct);

        Assert.Equal(("no_challenge", 0, 0), (today!.State, today.TracksCount, today.CompletedCount));
        Assert.Equal("active", today.Streak.Status);
        Assert.Equal(0L, await _game.App.ChallengeCountAsync());
        Assert.Equal(0L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM players.players"));
    }

    [Fact]
    public async Task Aujourdhui_Visiteur_PeutJouer_AvecLeNombreDeMorceaux()
    {
        await _game.GenerateAsync();

        var today = await _game.Api.CreateClient().GetFromJsonAsync<TodayResponse>("/api/daily/today", Ct);

        Assert.Equal(("can_start", 5, 0), (today!.State, today.TracksCount, today.CompletedCount));
        Assert.Equal(0L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM daily.sessions"));
    }

    [Fact]
    public async Task Aujourdhui_SuitLaPartie_PeutJouer_EnCours_Terminee_Abandonnee()
    {
        var alice = await _game.NewPlayerAsync();
        var bob = await _game.NewPlayerAsync();
        await _game.GenerateAsync();
        Assert.Equal("can_start", (await alice.TodayAsync()).State);

        var aliceSession = (await alice.StartAsync()).SessionId;
        await alice.AnswerCorrectlyAsync(aliceSession, 1, 1);
        await alice.AnswerCorrectlyAsync(aliceSession, 2, 1);
        var inProgress = await alice.TodayAsync();
        Assert.Equal(("resumable", 2), (inProgress.State, inProgress.CompletedCount));

        await alice.FinishAsync(aliceSession, fromPosition: 3);
        var finished = await alice.TodayAsync();
        Assert.Equal(("already_played", 0), (finished.State, finished.CompletedCount));

        await bob.AbandonAsync((await bob.StartAsync()).SessionId);
        Assert.Equal("abandoned", (await bob.TodayAsync()).State);
    }

    private static CancellationToken Ct => TestContext.Current.CancellationToken;
}
