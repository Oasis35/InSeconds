using System.Net;
using System.Text.Json;
using System.Threading.Channels;
using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Live.Application;
using InSeconds.Api.Modules.Live.Domain;
using InSeconds.Api.Modules.Live.Persistence;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.IntegrationTests.Daily;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace InSeconds.IntegrationTests.Live;

/// <summary>Le live par HTTP, comme les téléphones : deux joueurs du début à la fin, les refus, et les pannes de Deezer. L'horloge est simulée.</summary>
public class LiveTests(PostgresFixture postgres) : IAsyncLifetime
{
    private readonly CapturedLogs _logs = new();
    private GameApi _game = null!;
    private Gamer _lea = null!;
    private Gamer _tom = null!;

    public async ValueTask InitializeAsync()
    {
        _game = await GameApi.CreateAsync(await postgres.CreateDatabaseAsync(), tracks: 12, settings: new Dictionary<string, string> { ["Live:Enabled"] = "true" },
            configureServices: services => services.AddSingleton<ILoggerProvider>(_logs));
        _lea = await NewTesterAsync();
        _tom = await NewTesterAsync();
    }

    public async ValueTask DisposeAsync() => await _game.DisposeAsync();

    private async Task<Gamer> NewTesterAsync()
    {
        var gamer = await _game.NewPlayerAsync($"Testeur{Guid.NewGuid():N}"[..14]);
        await _game.Api.ExecuteAsync($"INSERT INTO players.account_permissions (player_id, key, granted_at) VALUES ('{gamer.Id}', 'players.tester', now())");
        return gamer;
    }

    private Task<LiveStateResponse> StateAsync(Gamer gamer) => ReadAsync(gamer.Client.GetAsync("/api/live", Ct));

    private Task<LiveStateResponse> BoardAsync(Gamer gamer) => ReadAsync(gamer.Client.PostAsync("/api/live/board", null, Ct));

    private static Task<HttpResponseMessage> AnswerRawAsync(Gamer gamer, int stop, decimal seconds, string? artist, string? title) =>
        gamer.Client.PostAsJsonAsync("/api/live/answers", new AnswerLive(stop, seconds, artist, title), Ct);

    private static Task<HttpResponseMessage> ListenAsync(Gamer gamer, int stop, decimal seconds) =>
        gamer.Client.PostAsJsonAsync("/api/live/listening", new ListenLive(stop, seconds), Ct);

    /// <summary>L'état rendu, une fois finie la préparation que la demande a pu lancer (elle vit à part de la demande).</summary>
    private async Task<LiveStateResponse> ReadAsync(Task<HttpResponseMessage> request)
    {
        var response = await request;
        await _game.Api.Services.GetRequiredService<LiveDispatcher>().Preparation;
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<LiveStateResponse>(Ct))!;
    }

    private static async Task AssertRefusedAsync(HttpStatusCode status, string code, Task<HttpResponseMessage> request)
    {
        var response = await request;
        Assert.Equal(status, response.StatusCode);
        Assert.Equal(code, (await response.Content.ReadFromJsonAsync<JsonElement>(Ct)).GetProperty("code").GetString());
    }

    /// <summary>Le morceau en cours, lu dans le train lui-même : les téléphones ne le connaissent pas avant leur réponse.</summary>
    private int CurrentTrack() => _game.Api.Services.GetRequiredService<LiveStation>().Look((train, _, _) => train.Stop!.Track.TrackId);

    /// <summary>Le compte à rebours passe, et chacun relit son état comme le fait son téléphone.</summary>
    private async Task<LiveStateResponse> DepartAsync(params Gamer[] gamers)
    {
        _game.Time.Advance(TimeSpan.FromSeconds(5));
        LiveStateResponse last = null!;
        foreach (var gamer in gamers)
            last = await StateAsync(gamer);
        return last;
    }

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task DeuxJoueurs_FontUnTrajetEntierEnsemble()
    {
        await BoardAsync(_lea);
        var boarded = await BoardAsync(_tom);
        Assert.Equal(("countdown", true, 5.0), (boarded.Phase, boarded.Aboard, boarded.NextInSeconds));
        Assert.Null(boarded.Stop);
        Assert.Equal(7, boarded.Durations.Count);

        var tracks = new HashSet<int>();
        for (var i = 1; i <= 5; i++)
        {
            var playing = await DepartAsync(_lea, _tom);
            Assert.Equal(("playing", i, 60.0, true), (playing.Phase, playing.Stop!.Number, playing.Stop.RemainingSeconds, playing.Stop.Playing));
            Assert.Equal(1, playing.WaitingForOthers);
            var id = CurrentTrack();
            tracks.Add(id);

            // Léa trouve tout à 0,5 s : son résultat arrive tout de suite, Tom cherche encore.
            var lea = await ReadAsync(AnswerRawAsync(_lea, i, 0.5m, $"Artiste {id}", $"Titre {id}"));
            Assert.Equal(("playing", 1), (lea.Phase, lea.WaitingForOthers));
            Assert.Equal((true, true, 1000, $"Artiste {id}", $"Titre {id}"),
                (lea.Stop!.Reveal!.ArtistCorrect, lea.Stop.Reveal.TitleCorrect, lea.Stop.Reveal.Score, lea.Stop.Reveal.CorrectArtist, lea.Stop.Reveal.CorrectTitle));

            // Tom ne trouve que l'artiste, à 1 s : la moitié du palier, et plus personne n'est attendu.
            Assert.Equal(HttpStatusCode.NoContent, (await ListenAsync(_tom, i, 1m)).StatusCode);
            var tom = await ReadAsync(AnswerRawAsync(_tom, i, 1m, $"Artiste {id}", "Je ne sais pas"));
            Assert.Equal((425, 0), (tom.Stop!.Reveal!.Score, tom.WaitingForOthers));
        }

        // Cinq morceaux différents, et le train s'arrête : plus personne n'a de trajet en cours.
        Assert.Equal(5, tracks.Count);
        var end = await StateAsync(_lea);
        Assert.Equal(("parked", true, 5000, 5), (end.Phase, end.Trip!.Completed, end.Trip.TotalScore, end.Trip.Stops.Count));
        Assert.Equal((0.0, 0.0), (end.Trip.AverageAnswerSeconds, end.Trip.AverageWaitSeconds));
        Assert.Equal(2125, (await StateAsync(_tom)).Trip!.TotalScore);

        // « Rester à bord » : un nouveau trajet, à zéro.
        var again = await BoardAsync(_lea);
        Assert.Equal(("countdown", 0, 0), (again.Phase, again.Trip!.TotalScore, again.Trip.Stops.Count));
    }

    [Fact]
    public async Task Piege31_RienNIdentifieLeMorceau_AvantSaPropreReponse()
    {
        await BoardAsync(_lea);
        Assert.DoesNotContain("previewUrl\":\"http", await _lea.Client.GetStringAsync("/api/live", Ct), StringComparison.Ordinal);

        await DepartAsync(_lea);
        var id = CurrentTrack();
        var before = await _lea.Client.GetStringAsync("/api/live", Ct);
        Assert.DoesNotContain($"Artiste {id}", before, StringComparison.Ordinal);
        Assert.DoesNotContain($"Titre {id}", before, StringComparison.Ordinal);

        // Tom monte en cours de morceau : il voit le temps qui reste, pas l'extrait, et attend le suivant.
        var tom = await BoardAsync(_tom);
        Assert.Equal((false, null, null), (tom.Stop!.Playing, tom.Stop.PreviewUrl, tom.Stop.Reveal));
        Assert.Equal(1, tom.WaitingForOthers);
        await AssertRefusedAsync(HttpStatusCode.Conflict, "live.not_playing", AnswerRawAsync(_tom, tom.Stop.Number, 0.5m, $"Artiste {id}", null));
    }

    [Fact]
    public async Task LesAutresJoueurs_NArriventQuApresSaPropreReponse_AvecSesPoints_SansTexte()
    {
        await BoardAsync(_lea);
        await BoardAsync(_tom);
        await DepartAsync(_lea, _tom);
        var id = CurrentTrack();

        await ListenAsync(_tom, 1, 1m);
        var tom = await ReadAsync(AnswerRawAsync(_tom, 1, 1m, $"Artiste {id}", "Saisie reconnaissable"));
        var searching = Assert.Single(tom.Stop!.Others);
        Assert.Equal((false, false, false, 0m), (searching.Done, searching.ArtistCorrect, searching.TitleCorrect, searching.ListenedSeconds));

        // Léa cherche encore : elle sait que Tom est à bord, rien ne lui dit qu'il a trouvé.
        var before = await ReadAsync(_lea.Client.GetAsync("/api/live", Ct));
        Assert.StartsWith("Testeur", Assert.Single(before.Riders).Pseudo, StringComparison.Ordinal);
        Assert.Empty(before.Stop!.Others);
        Assert.Equal(before.Riders, before.Stop.Answered);
        // Au classement de la partie, Tom a répondu, sans un point de ce morceau-ci (piège 31).
        Assert.Equal((true, 0, 1), (Assert.Single(before.Stop.Board).Answered, before.Stop.Board[0].Points, before.Stop.Board[0].Since));

        var lea = await ReadAsync(AnswerRawAsync(_lea, 1, 0.5m, null, null));
        var other = Assert.Single(lea.Stop!.Others);
        Assert.StartsWith("Testeur", other.Pseudo, StringComparison.Ordinal);
        Assert.Equal((true, true, false, 1m), (other.Done, other.ArtistCorrect, other.TitleCorrect, other.ListenedSeconds));
        // Ses points sur ce morceau, de quoi classer les deux : ceux que Tom voit chez lui.
        Assert.Equal((tom.Stop.Reveal!.Score, 2), (other.Score, lea.Stop.Players));
        Assert.True(other.Score > 0);
        Assert.DoesNotContain("reconnaissable", await _lea.Client.GetStringAsync("/api/live", Ct), StringComparison.Ordinal);
        Assert.DoesNotContain(_logs.Entries, e => e.Message.Contains(other.Pseudo, StringComparison.Ordinal));
    }

    [Fact]
    public async Task RevelationEnsemble_LeResultatEtLesPointsAttendentLaFinDuMorceau()
    {
        await _game.SetSettingAsync("Live:RevealTogether", "true");
        await BoardAsync(_lea);
        await BoardAsync(_tom);
        await DepartAsync(_lea, _tom);
        var id = CurrentTrack();

        var tom = await ReadAsync(AnswerRawAsync(_tom, 1, 0.5m, $"Artiste {id}", $"Chanson {id}"));
        Assert.Equal((true, null as LiveRevealResponse, 0), (tom.Stop!.Sent, tom.Stop.Reveal, tom.Stop.Others.Count));
        Assert.Equal((0, 0), (tom.Trip!.TotalScore, tom.Trip.Stops.Count));

        // Le classement de la partie ne trahit rien : Tom a répondu, ses points ne bougent pas.
        var line = Assert.Single((await StateAsync(_lea)).Stop!.Board);
        Assert.Equal((true, 0), (line.Answered, line.Points));

        var lea = await ReadAsync(AnswerRawAsync(_lea, 1, 0.5m, null, null));
        Assert.False(lea.Stop!.Sent);
        Assert.NotNull(lea.Stop.Reveal);
        Assert.Equal(2, lea.Stop.Players);
        Assert.Equal((await StateAsync(_tom)).Stop!.Reveal!.Score, Assert.Single(lea.Stop.Others, o => o.Score > 0).Score);
        Assert.NotNull((await StateAsync(_tom)).Stop!.Reveal);
    }

    [Fact]
    public async Task LesFauxAdversaires_JouentAvecUnTesteurSeul_EtSeCoupentParLeReglage()
    {
        await _game.SetSettingAsync("Live:BotsEnabled", "true");
        await _game.SetSettingAsync("Live:BotCount", "2");
        await _game.SetSettingAsync("Live:BotSuccessPercent", "100");
        await BoardAsync(_lea);
        var playing = await DepartAsync(_lea);
        Assert.Equal((2, 0), (playing.WaitingForOthers, playing.Stop!.Others.Count));

        await ReadAsync(AnswerRawAsync(_lea, 1, 0.5m, "Rien", "Rien"));
        // Le téléphone relit toutes les deux secondes, jusqu'à ce que les deux faux adversaires aient répondu.
        LiveStateResponse state;
        var steps = 0;
        do
        {
            _game.Time.Advance(TimeSpan.FromSeconds(2));
            state = await StateAsync(_lea);
        }
        while (state.Phase == "playing" && ++steps < 20);
        Assert.Equal("countdown", state.Phase);
        Assert.Equal(2, state.Stop!.Others.Count);
        Assert.All(state.Stop.Others, o => Assert.Equal((true, true, true), (o.Done, o.ArtistCorrect, o.TitleCorrect)));

        await _game.SetSettingAsync("Live:BotsEnabled", "false");
        Assert.Equal(("playing", 0), ((state = await DepartAsync(_lea)).Phase, state.WaitingForOthers));
    }

    [Fact]
    public async Task LesFauxAdversaires_EnComplement_LaissentLaPlace_EtSuiventLaDifficulteDuMorceau()
    {
        await _game.SetSettingAsync("Live:BotsEnabled", "true");
        await _game.SetSettingAsync("Live:BotsFill", "true");
        await _game.SetSettingAsync("Live:BotCount", "3");
        await _game.SetSettingAsync("Live:BotSuccessPercent", "0");
        // Tout le pool a déjà été trouvé à chaque écoute : le niveau réglé ne compte plus.
        await _game.Api.ExecuteAsync("INSERT INTO live.track_tallies (track_id, answers, found, listened_seconds) SELECT id, 10, 10, 10 FROM catalogue.tracks");
        await BoardAsync(_lea);
        await BoardAsync(_tom);
        Assert.Equal(1, (await DepartAsync(_lea, _tom)).Stop!.Others.Count + (await StateAsync(_lea)).WaitingForOthers - 1);

        await ReadAsync(AnswerRawAsync(_lea, 1, 0.5m, "Rien", "Rien"));
        await ReadAsync(AnswerRawAsync(_tom, 1, 0.5m, "Rien", "Rien"));
        LiveStateResponse state;
        var steps = 0;
        do
        {
            _game.Time.Advance(TimeSpan.FromSeconds(2));
            await StateAsync(_tom);
            state = await StateAsync(_lea);
        }
        while (state.Phase == "playing" && ++steps < 30);
        var bot = Assert.Single(state.Stop!.Others, o => o.Pseudo.EndsWith(SimulatedCrowd.Suffix, StringComparison.Ordinal));
        Assert.Equal((true, true), (bot.ArtistCorrect, bot.TitleCorrect));
    }

    [Fact]
    public async Task LesFauxAdversaires_GardentLeNiveauRegle_TantQuUnMorceauATropPeuDEcoutes()
    {
        await _game.SetSettingAsync("Live:BotsEnabled", "true");
        await _game.SetSettingAsync("Live:BotCount", "1");
        await _game.SetSettingAsync("Live:BotSuccessPercent", "0");
        await _game.Api.ExecuteAsync(
            $"INSERT INTO live.track_tallies (track_id, answers, found, listened_seconds) SELECT id, {SimulatedCrowd.EnoughPlays - 1}, {SimulatedCrowd.EnoughPlays - 1}, 9 FROM catalogue.tracks");
        await BoardAsync(_lea);
        await DepartAsync(_lea);

        await ReadAsync(AnswerRawAsync(_lea, 1, 0.5m, "Rien", "Rien"));
        LiveStateResponse state;
        var steps = 0;
        do
        {
            _game.Time.Advance(TimeSpan.FromSeconds(2));
            state = await StateAsync(_lea);
        }
        while (state.Phase == "playing" && ++steps < 40);
        var bot = Assert.Single(state.Stop!.Others);
        Assert.Equal((false, false), (bot.ArtistCorrect, bot.TitleCorrect));
    }

    [Fact]
    public async Task UneReponseEnRetard_OuEnDouble_EstRefusee()
    {
        await BoardAsync(_lea);
        await BoardAsync(_tom);
        await DepartAsync(_lea, _tom);
        await ReadAsync(AnswerRawAsync(_lea, 1, 0.5m, "Au hasard", null));
        await AssertRefusedAsync(HttpStatusCode.Conflict, "live.already_answered", AnswerRawAsync(_lea, 1, 0.5m, "Au hasard", null));

        // Deux secondes de tolérance pour une réponse partie à la dernière seconde, pas plus.
        for (var i = 0; i < 12; i++)
        {
            _game.Time.Advance(TimeSpan.FromSeconds(5));
            await StateAsync(_tom);
        }
        _game.Time.Advance(TimeSpan.FromSeconds(3));
        await AssertRefusedAsync(HttpStatusCode.Conflict, "live.track_over", AnswerRawAsync(_tom, 1, 0.5m, "Trop tard", null));
        var tom = await StateAsync(_tom);
        Assert.False(tom.Stop!.Reveal!.Answered);
        Assert.Equal(0, tom.Trip!.TotalScore);
    }

    [Fact]
    public async Task Piege35_LePalierAnnonce_NePeutPasEtreSousLEcouteVue()
    {
        await BoardAsync(_lea);
        await DepartAsync(_lea);
        await ListenAsync(_lea, 1, 5m);

        await AssertRefusedAsync(HttpStatusCode.BadRequest, "live.listened_duration_below_verified_minimum", AnswerRawAsync(_lea, 1, 0.5m, "X", null));
        Assert.Equal(5m, (await StateAsync(_lea)).Stop!.ListenedSeconds);
        Assert.Equal(HttpStatusCode.BadRequest, (await ListenAsync(_lea, 1, 4.2m)).StatusCode);
    }

    [Fact]
    public async Task Piege55_LIndiceDuLive_SuitLEcouteVue_ResteASoi_EtNeRetireAucunPoint()
    {
        await BoardAsync(_lea);
        await BoardAsync(_tom);
        var playing = await DepartAsync(_lea, _tom);
        Assert.Equal((2, 2), (playing.Hints.PerTrip, playing.Hints.Remaining));
        Assert.Null(playing.Stop!.Hint);
        await AssertRefusedAsync(HttpStatusCode.Conflict, "live.hint_locked", HintRawAsync(_lea, 1));

        await ListenAsync(_lea, 1, 3m);
        var lea = await ReadAsync(HintRawAsync(_lea, 1));
        Assert.Equal((2, 1), (lea.Stop!.Hint!.Level, lea.Hints.Remaining));
        Assert.Contains(lea.Stop.Hint.Facts, f => f.Kind == "artist_initials");
        Assert.Null(lea.Stop.Reveal);

        var tom = await StateAsync(_tom);
        Assert.Null(tom.Stop!.Hint);
        Assert.Equal(2, tom.Hints.Remaining);

        var id = CurrentTrack();
        var answered = await ReadAsync(AnswerRawAsync(_lea, 1, 3m, $"Artiste {id}", $"Titre {id}"));
        Assert.Equal(answered.Durations.Single(d => d.Seconds == 3m).Score, answered.Stop!.Reveal!.Score);
    }

    private static Task<HttpResponseMessage> HintRawAsync(Gamer gamer, int stop) =>
        gamer.Client.PostAsJsonAsync("/api/live/hints", new HintLive(stop), Ct);

    [Fact]
    public async Task LeLive_EstReserveAuxTesteurs_EtSeFermeParLeReglage()
    {
        var max = await _game.NewPlayerAsync("Max");
        await AssertRefusedAsync(HttpStatusCode.Forbidden, "live.not_allowed", max.Client.GetAsync("/api/live", Ct));
        await AssertRefusedAsync(HttpStatusCode.Forbidden, "live.not_allowed", max.Client.PostAsync("/api/live/board", null, Ct));
        await AssertRefusedAsync(HttpStatusCode.Forbidden, "live.not_allowed", max.Client.GetAsync("/api/live/record", Ct));
        await AssertRefusedAsync(HttpStatusCode.Forbidden, "live.not_allowed", max.Client.GetAsync("/api/live/standings", Ct));
        Assert.Equal(HttpStatusCode.Unauthorized, (await _game.Api.CreateClient().GetAsync("/api/live/record", Ct)).StatusCode);
        Assert.False(await OpenForAsync(max));
        Assert.True(await OpenForAsync(_lea));
        Assert.Equal(HttpStatusCode.Unauthorized, (await _game.Api.CreateClient().GetAsync("/api/live", Ct)).StatusCode);

        await _game.SetSettingAsync("Live:Enabled", "false");
        await AssertRefusedAsync(HttpStatusCode.NotFound, "live.closed", _lea.Client.GetAsync("/api/live", Ct));
        await AssertRefusedAsync(HttpStatusCode.NotFound, "live.closed", _lea.Client.GetAsync("/api/live/record", Ct));
        Assert.False(await OpenForAsync(_lea));
    }

    private static async Task<bool> OpenForAsync(Gamer gamer) => (await AccessAsync(gamer)).Open;

    private static async Task<LiveAccessResponse> AccessAsync(Gamer gamer) =>
        (await gamer.Client.GetFromJsonAsync<LiveAccessResponse>("/api/live/access", Ct))!;

    [Fact]
    public async Task AvantDeMonter_OnVoitQuiJoue_EtLAccueilSeulementCombien()
    {
        Assert.Equivalent(new LiveAccessResponse(true, 0, []), await AccessAsync(_tom), strict: true);
        await BoardAsync(_lea);
        await DepartAsync(_lea);

        var seen = await StateAsync(_tom);
        Assert.StartsWith("Testeur", Assert.Single(seen.Riders).Pseudo, StringComparison.Ordinal);
        // Le pseudo, rien du morceau (piège 31).
        Assert.False(seen.Aboard);
        Assert.Equal((false, (string?)null, (LiveRevealResponse?)null), (seen.Stop!.Playing, seen.Stop.PreviewUrl, seen.Stop.Reveal));
        Assert.Equivalent(new LiveAccessResponse(true, 1, []), await AccessAsync(_tom), strict: true);
        // Regarder ne fait pas monter : Léa ne voit personne.
        Assert.Empty((await StateAsync(_lea)).Riders);

        var max = await _game.NewPlayerAsync("MaxSansDroit");
        Assert.Equivalent(new LiveAccessResponse(false, 0, []), await AccessAsync(max), strict: true);
    }

    private Task InGroupAsync(params Gamer[] members) => _game.Api.ExecuteAsync(
        $"INSERT INTO social.groups (id, name, invite_code, owner_id, created_at) VALUES (900, 'Les Bleus', 'livegrou', '{members[0].Id}', now());"
        + $"INSERT INTO social.group_members (group_id, player_id, joined_at) VALUES {string.Join(',', members.Select(m => $"(900, '{m.Id}', now())"))}");

    [Fact]
    public async Task UnAmiDeGroupe_PasseDevant_EtLAccueilNeNommeQueLui()
    {
        var zoe = await NewTesterAsync();
        await InGroupAsync(_lea, zoe);
        foreach (var gamer in new[] { _lea, _tom, zoe })
            await BoardAsync(gamer);
        var viewer = (await StateAsync(_lea)).Riders;

        Assert.Equal([true, false], viewer.Select(r => r.Friend));
        Assert.All((await StateAsync(_tom)).Riders, r => Assert.False(r.Friend));
        var access = await AccessAsync(_lea);
        Assert.Equal((2, viewer[0].Pseudo), (access.Players, Assert.Single(access.Friends)));
        Assert.Empty((await AccessAsync(_tom)).Friends);

        // Au morceau : qui a répondu, puis le classement, disent aussi lesquels sont des amis.
        await DepartAsync(_lea, _tom, zoe);
        await ReadAsync(AnswerRawAsync(_tom, 1, 0.5m, null, null));
        var searching = await ReadAsync(AnswerRawAsync(zoe, 1, 0.5m, null, null));
        Assert.Equal(3, searching.Stop!.Players);
        Assert.Equal([true, false], (await StateAsync(_lea)).Stop!.Answered.Select(r => r.Friend));
        var others = (await ReadAsync(AnswerRawAsync(_lea, 1, 0.5m, null, null))).Stop!.Others;
        Assert.Equal(viewer[0].Pseudo, Assert.Single(others, o => o.Friend).Pseudo);

        // Le groupe quitté ne se voit plus, au bout d'une minute.
        await _game.Api.ExecuteAsync("DELETE FROM social.group_members WHERE group_id = 900");
        _game.Time.Advance(LiveFriends.Freshness);
        await BoardAsync(zoe);
        Assert.Empty((await AccessAsync(_lea)).Friends);
        Assert.All((await StateAsync(_lea)).Riders, r => Assert.False(r.Friend));
    }

    [Fact]
    public async Task LAccueil_NeCompteJamaisLesFauxAdversaires()
    {
        await _game.SetSettingAsync("Live:BotsEnabled", "true");
        await BoardAsync(_lea);
        await DepartAsync(_lea);

        Assert.Equal(1, (await AccessAsync(_tom)).Players);
        Assert.Equal(4, (await StateAsync(_tom)).Riders.Count);
    }

    [Fact]
    public async Task LesAmis_SontOublies_SansAucuneDemande()
    {
        await InGroupAsync(_lea, _tom);
        await BoardAsync(_lea);
        var friends = _game.Api.Services.GetRequiredService<LiveFriends>();
        Assert.Equal([_tom.Id], friends.Of(_lea.Id));

        for (var minute = 0; minute <= 10; minute++)
            _game.Time.Advance(TimeSpan.FromMinutes(1));

        Assert.Empty(friends.Of(_lea.Id));
    }

    [Fact]
    public async Task LesAmis_SOublientAuDepart_EtUneBaseMuetteNeRefuseRien()
    {
        await InGroupAsync(_lea, _tom);
        await BoardAsync(_lea);
        var friends = _game.Api.Services.GetRequiredService<LiveFriends>();
        await _lea.Client.PostAsync("/api/live/leave", null, Ct);
        Assert.Empty(friends.Of(_lea.Id));

        await _game.Api.ExecuteAsync("ALTER TABLE social.group_members RENAME TO indisponible");

        Assert.True((await BoardAsync(_lea)).Aboard);
        Assert.Contains(_logs.Entries, e => e.Message.StartsWith("Live : lecture des amis", StringComparison.Ordinal));
    }

    /// <summary>Une fois écrits, à part des demandes, ce nombre de morceaux joués.</summary>
    private async Task SavedAsync(long answers)
    {
        for (var attempt = 0; attempt < 100 && await _game.Api.ScalarAsync<long>("SELECT count(*) FROM live.answers") < answers; attempt++)
            await Task.Delay(50, Ct);
        Assert.Equal(answers, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM live.answers"));
    }

    private async Task<int?> RecordAsync(Gamer gamer) => (await gamer.Client.GetFromJsonAsync<LiveRecordResponse>("/api/live/record", Ct))!.Score;

    /// <summary>Un trajet entier de Léa seule, tout trouvé au premier palier ou rien.</summary>
    private async Task<LiveStateResponse> TripAsync(bool found)
    {
        var state = await BoardAsync(_lea);
        for (var i = 0; i < LiveTrain.StopsPerTrip; i++)
        {
            state = await DepartAsync(_lea);
            var id = CurrentTrack();
            state = await ReadAsync(AnswerRawAsync(_lea, state.Stop!.Number, 0.5m, found ? $"Artiste {id}" : null, found ? $"Chanson {id}" : null));
        }

        return state;
    }

    [Fact]
    public async Task UnTrajetFini_GardeSesReponses_LeMeilleurTotal_EtCeQueDonneChaqueMorceau()
    {
        Assert.Null(await RecordAsync(_lea));
        var best = (await TripAsync(found: true)).Trip!;
        Assert.Null(best.RecordBefore);
        await SavedAsync(5);
        Assert.Equal(best.TotalScore, await RecordAsync(_lea));

        var worse = (await TripAsync(found: false)).Trip!;
        Assert.Equal((0, best.TotalScore), (worse.TotalScore, worse.RecordBefore));
        await SavedAsync(10);
        Assert.Equal(best.TotalScore, await RecordAsync(_lea));
        Assert.Null(await RecordAsync(_tom));

        // Deux parties, sans saisie ; et par morceau, des totaux sans joueur.
        Assert.Equal(2L, await _game.Api.ScalarAsync<long>("SELECT count(DISTINCT trip_id) FROM live.answers"));
        Assert.Equal((10L, 5L), (await _game.Api.ScalarAsync<long>("SELECT sum(answers) FROM live.track_tallies"), await _game.Api.ScalarAsync<long>("SELECT sum(found) FROM live.track_tallies")));

        using var scope = _game.Api.Services.CreateScope();
        var totals = await scope.ServiceProvider.GetRequiredService<TrackFeedbackTotals>().ListTotalsAsync(Ct);
        Assert.Equal((10, 5, 5m), (totals.Values.Sum(t => t.Answers), totals.Values.Sum(t => t.Found), totals.Values.Sum(t => t.ListenedSeconds)));
    }

    private Task<LiveStandingsResponse?> StandingsAsync(Gamer gamer) => gamer.Client.GetFromJsonAsync<LiveStandingsResponse>("/api/live/standings", Ct);

    /// <summary>Une partie déjà en base, d'un total donné ; <paramref name="stops"/> sous cinq : pas finie.</summary>
    private Task PastTripAsync(Gamer gamer, int score, int hoursAgo, int stops = LiveTrain.StopsPerTrip) =>
        _game.Api.ExecuteAsync(
            $"""
             INSERT INTO live.answers (player_id, trip_id, artist_correct, title_correct, score, listened_seconds, answered, played_at)
             SELECT '{gamer.Id}', trip.id, true, true, {score / stops}, 0.5, true, '{_game.Time.GetUtcNow().AddHours(-hoursAgo):O}'
             FROM (SELECT gen_random_uuid() AS id) trip, generate_series(1, {stops})
             """);

    [Fact]
    public async Task FinDePartie_DansUnGroupe_LaMeilleurePartieDeLaSemaineDeChacun()
    {
        var nina = await NewTesterAsync();
        var max = await _game.NewPlayerAsync("MaxSansDroit");
        await InGroupAsync(_lea, _tom, nina, max);
        Assert.Equal(new LiveStandingsResponse(null, null), await StandingsAsync(_lea));
        await PastTripAsync(_tom, 4000, hoursAgo: 48);
        await PastTripAsync(_tom, 3000, hoursAgo: 24);
        await PastTripAsync(_tom, 5000, hoursAgo: 24 * 8);
        await PastTripAsync(nina, 4000, hoursAgo: 24, stops: 4);

        var total = (await TripAsync(found: true)).Trip!.TotalScore;

        var standings = (await StandingsAsync(_lea))!;
        Assert.Null(standings.Everyone);
        Assert.Equal("Les Bleus", standings.Group!.Name);
        Assert.Equal([(1, false, true, 4000), (2, true, false, total)], standings.Group.Rows.Select(r => (r.Rank, r.You, r.Friend, r.Score)));
        // Nina n'a qu'une partie inachevée ; Max, sans le droit testeur, ne peut pas jouer : rien ne le lui reproche.
        Assert.StartsWith("Testeur", Assert.Single(standings.Group.Waiting), StringComparison.Ordinal);

        // Une meilleure partie plus tôt dans la semaine : c'est elle qui le classe, pas celle qu'il vient de finir.
        await PastTripAsync(_lea, 4500, hoursAgo: 72);
        Assert.Equal([(1, true, 4500), (2, false, 4000)], (await StandingsAsync(_lea))!.Group!.Rows.Select(r => (r.Rank, r.You, r.Score)));
    }

    [Fact]
    public async Task FinDePartie_UnAmiABord_JoueEncore_PuisCompteDesQuIlAFini()
    {
        await InGroupAsync(_lea, _tom);
        await BoardAsync(_lea);
        await BoardAsync(_tom);
        LiveStateResponse state = null!;
        for (var i = 0; i < LiveTrain.StopsPerTrip; i++)
        {
            state = await DepartAsync(_lea, _tom);
            await ReadAsync(AnswerRawAsync(_lea, state.Stop!.Number, 0.5m, null, null));
            if (i < LiveTrain.StopsPerTrip - 1)
                await ReadAsync(AnswerRawAsync(_tom, state.Stop.Number, 0.5m, null, null));
        }

        // Tom cherche encore : ni « pas encore joué », ni classement de tous à la place.
        var before = (await StandingsAsync(_lea))!;
        Assert.Equal((1, 0, null), (before.Group!.Rows.Count, before.Group.Waiting.Count, before.Everyone));

        await _game.SetSettingAsync("Live:RevealTogether", "true");
        Assert.Equal(new LiveStandingsResponse(null, null), await StandingsAsync(_lea));
        await _game.SetSettingAsync("Live:RevealTogether", "false");

        await ReadAsync(AnswerRawAsync(_tom, state.Stop!.Number, 0.5m, null, null));
        Assert.Equal(2, (await StandingsAsync(_lea))!.Group!.Rows.Count);
    }

    [Fact]
    public async Task FinDePartie_DansPlusieursGroupes_CeluiQuiJoueLePlus_SansPersonneQuiPuisseJouerAucun()
    {
        var max = await _game.NewPlayerAsync("MaxSansDroit");
        await InGroupAsync(_lea, max);
        await TripAsync(found: true);
        Assert.Equal(new LiveStandingsResponse(null, null), await StandingsAsync(_lea));

        await _game.Api.ExecuteAsync(
            $"INSERT INTO social.groups (id, name, invite_code, owner_id, created_at) VALUES (901, 'Les Verts', 'livegrov', '{_tom.Id}', now());"
            + $"INSERT INTO social.group_members (group_id, player_id, joined_at) VALUES (901, '{_lea.Id}', now()), (901, '{_tom.Id}', now())");
        await PastTripAsync(_tom, 1000, hoursAgo: 24);
        Assert.Equal("Les Verts", (await StandingsAsync(_lea))!.Group!.Name);
    }

    [Fact]
    public async Task UnePartieACheval_CompteParSaFin()
    {
        var midnight = new DateTimeOffset(_game.Time.GetUtcNow().UtcDateTime.Date, TimeSpan.Zero);
        using var scope = _game.Api.Services.CreateScope();
        var queries = scope.ServiceProvider.GetRequiredService<ILiveStandingsQueries>();
        await _game.Api.ExecuteAsync(
            $"""
             INSERT INTO live.answers (player_id, trip_id, artist_correct, title_correct, score, listened_seconds, answered, played_at)
             SELECT id, id, true, true, 100, 0.5, true, '{midnight:O}'::timestamptz + make_interval(mins => stop - last)
             FROM (VALUES ('{_lea.Id}'::uuid, 3), ('{_tom.Id}'::uuid, 6)) p(id, last), generate_series(1, 5) stop
             """);

        var only = Assert.Single(await queries.ListBestTripsAsync(midnight, players: null, Ct));
        Assert.Equal((_lea.Id, 500), (only.PlayerId, only.Score));
    }

    [Fact]
    public async Task FinDePartie_SansAmiQuiJoue_LeClassementDuJour_SinonDeLaSemaine_SinonRien()
    {
        await InGroupAsync(_lea, _tom);
        List<Gamer> others = [];
        for (var i = 0; i < 4; i++)
            others.Add(await NewTesterAsync());
        await TripAsync(found: false);

        var alone = (await StandingsAsync(_lea))!;
        Assert.Null(alone.Everyone);
        Assert.Equal((1, 1), (Assert.Single(alone.Group!.Rows).Rank, alone.Group.Waiting.Count));

        foreach (var (other, index) in others.Select((o, i) => (o, i)))
            await PastTripAsync(other, 1000 * (index + 1), hoursAgo: 72);
        var week = (await StandingsAsync(_lea))!.Everyone!;
        Assert.Equal((false, 5, 5), (week.Today, week.Players, week.Own!.Rank));
        Assert.Equal([4000, 3000, 2000], week.Rows.Select(r => r.Score));

        foreach (var other in others)
            await PastTripAsync(other, 500, hoursAgo: 0);
        var today = (await StandingsAsync(_lea))!.Everyone!;
        Assert.Equal((true, 5, true), (today.Today, today.Players, today.Own!.You));
        Assert.Equal([1, 1, 1], today.Rows.Select(r => r.Rank));
        Assert.All(today.Rows, r => Assert.False(r.Friend || r.You));
    }

    [Fact]
    public async Task LesFauxAdversaires_EtQuiNARienEcoute_NeDisentRienDeLaDifficulte()
    {
        await _game.SetSettingAsync("Live:BotsEnabled", "true");
        await BoardAsync(_lea);
        var stop = (await DepartAsync(_lea)).Stop!.Number;
        await ReadAsync(AnswerRawAsync(_lea, stop, 0, null, null));

        await SavedAsync(1);
        Assert.Equal(0L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM live.track_tallies"));
    }

    [Fact]
    public async Task Piege48_SesReponsesEtSonRecord_SortentDansSaCopie_EtPartentAvecLui_PasLesTotauxDesMorceaux()
    {
        await TripAsync(found: true);
        await SavedAsync(5);
        using var scope = _game.Api.Services.CreateScope();
        var data = scope.ServiceProvider.GetServices<IPlayerDataContributor>().Single(c => c.Module == LivePlayerData.ModuleName);

        var export = (LiveDataExport)await data.ExportAsync(_lea.Id, Ct);
        Assert.Equal((5, export.Answers.Sum(a => a.Score)), (export.Answers.Count, export.Record!.Score));
        Assert.All(export.Answers, a => Assert.StartsWith("Artiste", a.Artist, StringComparison.Ordinal));
        Assert.Empty(((LiveDataExport)await data.ExportAsync(_tom.Id, Ct)).Answers);

        Assert.Equal(1, await data.DeleteAsync(_lea.Id, Ct));
        Assert.Equal((0L, 0L), (await _game.Api.ScalarAsync<long>("SELECT count(*) FROM live.answers"), await _game.Api.ScalarAsync<long>("SELECT count(*) FROM live.records")));
        Assert.Equal(5L, await _game.Api.ScalarAsync<long>("SELECT sum(answers) FROM live.track_tallies"));
    }

    [Fact]
    public async Task UnCompteEffaceEnPleinePartie_NeLaisseRien()
    {
        using var scope = _game.Api.Services.CreateScope();
        var results = scope.ServiceProvider.GetRequiredService<ILiveResultStore>();
        var gone = new PlayedTrack(Guid.NewGuid(), Guid.NewGuid(), 1, new StopResult(1, true, true, 1000, 0.5m, true, TimeSpan.FromSeconds(4)), _game.Time.GetUtcNow(), 1000);

        await results.SaveAsync(gone, Ct);

        Assert.Equal((0L, 0L), (await _game.Api.ScalarAsync<long>("SELECT count(*) FROM live.answers"), await _game.Api.ScalarAsync<long>("SELECT count(*) FROM live.records")));
    }

    [Fact]
    public async Task UnMorceauSupprime_AvantOuApresLaReponse_LaisseLaLigneSansNom_EtPerdSesTotaux()
    {
        await BoardAsync(_lea);
        var stop = (await DepartAsync(_lea)).Stop!.Number;
        await _game.Api.ExecuteAsync("DELETE FROM catalogue.tracks WHERE id = " + CurrentTrack());
        await ReadAsync(AnswerRawAsync(_lea, stop, 0.5m, null, null));
        await SavedAsync(1);

        stop = (await DepartAsync(_lea)).Stop!.Number;
        await ReadAsync(AnswerRawAsync(_lea, stop, 0.5m, null, null));
        await SavedAsync(2);
        Assert.Equal(1L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM live.track_tallies"));
        await _game.Api.ExecuteAsync("DELETE FROM catalogue.tracks WHERE id = " + CurrentTrack());

        Assert.Equal((2L, 0L), (await _game.Api.ScalarAsync<long>("SELECT count(*) FROM live.answers WHERE track_id IS NULL"), await _game.Api.ScalarAsync<long>("SELECT count(*) FROM live.track_tallies")));
        using var scope = _game.Api.Services.CreateScope();
        var export = (LiveDataExport)await scope.ServiceProvider.GetServices<IPlayerDataContributor>().Single(c => c.Module == LivePlayerData.ModuleName).ExportAsync(_lea.Id, Ct);
        Assert.All(export.Answers, a => Assert.Equal((null, null), (a.Artist, a.Title)));
    }

    [Fact]
    public async Task Purge_LesReponsesDePlusDe90Jours_PartentEtLeRecordReste()
    {
        await TripAsync(found: true);
        await SavedAsync(5);
        await _game.Api.ExecuteAsync("UPDATE live.answers SET played_at = played_at - interval '91 days' WHERE id IN (SELECT id FROM live.answers ORDER BY id LIMIT 3)");

        using var scope = _game.Api.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<LiveAnswersPurgeJob>().RunAsync(Ct);

        Assert.Equal(2L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM live.answers"));
        Assert.NotNull(await RecordAsync(_lea));
    }

    [Fact]
    public async Task Compteurs_LesJoursPassesSontComptesAvantLaPurge_SansJoueur_EtUneSeuleFois()
    {
        await TripAsync(found: true);
        await SavedAsync(5);
        // Une partie à cheval sur minuit, il y a 92 et 91 jours : une seule partie, le jour où elle commence ; un temps écoulé n'est pas une réponse. Tom est à bord sans rien écouter : il ne compte pas.
        var today = DateOnly.FromDateTime(_game.Time.GetUtcNow().UtcDateTime);
        await _game.Api.ExecuteAsync(
            $"""
             UPDATE live.answers SET played_at = timestamptz '{today.AddDays(-92):yyyy-MM-dd} 23:59:00+00' WHERE id IN (SELECT id FROM live.answers ORDER BY id LIMIT 3);
             UPDATE live.answers SET played_at = timestamptz '{today.AddDays(-91):yyyy-MM-dd} 00:01:00+00' WHERE id IN (SELECT id FROM live.answers ORDER BY id DESC LIMIT 2);
             UPDATE live.answers SET answered = false WHERE id = (SELECT max(id) FROM live.answers);
             INSERT INTO live.answers (player_id, trip_id, artist_correct, title_correct, score, listened_seconds, answered, played_at)
             VALUES ('{_tom.Id}', gen_random_uuid(), false, false, 0, 0, false, timestamptz '{today.AddDays(-91):yyyy-MM-dd} 00:01:00+00');
             """);

        using var scope = _game.Api.Services.CreateScope();
        var job = scope.ServiceProvider.GetRequiredService<LiveAnswersPurgeJob>();
        var report = Assert.IsType<Dictionary<string, object?>>(await job.RunAsync(Ct));

        Assert.Equal((6, 92), (report["answers"], report["daysCounted"]));
        const string Days = "SELECT string_agg(date || ':' || players || ',' || trips || ',' || answers, ' ' ORDER BY date) FROM live.day_stats WHERE players > 0";
        var expected = $"{today.AddDays(-92):yyyy-MM-dd}:1,1,3 {today.AddDays(-91):yyyy-MM-dd}:1,0,1";
        Assert.Equal(expected, await _game.Api.ScalarAsync<string>(Days));
        // Les réponses sont parties, les compteurs restent tels quels la nuit suivante.
        Assert.Equal(0, Assert.IsType<Dictionary<string, object?>>(await job.RunAsync(Ct))["daysCounted"]);
        Assert.Equal(expected, await _game.Api.ScalarAsync<string>(Days));
    }

    [Fact]
    public async Task Compteurs_EnEchec_LaPurgeDesReponsesNePartPas()
    {
        await TripAsync(found: true);
        await SavedAsync(5);
        await _game.Api.ExecuteAsync("UPDATE live.answers SET played_at = played_at - interval '91 days'");
        await _game.Api.ExecuteAsync("ALTER TABLE live.day_stats RENAME TO indisponible");

        using var scope = _game.Api.Services.CreateScope();
        await Assert.ThrowsAnyAsync<Exception>(() => scope.ServiceProvider.GetRequiredService<LiveAnswersPurgeJob>().RunAsync(Ct));

        Assert.Equal(5L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM live.answers"));
    }

    [Fact]
    public async Task UneBaseEnPanne_NArretePasLaPartie_EtSeJournalise()
    {
        await BoardAsync(_lea);
        await _game.Api.ExecuteAsync("ALTER TABLE live.answers RENAME TO indisponible");
        var stop = (await DepartAsync(_lea)).Stop!.Number;

        Assert.NotNull((await ReadAsync(AnswerRawAsync(_lea, stop, 0.5m, null, null))).Stop!.Reveal);

        for (var attempt = 0; attempt < 100 && !_logs.Entries.Any(e => e.Message.StartsWith("Live : résultat", StringComparison.Ordinal)); attempt++)
            await Task.Delay(50, Ct);
        Assert.Contains(_logs.Entries, e => e.Message.StartsWith("Live : résultat", StringComparison.Ordinal));
    }

    private static Task<HttpResponseMessage> VoteAsync(Gamer gamer, int stop, string vote) => gamer.Client.PostAsJsonAsync("/api/live/votes", new VoteLive(stop, vote), Ct);

    private Task<string?> VotesAsync() => _game.Api.ScalarAsync<string>("SELECT coalesce(string_agg(track_id || ':' || more || '/' || less, ','), '') FROM live.track_votes");

    [Fact]
    public async Task UnVote_SeCompteParMorceau_ApresSonResultat_EtSeChange_SansAucunJoueur()
    {
        await BoardAsync(_lea);
        await BoardAsync(_tom);
        await DepartAsync(_lea, _tom);
        // Voter dirait qu'on a reconnu le morceau : pas avant son propre résultat.
        await AssertRefusedAsync(HttpStatusCode.Conflict, "live.not_playing", VoteAsync(_lea, 1, "less"));
        Assert.Equal("", await VotesAsync());

        await ReadAsync(AnswerRawAsync(_lea, 1, 0.5m, null, null));
        Assert.Equal("less", (await ReadAsync(VoteAsync(_lea, 1, "less"))).Stop!.Vote);
        await ReadAsync(VoteAsync(_lea, 1, "less"));
        Assert.Equal($"{CurrentTrack()}:0/1", await VotesAsync());
        Assert.Null((await StateAsync(_tom)).Stop!.Vote);

        await ReadAsync(AnswerRawAsync(_tom, 1, 0.5m, null, null));
        await ReadAsync(VoteAsync(_tom, 1, "less"));
        Assert.Equal("more", (await ReadAsync(VoteAsync(_lea, 1, "more"))).Stop!.Vote);
        Assert.Equal($"{CurrentTrack()}:1/1", await VotesAsync());

        Assert.Equal(HttpStatusCode.BadRequest, (await VoteAsync(_lea, 1, "jamais")).StatusCode);
        Assert.Equal(["less", "more", "track_id"], (await _game.Api.ScalarAsync<string>(
            "SELECT string_agg(column_name, ',' ORDER BY column_name) FROM information_schema.columns WHERE table_schema = 'live' AND table_name = 'track_votes'"))!.Split(','));
    }

    [Fact]
    public async Task UnVoteQuiNePeutPasEtreCompte_SAnnule_EtPeutSeRefaire()
    {
        await BoardAsync(_lea);
        await DepartAsync(_lea);
        await ReadAsync(AnswerRawAsync(_lea, 1, 0.5m, null, null));
        await _game.Api.ExecuteAsync("ALTER TABLE live.track_votes RENAME TO indisponible");

        Assert.Equal(HttpStatusCode.InternalServerError, (await VoteAsync(_lea, 1, "more")).StatusCode);

        await _game.Api.ExecuteAsync("ALTER TABLE live.indisponible RENAME TO track_votes");
        Assert.Null((await StateAsync(_lea)).Stop!.Vote);
        await ReadAsync(VoteAsync(_lea, 1, "more"));
        Assert.Equal($"{CurrentTrack()}:1/0", await VotesAsync());
    }

    [Fact]
    public async Task LesVotes_SeLisentDansLePoolDeLAdmin()
    {
        await _game.Api.ExecuteAsync("INSERT INTO live.track_votes (track_id, more, less) VALUES (2, 3, 1), (4, 0, 0)");

        var pool = (await _game.App.Admin().GetFromJsonAsync<List<TrackListItem>>("/api/admin/catalogue/tracks", Ct))!;

        Assert.Equal((2, new TrackFeedback(3, 1)), Assert.Single(pool.Where(t => t.Feedback is not null).Select(t => (t.Id, t.Feedback!))));
    }

    [Fact]
    public async Task DeuxVotesQuiSeCroisent_DonnentLeBonTotal_QuelQueSoitLeurOrdre()
    {
        await using var scope = _game.Api.Services.CreateAsyncScope();
        var votes = scope.ServiceProvider.GetRequiredService<ILiveVoteStore>();

        // « Encore », puis « Moins souvent » : le second arrive le premier en base.
        await votes.ApplyAsync(new VoteChange(3, LiveVotes.More, LiveVotes.Less), Ct);
        Assert.Equal(new TrackFeedback(0, 1), (await votes.ListAsync(Ct))[3]);
        await votes.ApplyAsync(new VoteChange(3, null, LiveVotes.More), Ct);

        Assert.Equal(new TrackFeedback(0, 1), (await votes.ListAsync(Ct))[3]);
    }

    [Fact]
    public async Task UnMorceauQuiSauteSonTour_NePassePas_TantQueLePoolNAPasFaitLeTour()
    {
        await _game.Api.ExecuteAsync("DELETE FROM catalogue.tracks WHERE id > 2");
        _game.Api.Services.GetRequiredService<LiveStation>().Visit((train, _) => { train.StartNewRound([1]); return true; });

        await BoardAsync(_lea);
        await DepartAsync(_lea);

        Assert.Equal(2, CurrentTrack());
    }

    [Fact]
    public async Task UnMorceauMalNote_ResteTirable()
    {
        await _game.Api.ExecuteAsync("DELETE FROM catalogue.tracks WHERE id > 1; INSERT INTO live.track_votes (track_id, more, less) VALUES (1, 0, 50)");

        await BoardAsync(_lea);
        await DepartAsync(_lea);

        Assert.Equal(1, CurrentTrack());
    }

    [Fact]
    public async Task DeezerEnPanne_LeTrainAttend_PuisRepart()
    {
        _game.Api.FakeDeezer.Intercept = (_, _) => Task.FromResult<HttpResponseMessage?>(new HttpResponseMessage(HttpStatusCode.ServiceUnavailable));
        await BoardAsync(_lea);
        var waiting = await DepartAsync(_lea);
        Assert.Equal(("countdown", 0.0), (waiting.Phase, waiting.NextInSeconds));

        // Une panne ne dit rien du morceau (piège 16) : tout le pool reste jouable.
        Assert.Equal(12, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.tracks WHERE preview_status = 1"));

        _game.Api.FakeDeezer.Intercept = null;
        _game.Time.Advance(TimeSpan.FromSeconds(3));
        await StateAsync(_lea);
        Assert.Equal("playing", (await StateAsync(_lea)).Phase);
    }

    [Fact]
    public async Task UnMorceauDuDefiDuJour_NePartJamais()
    {
        await _game.App.AddChallengeAsync(DailyApi.Today, [.. Enumerable.Range(1, 11)]);

        await BoardAsync(_lea);

        await DepartAsync(_lea);
        Assert.Equal(12, CurrentTrack());

        // Il ne reste que des morceaux du défi : le pool a fait le tour, le seul autre repart plutôt que de bloquer le train.
        await ReadAsync(AnswerRawAsync(_lea, 1, 0.5m, null, null));
        Assert.Equal(2, (await DepartAsync(_lea)).Stop!.Number);
        Assert.Equal(12, CurrentTrack());
    }

    [Fact]
    public async Task UneReponse_NAttendJamaisDeezer()
    {
        await BoardAsync(_lea);
        await DepartAsync(_lea);
        var release = new TaskCompletionSource();
        _game.Api.FakeDeezer.Intercept = async (_, _) => { await release.Task; return null; };

        // Seule à bord, sa réponse ferme le morceau et lance la préparation du suivant : son résultat arrive quand même tout de suite.
        var response = await AnswerRawAsync(_lea, 1, 0.5m, "Au hasard", null);
        var state = (await response.Content.ReadFromJsonAsync<LiveStateResponse>(Ct))!;
        Assert.Equal(("countdown", 1, 1), (state.Phase, state.Stop!.Number, state.Trip!.Stops.Count));
        Assert.NotNull(state.Stop.Reveal);

        release.SetResult();
        await StateAsync(_lea);
        Assert.Equal(2, (await DepartAsync(_lea)).Stop!.Number);
    }

    [Fact]
    public async Task UnMorceauSansExtrait_EstMisDeCote_EtUnAutrePart()
    {
        await _game.Api.ExecuteAsync("UPDATE catalogue.tracks SET deezer_track_id = 9000000000 + id WHERE id <= 2; DELETE FROM catalogue.tracks WHERE id > 3");

        await BoardAsync(_lea);
        await DepartAsync(_lea);

        Assert.Equal(3, CurrentTrack());
    }

    [Fact]
    public async Task SansPlusAucuneDemande_LesJoueursSontOublies()
    {
        await BoardAsync(_lea);
        var station = _game.Api.Services.GetRequiredService<LiveStation>();

        // Le mode se ferme : plus aucune demande n'atteint le train, et l'identifiant de Léa ne reste pas pour autant.
        await _game.SetSettingAsync("Live:Enabled", "false");
        _game.Time.Advance(TimeSpan.FromMinutes(10));

        Assert.False(station.Look((train, _, _) => train.Find(_lea.Id) is not null));
    }

    [Fact]
    public async Task ChaqueJoueurEstOublie_ASonHeure_MemeSiUnAutreEstPartiApresLui()
    {
        await BoardAsync(_lea);
        _game.Time.Advance(TimeSpan.FromMinutes(9));
        await BoardAsync(_tom);
        var station = _game.Api.Services.GetRequiredService<LiveStation>();

        _game.Time.Advance(TimeSpan.FromMinutes(1));

        // Lu tel quel : c'est le réveil qui l'a oubliée, pas cette lecture.
        Assert.Equal((false, true), station.Read((train, _, _) => (train.Find(_lea.Id) is not null, train.Find(_tom.Id) is not null)));
    }

    [Fact]
    public async Task LesJournaux_NePortentNiLaSaisie_NiLAdresseDeLExtrait()
    {
        await BoardAsync(_lea);
        var preview = (await DepartAsync(_lea)).Stop!.PreviewUrl!;
        await ReadAsync(AnswerRawAsync(_lea, 1, 0.5m, "Saisie reconnaissable", "Autre saisie reconnaissable"));

        var messages = _logs.Entries.Select(e => e.Message).ToList();
        Assert.Contains(messages, m => m.StartsWith("Live : morceau", StringComparison.Ordinal));
        Assert.DoesNotContain(messages, m => m.Contains("reconnaissable", StringComparison.Ordinal) || m.Contains(preview, StringComparison.Ordinal));
    }

    [Fact]
    public async Task EnDirect_LeTrainPart_SansQuAucunTelephoneNeLeDemande()
    {
        await _game.SetSettingAsync("Live:PushEnabled", "true");
        await BoardAsync(_lea);

        _game.Time.Advance(TimeSpan.FromSeconds(5));

        var station = _game.Api.Services.GetRequiredService<LiveStation>();
        var changed = 0;
        station.Moved += moved => changed += moved ? 1 : 0;
        Assert.Equal(1, station.Look((train, _, _) => train.Stop?.Number));

        // Plus personne ne demande rien : au bout de l'absence, le morceau se ferme de lui-même.
        _game.Time.Advance(TimeSpan.FromSeconds(10));
        Assert.True(changed > 0);
        Assert.False(station.Look((train, _, _) => train.Stop!.IsOpen));
    }

    /// <summary>La connexion d'un téléphone au direct, par le WebSocket du serveur de test ; les états reçus sont mis en file.</summary>
    private async Task<(HubConnection Hub, Channel<LiveStateResponse> States)> ConnectAsync(Gamer gamer, string? origin = null)
    {
        var server = _game.Api.Server;
        var states = Channel.CreateUnbounded<LiveStateResponse>();
        var hub = new HubConnectionBuilder()
            .WithUrl(new Uri(server.BaseAddress, LiveHub.Path), HttpTransportType.WebSockets, options =>
            {
                options.SkipNegotiation = true;
                options.WebSocketFactory = async (context, ct) =>
                {
                    var client = server.CreateWebSocketClient();
                    client.ConfigureRequest = request =>
                    {
                        request.Headers["X-Test-Player"] = gamer.Id.ToString();
                        if (origin is not null)
                            request.Headers.Origin = origin;
                    };
                    return await client.ConnectAsync(context.Uri, ct);
                };
            })
            .Build();
        hub.On<LiveStateResponse>(LiveHub.StateMessage, state => states.Writer.TryWrite(state));
        await hub.StartAsync(Ct);
        return (hub, states);
    }

    private static async Task<LiveStateResponse> NextAsync(Channel<LiveStateResponse> states, Func<LiveStateResponse, bool> wanted)
    {
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(Ct);
        limit.CancelAfter(TimeSpan.FromSeconds(10));
        LiveStateResponse state;
        do
        {
            state = await states.Reader.ReadAsync(limit.Token);
        }
        while (!wanted(state));
        return state;
    }

    [Fact]
    public async Task EnDirect_ChacunRecoitSonEtat_SansLAvoirDemande()
    {
        await _game.SetSettingAsync("Live:PushEnabled", "true");
        var (leaHub, lea) = await ConnectAsync(_lea);
        var (tomHub, tom) = await ConnectAsync(_tom);
        await using var disposeLea = leaHub;
        await using var disposeTom = tomHub;
        await InGroupAsync(_lea, _tom);
        Assert.True((await BoardAsync(_lea)).Push);
        await BoardAsync(_tom);

        _game.Time.Advance(TimeSpan.FromSeconds(5));

        var departure = await NextAsync(lea, s => s.Phase == "playing");
        Assert.NotNull(departure.Stop!.PreviewUrl);
        await NextAsync(tom, s => s.Phase == "playing");

        // Tom répond : Léa, qui cherche encore, apprend seulement qu'on attend une personne de moins.
        var id = CurrentTrack();
        await ReadAsync(AnswerRawAsync(_tom, 1, 0.5m, $"Artiste {id}", null));
        var after = await NextAsync(lea, s => s.WaitingForOthers == 0);
        Assert.True(Assert.Single(after.Stop!.Answered).Friend);
        Assert.Empty(after.Stop.Others);
        Assert.Null(after.Stop.Reveal);
        Assert.True(after.Sequence > departure.Sequence);
    }

    [Fact]
    public async Task EnDirect_LaReponseDUnFauxAdversaire_EstPoussee_SansQueRienNeSoitDemande()
    {
        await _game.SetSettingAsync("Live:PushEnabled", "true");
        await _game.SetSettingAsync("Live:BotsEnabled", "true");
        await _game.SetSettingAsync("Live:BotCount", "1");
        // Il trouve tout : il répond bien avant la fin du temps.
        await _game.SetSettingAsync("Live:BotSuccessPercent", "100");
        await _game.SetSettingAsync("Live:AbsenceSeconds", "60");
        var (leaHub, lea) = await ConnectAsync(_lea);
        await using var disposeLea = leaHub;
        await BoardAsync(_lea);
        _game.Time.Advance(TimeSpan.FromSeconds(5));
        await NextAsync(lea, s => s.Phase == "playing" && s.WaitingForOthers == 1);

        _game.Time.Advance(TimeSpan.FromSeconds(30));

        await NextAsync(lea, s => s.WaitingForOthers == 0);
    }

    [Fact]
    public async Task EnDirect_LaConnexion_EstRefusee_SansDroitSansReglageOuDUnAutreSite()
    {
        var max = await _game.NewPlayerAsync("Max");

        async Task AssertClosedAsync(Gamer gamer)
        {
            var closed = new TaskCompletionSource();
            var (hub, _) = await ConnectAsync(gamer);
            await using var dispose = hub;
            hub.Closed += _ => { closed.TrySetResult(); return Task.CompletedTask; };
            if (hub.State != HubConnectionState.Disconnected)
                await closed.Task.WaitAsync(TimeSpan.FromSeconds(10), Ct);
        }

        // Direct fermé : même un testeur est raccroché.
        await AssertClosedAsync(_lea);
        await _game.SetSettingAsync("Live:PushEnabled", "true");
        await AssertClosedAsync(max);

        await _game.SetSettingAsync("Security:OriginCheck:Mode", "\"Enforce\"");
        await Assert.ThrowsAnyAsync<Exception>(() => ConnectAsync(_lea, "https://ailleurs.example"));
    }

    [Fact]
    public async Task Descendre_NeFaitPlusAttendreLesAutres()
    {
        await BoardAsync(_lea);
        await BoardAsync(_tom);
        await DepartAsync(_lea, _tom);
        await ReadAsync(AnswerRawAsync(_lea, 1, 0.5m, null, null));

        Assert.Equal(HttpStatusCode.NoContent, (await _tom.Client.PostAsync("/api/live/leave", null, Ct)).StatusCode);

        Assert.Equal(("countdown", 0), ((await StateAsync(_lea)).Phase, (await StateAsync(_lea)).WaitingForOthers));
        Assert.False((await StateAsync(_tom)).Aboard);
    }

    [Fact]
    public async Task LAccueil_QuiDemandeSiLeLiveEstOuvert_NeComptePasCommePresence()
    {
        await BoardAsync(_lea);
        _game.Time.Advance(TimeSpan.FromSeconds(11));
        Assert.True(await OpenForAsync(_lea));

        // Léa est absente depuis 11 s : le train s'est arrêté, Tom le trouve à quai.
        Assert.Equal("parked", (await StateAsync(_tom)).Phase);
    }
}
