using System.Net;
using System.Net.Http.Json;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.Deezer;
using InSeconds.IntegrationTests.Daily;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace InSeconds.IntegrationTests.Playlists;

/// <summary>
/// Les remplacements d'extraits vus des playlists (chantier B3a) : une playlist faite à la main ne rétrécit plus quand un titre devient muet si une version jouable existe,
/// les lignes du pool gardent leur identifiant d'origine, et un muet vu au jeu ou à la vérification est mis en file pour qu'on lui cherche une version.
/// </summary>
public class SubstitutionPlaylistsTests(PostgresFixture postgres) : IAsyncLifetime
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private readonly ScriptedPlaylistSource _source = new();
    private readonly ScriptedFinder _finder = new();
    private GameApi _game = null!;

    public ValueTask InitializeAsync() => ValueTask.CompletedTask;

    public ValueTask DisposeAsync() => _game?.DisposeAsync() ?? ValueTask.CompletedTask;

    private async Task StartAsync()
    {
        _game = await GameApi.CreateAsync(
            await postgres.CreateDatabaseAsync(), tracks: 0,
            settings: new Dictionary<string, string>(),
            services =>
            {
                services.RemoveAll<IPlaylistSource>();
                services.AddSingleton<IPlaylistSource>(_source);
                services.RemoveAll<IPlayableVersionFinder>();
                services.AddSingleton<IPlayableVersionFinder>(_finder);
            });
        _game.Time.SetUtcNow(DateTimeOffset.UtcNow);
    }

    private async Task<Gamer> NewTesterAsync(string pseudo)
    {
        var gamer = await _game.NewPlayerAsync(pseudo);
        await _game.Api.ExecuteAsync($"INSERT INTO players.account_permissions (player_id, key, granted_at) VALUES ('{gamer.Id}', 'players.tester', now())");
        return gamer;
    }

    private static async Task<PlaylistChallengeResponse> CreateAsync(Gamer gamer, int count) =>
        (await (await gamer.Client.PostAsJsonAsync("/api/playlists/custom", new CreateHandMadePlaylist("Mes tubes", [.. Enumerable.Range(1, count).Select(i => (long)i)]), Ct))
            .Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;

    private Task AddSubstitutionAsync(long original, long replacement) =>
        _game.Api.ExecuteAsync($"""
            INSERT INTO catalogue.deezer_substitutions (original_deezer_track_id, original_artist, original_title, replacement_deezer_track_id, replacement_artist, replacement_title, kind, origin, status, created_at, last_read_at)
            VALUES ({original}, 'Trouvé {original}', 'Titre', {replacement}, 'Trouvé {original}', 'Version {replacement}', 2, 3, 0, now(), now())
            """);

    private async Task MakeSilentAsync(params long[] ids) =>
        await _game.Api.ExecuteAsync($"UPDATE playlists.playlist_pool_additions SET preview_state = 2 WHERE deezer_track_id IN ({string.Join(',', ids)})");

    private async Task<long> RedrawStatusAsync(Gamer alice, string code) =>
        (long)(await alice.Client.PostAsync($"/api/playlists/{code}/redraw", null, Ct)).StatusCode;

    [Fact]
    public async Task UnePlaylistFaiteALaMain_NeRetrecitPas_QuandLesMuetsOntUneVersionJouable()
    {
        await StartAsync();
        var alice = await NewTesterAsync("Alice");
        var created = await CreateAsync(alice, 7);
        // Trois muets sur sept : quatre jouables seulement, donc refusé sans remplacement ; avec leurs versions jouables, le pool reste à sept.
        await MakeSilentAsync(1, 2, 3);
        Assert.Equal((long)HttpStatusCode.Conflict, await RedrawStatusAsync(alice, created.Code));
        await AddSubstitutionAsync(1, 101);
        await AddSubstitutionAsync(2, 102);

        Assert.Equal((long)HttpStatusCode.OK, await RedrawStatusAsync(alice, created.Code));

        // Les lignes du pool gardent leur identifiant d'origine.
        Assert.Equal(3, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_pool_additions WHERE deezer_track_id IN (1, 2, 3) AND preview_state = 2"));
        Assert.Equal(0, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_pool_additions WHERE deezer_track_id IN (101, 102)"));
    }

    [Fact]
    public async Task RefuserUnRemplacement_RetablitLEtatDAvant_AuTirageSuivant()
    {
        await StartAsync();
        var alice = await NewTesterAsync("Alice");
        var created = await CreateAsync(alice, 7);
        await MakeSilentAsync(1, 2, 3);
        await AddSubstitutionAsync(1, 101);
        await AddSubstitutionAsync(2, 102);
        Assert.Equal((long)HttpStatusCode.OK, await RedrawStatusAsync(alice, created.Code));

        // Refusés dans l'admin : les deux titres redeviennent muets, il ne reste que quatre jouables.
        await _game.Api.ExecuteAsync("UPDATE catalogue.deezer_substitutions SET status = 1, rejected_at = now() WHERE original_deezer_track_id IN (1, 2)");

        Assert.Equal((long)HttpStatusCode.Conflict, await RedrawStatusAsync(alice, created.Code));
    }

    [Fact]
    public async Task LaVerificationDuPool_MetEnFileLesNouveauxMuets_AvecLOrigineDuPool()
    {
        await StartAsync();
        var alice = await NewTesterAsync("Alice");
        await CreateAsync(alice, 8);
        _source.WithoutPreview.Add(2);
        _finder.Answer = new PlayableVersionLookup.Found(
            new DeezerTrack(902, "Trouvé 2", "Version", "https://p/x.mp3", null, null, 1, 5, null, 200, null), InSeconds.Deezer.SubstitutionKind.CloseVersion);
        _game.Time.Advance(PoolPreviewChecks.RecheckAfter + TimeSpan.FromMinutes(1));

        await alice.Client.GetAsync("/api/playlists/mine", Ct);

        for (var i = 0; i < 200 && await _game.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.deezer_substitutions WHERE original_deezer_track_id = 2") == 0; i++)
        {
            _game.Time.Advance(TimeSpan.FromMilliseconds(300));
            await Task.Delay(25, Ct);
        }

        Assert.Equal(902, await _game.Api.ScalarAsync<long>("SELECT replacement_deezer_track_id FROM catalogue.deezer_substitutions WHERE original_deezer_track_id = 2"));
        Assert.Equal(3, await _game.Api.ScalarAsync<short>("SELECT origin FROM catalogue.deezer_substitutions WHERE original_deezer_track_id = 2"));
    }

    [Fact]
    public async Task LeRemplacantDUnMuet_AppartientAuTirage_PasLeMuet()
    {
        await StartAsync();
        var alice = await NewTesterAsync("Alice");
        var created = await CreateAsync(alice, 5);
        await MakeSilentAsync(1);
        await AddSubstitutionAsync(1, 101);

        // Cinq morceaux au pool (quatre jouables et le remplaçant) : le tirage de cinq prend tout.
        Assert.Equal((long)HttpStatusCode.OK, await RedrawStatusAsync(alice, created.Code));

        var ids = await _game.Api.ScalarAsync<string>(
            "SELECT string_agg(t.deezer_track_id::text, ',' ORDER BY t.deezer_track_id) FROM playlists.playlist_challenge_tracks t " +
            "WHERE t.challenge_id = (SELECT max(id) FROM playlists.playlist_challenges)");
        Assert.Equal("2,3,4,5,101", ids);
    }

    [Fact]
    public async Task UnMuetVuAuJeu_EstMisEnFile_EtSaVersionJouableApparaitEnBase()
    {
        await StartAsync();
        var alice = await NewTesterAsync("Alice");
        var created = await CreateAsync(alice, 10);
        var tracks = await _game.Api.ScalarAsync<string>(
            "SELECT string_agg(deezer_track_id::text, ',') FROM playlists.playlist_challenge_tracks WHERE challenge_id = (SELECT min(id) FROM playlists.playlist_challenges)");
        var silent = tracks!.Split(',').Select(long.Parse).First();
        _source.WithoutPreview.Add(silent);
        _finder.Answer = new PlayableVersionLookup.Found(
            new DeezerTrack(900, "Artiste", "Version", "https://p/x.mp3", null, null, 1, 5, null, 200, null), InSeconds.Deezer.SubstitutionKind.CloseVersion);

        Assert.Equal(HttpStatusCode.OK, (await alice.Client.GetAsync($"/api/playlists/{created.Code}/previews", Ct)).StatusCode);

        for (var i = 0; i < 100 && await _game.Api.ScalarAsync<long>($"SELECT count(*) FROM catalogue.deezer_substitutions WHERE original_deezer_track_id = {silent}") == 0; i++)
            await Task.Delay(100, Ct);
        Assert.Equal(900, await _game.Api.ScalarAsync<long>($"SELECT replacement_deezer_track_id FROM catalogue.deezer_substitutions WHERE original_deezer_track_id = {silent}"));
        Assert.Equal(3, await _game.Api.ScalarAsync<short>($"SELECT origin FROM catalogue.deezer_substitutions WHERE original_deezer_track_id = {silent}"));
    }

    private async Task<long> FirstTrackOfFirstChallengeAsync() =>
        await _game.Api.ScalarAsync<long>(
            "SELECT deezer_track_id FROM playlists.playlist_challenge_tracks WHERE challenge_id = (SELECT min(id) FROM playlists.playlist_challenges) ORDER BY position LIMIT 1");

    [Fact]
    public async Task UnDefiDejaEnvoye_EchangeSonTitreMuetContreSaVersionJouable()
    {
        await StartAsync();
        var alice = await NewTesterAsync("Alice");
        var created = await CreateAsync(alice, 10);
        var muet = await FirstTrackOfFirstChallengeAsync();
        await AddSubstitutionAsync(muet, 900);
        _source.WithoutPreview.Add(muet);

        Assert.Equal(HttpStatusCode.OK, (await alice.Client.GetAsync($"/api/playlists/{created.Code}/previews", Ct)).StatusCode);

        // La ligne du défi porte la version jouable, son type et le titre remplacé ; la date de muet est effacée.
        Assert.Equal(900, await FirstTrackOfFirstChallengeAsync());
        Assert.Equal(2, await _game.Api.ScalarAsync<short>("SELECT substitution FROM playlists.playlist_challenge_tracks WHERE deezer_track_id = 900"));
        Assert.Equal(muet, await _game.Api.ScalarAsync<long>("SELECT substituted_from_track_id FROM playlists.playlist_challenge_tracks WHERE deezer_track_id = 900"));
        Assert.Equal(0, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_challenge_tracks WHERE deezer_track_id = 900 AND silent_noted_at IS NOT NULL"));
        Assert.Null(await _game.Api.ScalarAsync<string>("SELECT cover_url FROM playlists.playlist_challenge_tracks WHERE deezer_track_id = 900"));
    }

    private Task<string> ChallengeTrackIdsAsync(int challengeId) =>
        _game.Api.ScalarAsync<string>($"SELECT string_agg(deezer_track_id::text, ',' ORDER BY position) FROM playlists.playlist_challenge_tracks WHERE challenge_id = {challengeId}")!;

    [Fact]
    public async Task UnRemplacantDejaDansLeDefi_NEstPasEchange_LeTitreResteMuet()
    {
        await StartAsync();
        var alice = await NewTesterAsync("Alice");
        var created = await CreateAsync(alice, 10);
        var ids = (await ChallengeTrackIdsAsync(1)).Split(',').Select(long.Parse).ToList();
        await AddSubstitutionAsync(ids[0], ids[1]);
        _source.WithoutPreview.Add(ids[0]);

        await alice.Client.GetAsync($"/api/playlists/{created.Code}/previews", Ct);

        Assert.Equal(string.Join(',', ids), await ChallengeTrackIdsAsync(1));
        // Il reste noté muet : le créateur en est prévenu.
        Assert.Equal(1, await _game.Api.ScalarAsync<long>($"SELECT count(*) FROM playlists.playlist_challenge_tracks WHERE deezer_track_id = {ids[0]} AND silent_noted_at IS NOT NULL"));
    }

    [Fact]
    public async Task UnRemplacantQuiEstLuiMemeRemplace_GardeLePremierTitreDOrigine()
    {
        await StartAsync();
        var alice = await NewTesterAsync("Alice");
        var created = await CreateAsync(alice, 10);
        var first = await FirstTrackOfFirstChallengeAsync();
        await _game.Api.ExecuteAsync($"UPDATE playlists.playlist_challenge_tracks SET deezer_track_id = 900, substitution = 2, substituted_from_track_id = {first} WHERE challenge_id = 1 AND position = 1");
        await AddSubstitutionAsync(900, 901);
        _source.WithoutPreview.Add(900);

        await alice.Client.GetAsync($"/api/playlists/{created.Code}/previews", Ct);

        Assert.Equal(901, await FirstTrackOfFirstChallengeAsync());
        Assert.Equal(first, await _game.Api.ScalarAsync<long>("SELECT substituted_from_track_id FROM playlists.playlist_challenge_tracks WHERE challenge_id = 1 AND position = 1"));
    }

    // La revue des remplacements (piège 61) : un refus ou un changement de l'admin se voit dans les défis déjà tirés, au démarrage d'une partie ou à la lecture des extraits.

    /// <summary>Un défi de dix morceaux dont le premier, muet, a été échangé contre 900 par la lecture des extraits ; rend le créateur, le lien et l'original.</summary>
    private async Task<(Gamer Alice, string Code, long Original)> SwappedChallengeAsync()
    {
        await StartAsync();
        var alice = await NewTesterAsync("Alice");
        var created = await CreateAsync(alice, 10);
        var original = await FirstTrackOfFirstChallengeAsync();
        await AddSubstitutionAsync(original, 900);
        _source.WithoutPreview.Add(original);
        Assert.Equal(HttpStatusCode.OK, (await alice.Client.GetAsync($"/api/playlists/{created.Code}/previews", Ct)).StatusCode);
        Assert.Equal(900, await FirstTrackOfFirstChallengeAsync());
        return (alice, created.Code, original);
    }

    private Task RejectSubstitutionAsync(long original) =>
        _game.Api.ExecuteAsync($"UPDATE catalogue.deezer_substitutions SET status = 1, rejected_at = now(), decided_at = now() WHERE original_deezer_track_id = {original} AND status = 0");

    [Fact]
    public async Task UnRemplacementChange_LeDefiDejaTireSuitLeNouveauRemplacant()
    {
        var (alice, code, original) = await SwappedChallengeAsync();
        await RejectSubstitutionAsync(original);
        await AddSubstitutionAsync(original, 901);

        Assert.Equal(HttpStatusCode.OK, (await alice.Client.GetAsync($"/api/playlists/{code}/previews", Ct)).StatusCode);

        Assert.Equal(901, await FirstTrackOfFirstChallengeAsync());
        Assert.Equal("Version 901", await _game.Api.ScalarAsync<string>("SELECT title FROM playlists.playlist_challenge_tracks WHERE challenge_id = 1 AND position = 1"));
        Assert.Equal(2, await _game.Api.ScalarAsync<short>("SELECT substitution FROM playlists.playlist_challenge_tracks WHERE challenge_id = 1 AND position = 1"));
        Assert.Equal(original, await _game.Api.ScalarAsync<long>("SELECT substituted_from_track_id FROM playlists.playlist_challenge_tracks WHERE challenge_id = 1 AND position = 1"));
        Assert.Null(await _game.Api.ScalarAsync<string>("SELECT cover_url FROM playlists.playlist_challenge_tracks WHERE challenge_id = 1 AND position = 1"));
    }

    [Fact]
    public async Task Piege61_UnRemplacementRefuse_LeDefiDejaTireReprendLOriginal_QuiRedevientMuet()
    {
        var (alice, code, original) = await SwappedChallengeAsync();
        await RejectSubstitutionAsync(original);

        Assert.Equal(HttpStatusCode.OK, (await alice.Client.GetAsync($"/api/playlists/{code}/previews", Ct)).StatusCode);

        Assert.Equal(original, await FirstTrackOfFirstChallengeAsync());
        Assert.Equal($"Trouvé {original}", await _game.Api.ScalarAsync<string>("SELECT artist FROM playlists.playlist_challenge_tracks WHERE challenge_id = 1 AND position = 1"));
        Assert.Equal("Titre", await _game.Api.ScalarAsync<string>("SELECT title FROM playlists.playlist_challenge_tracks WHERE challenge_id = 1 AND position = 1"));
        Assert.Equal(0, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_challenge_tracks WHERE substitution IS NOT NULL OR substituted_from_track_id IS NOT NULL"));
        // Le titre est de nouveau vu muet : le créateur en est prévenu, et le couple refusé n'est pas réappliqué.
        Assert.Equal(1, await _game.Api.ScalarAsync<long>($"SELECT count(*) FROM playlists.playlist_challenge_tracks WHERE deezer_track_id = {original} AND silent_noted_at IS NOT NULL"));
    }

    [Fact]
    public async Task UnRemplacementRefuse_LeDefiEstRealigneAvantQueLaPartieNeFigeLesMorceaux()
    {
        var (_, code, original) = await SwappedChallengeAsync();
        await RejectSubstitutionAsync(original);
        var bob = await _game.NewPlayerAsync("Bob");

        Assert.Equal(HttpStatusCode.OK, (await bob.Client.PostAsync($"/api/playlists/{code}/sessions", null, Ct)).StatusCode);

        Assert.Equal(original, await FirstTrackOfFirstChallengeAsync());
    }

    [Fact]
    public async Task UnePartieEnCours_NeVoitJamaisUnRemplacementRefuse_LeDefiResteCommeIlEtait()
    {
        var (alice, code, original) = await SwappedChallengeAsync();
        Assert.Equal(HttpStatusCode.OK, (await alice.Client.PostAsync($"/api/playlists/{code}/sessions", null, Ct)).StatusCode);
        await RejectSubstitutionAsync(original);
        await AddSubstitutionAsync(original, 901);

        await alice.Client.GetAsync($"/api/playlists/{code}/previews", Ct);

        Assert.Equal(900, await FirstTrackOfFirstChallengeAsync());
        Assert.Equal(original, await _game.Api.ScalarAsync<long>("SELECT substituted_from_track_id FROM playlists.playlist_challenge_tracks WHERE challenge_id = 1 AND position = 1"));
    }

    [Fact]
    public async Task UneLignePurgee_NiActiveNiRefusee_NeChangeRienDansLeDefi()
    {
        var (alice, code, _) = await SwappedChallengeAsync();
        await _game.Api.ExecuteAsync("DELETE FROM catalogue.deezer_substitutions");

        await alice.Client.GetAsync($"/api/playlists/{code}/previews", Ct);

        Assert.Equal(900, await FirstTrackOfFirstChallengeAsync());
        Assert.Equal(2, await _game.Api.ScalarAsync<short>("SELECT substitution FROM playlists.playlist_challenge_tracks WHERE challenge_id = 1 AND position = 1"));
    }

    [Fact]
    public async Task UnNouveauRemplacantDejaDansLeDefi_LeMorceauRefuseRedevientLOriginal()
    {
        var (alice, code, original) = await SwappedChallengeAsync();
        var second = await _game.Api.ScalarAsync<long>("SELECT deezer_track_id FROM playlists.playlist_challenge_tracks WHERE challenge_id = 1 AND position = 2");
        await RejectSubstitutionAsync(original);
        await AddSubstitutionAsync(original, second);

        await alice.Client.GetAsync($"/api/playlists/{code}/previews", Ct);

        // Le nouveau remplaçant est déjà un morceau du défi : jamais deux fois ; le remplaçant refusé ne reste pas, l'original revient.
        Assert.Equal(original, await FirstTrackOfFirstChallengeAsync());
        Assert.Equal(second, await _game.Api.ScalarAsync<long>("SELECT deezer_track_id FROM playlists.playlist_challenge_tracks WHERE challenge_id = 1 AND position = 2"));
    }

    [Fact]
    public async Task UnRemplacantEnChaine_NEstJamaisRamene_SansCoupleRefuse()
    {
        var (alice, code, original) = await SwappedChallengeAsync();
        // Le remplaçant 900 devient muet à son tour et a sa propre version 901 : le défi suit la chaîne, sans que l'admin n'ait rien décidé.
        await AddSubstitutionAsync(900, 901);
        _source.WithoutPreview.Add(900);
        await alice.Client.GetAsync($"/api/playlists/{code}/previews", Ct);
        Assert.Equal(901, await FirstTrackOfFirstChallengeAsync());

        await alice.Client.GetAsync($"/api/playlists/{code}/previews", Ct);

        Assert.Equal(901, await FirstTrackOfFirstChallengeAsync());
        Assert.Equal(original, await _game.Api.ScalarAsync<long>("SELECT substituted_from_track_id FROM playlists.playlist_challenge_tracks WHERE challenge_id = 1 AND position = 1"));
    }

    [Fact]
    public async Task UnRangDejaRepondu_NeChangeJamais_MemeSonRemplacementRefuse()
    {
        var (alice, code, original) = await SwappedChallengeAsync();
        var bob = await _game.NewPlayerAsync("Bob");
        // Bob a fini sa partie : il a répondu au rang 1 sur le morceau qu'il a entendu (900) ; sa révélation ne change jamais.
        await _game.Api.ExecuteAsync(
            $"INSERT INTO playlists.play_sessions (id, player_id, challenge_id, status, started_at, ended_at, total_score, total_listened_seconds) VALUES (9001, '{bob.Id}', 1, 1, now(), now(), 100, 3)");
        await _game.Api.ExecuteAsync(
            "INSERT INTO playlists.play_answers (session_id, position, listened_seconds, artist_correct, title_correct, score, hint_level, answered_at) VALUES (9001, 1, 3, true, true, 100, 0, now())");
        await RejectSubstitutionAsync(original);

        await alice.Client.GetAsync($"/api/playlists/{code}/previews", Ct);

        Assert.Equal(900, await FirstTrackOfFirstChallengeAsync());
        Assert.Equal(original, await _game.Api.ScalarAsync<long>("SELECT substituted_from_track_id FROM playlists.playlist_challenge_tracks WHERE challenge_id = 1 AND position = 1"));
    }

    [Fact]
    public async Task UneRequeteSimultanee_QuiARealigneLeDefi_NeLaisseJamaisUnDefiChargeAvecLeMorceauRefuse()
    {
        var (alice, code, original) = await SwappedChallengeAsync();
        await RejectSubstitutionAsync(original);
        using var scope = _game.Api.Services.CreateScope();
        var challenges = scope.ServiceProvider.GetRequiredService<IChallengeStore>();
        var challenge = (await challenges.FindByCodeAsync(code, Ct))!;
        Assert.Equal(900, challenge.Tracks.First(t => t.Position == 1).DeezerTrackId);
        // Une autre requête réaligne le défi en base avant la nôtre : notre UPDATE ne trouve plus rien, mais le défi chargé doit suivre.
        await alice.Client.GetAsync($"/api/playlists/{code}/previews", Ct);
        Assert.Equal(original, await FirstTrackOfFirstChallengeAsync());

        await ChallengeRealignment.RealignAsync(challenge, challenges, scope.ServiceProvider.GetRequiredService<ITrackSubstitutions>(), Ct);

        Assert.Equal(original, challenge.Tracks.First(t => t.Position == 1).DeezerTrackId);
    }

    [Fact]
    public async Task UnMorceauQuiNEstPasUnRemplacement_NeBougeJamais_MemeSiSonIdentifiantEstRemplace()
    {
        await StartAsync();
        var alice = await NewTesterAsync("Alice");
        var created = await CreateAsync(alice, 10);
        var first = await FirstTrackOfFirstChallengeAsync();
        // Un remplacement actif existe pour ce titre, mais le défi (tiré avant lui) porte toujours l'original jouable : rien à réaligner.
        await AddSubstitutionAsync(first, 900);
        await RejectSubstitutionAsync(first);

        await alice.Client.GetAsync($"/api/playlists/{created.Code}/previews", Ct);

        Assert.Equal(first, await FirstTrackOfFirstChallengeAsync());
    }

    [Fact]
    public async Task Piege31_LesReponsesPubliquesNeDisentRienDuRemplacement()
    {
        await StartAsync();
        var alice = await NewTesterAsync("Alice");
        var created = await CreateAsync(alice, 10);
        var muet = await FirstTrackOfFirstChallengeAsync();
        await AddSubstitutionAsync(muet, 900);
        _source.WithoutPreview.Add(muet);

        var previews = await (await alice.Client.GetAsync($"/api/playlists/{created.Code}/previews", Ct)).Content.ReadAsStringAsync(Ct);
        var again = await (await alice.Client.GetAsync($"/api/playlists/{created.Code}/previews", Ct)).Content.ReadAsStringAsync(Ct);
        var pub = await (await _game.Api.CreateClient().GetAsync($"/api/playlists/{created.Code}", Ct)).Content.ReadAsStringAsync(Ct);
        var started = await (await alice.Client.PostAsync($"/api/playlists/{created.Code}/sessions", null, Ct)).Content.ReadAsStringAsync(Ct);

        foreach (var body in new[] { previews, again, pub, started })
        {
            Assert.DoesNotContain("substitut", body, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("substituted", body, StringComparison.OrdinalIgnoreCase);
        }
    }

    [Fact]
    public async Task UnePlaylistQuiRetrecit_LeDefiDejaTireGardeSesTitres_LeNouveauTireSurLesRestants()
    {
        await StartAsync();
        var alice = await NewTesterAsync("Alice");
        _source.Reading = ScriptedPlaylistSource.Found("Playlist", 6);
        var created = (await (await alice.Client.PostAsJsonAsync("/api/playlists", new CreatePlaylistChallenge("123456"), Ct)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;
        var before = await ChallengeTrackIdsAsync(1);
        // Le titre 6 sort de la playlist.
        _source.Reading = ScriptedPlaylistSource.Found("Playlist", 5);

        Assert.Equal((long)HttpStatusCode.OK, await RedrawStatusAsync(alice, created.Code));

        // Le défi déjà tiré garde ses cinq titres et reste jouable ; le nouveau ne tire que sur les cinq restants.
        Assert.Equal(before, await ChallengeTrackIdsAsync(1));
        Assert.Equal(HttpStatusCode.OK, (await alice.Client.GetAsync($"/api/playlists/{created.Code}/previews", Ct)).StatusCode);
        Assert.Equal(0, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_challenge_tracks WHERE challenge_id = 2 AND deezer_track_id > 5"));
    }

    private static async Task<MyPlaylistResponse> MineAsync(Gamer alice) =>
        Assert.Single((await alice.Client.GetFromJsonAsync<MyPlaylistsResponse>("/api/playlists/mine", Ct))!.Playlists);

    [Fact]
    public async Task TesPlaylists_NeCompteQueLesMuetsSansVersionJouable()
    {
        await StartAsync();
        var alice = await NewTesterAsync("Alice");
        await CreateAsync(alice, 7);
        await MakeSilentAsync(1, 2, 3);
        await AddSubstitutionAsync(1, 101);
        await AddSubstitutionAsync(2, 102);

        var mine = await MineAsync(alice);

        // Quatre jouables et deux versions jouables : six ; un seul muet reste sans solution (« Que faire ? » ne parle que de lui).
        Assert.Equal(6, mine.CurrentPlayableTracks);
        Assert.Equal(1, mine.SilentTracks);
    }

    [Fact]
    public async Task TesPlaylists_UneVersionDejaDansLePool_NeCompteQueUneFois()
    {
        await StartAsync();
        var alice = await NewTesterAsync("Alice");
        await CreateAsync(alice, 7);
        await MakeSilentAsync(1);
        await AddSubstitutionAsync(1, 5);

        var mine = await MineAsync(alice);

        Assert.Equal(6, mine.CurrentPlayableTracks);
        Assert.Equal(0, mine.SilentTracks);
    }

    [Fact]
    public async Task TesPlaylists_DeuxMuetsQuiPartagentLaMemeVersion_NeComptentQuUneJouable()
    {
        await StartAsync();
        var alice = await NewTesterAsync("Alice");
        await CreateAsync(alice, 7);
        await MakeSilentAsync(1, 2);
        await AddSubstitutionAsync(1, 101);
        await _game.Api.ExecuteAsync("""
            INSERT INTO catalogue.deezer_substitutions (original_deezer_track_id, original_artist, original_title, replacement_deezer_track_id, replacement_artist, replacement_title, kind, origin, status, created_at, last_read_at)
            VALUES (2, 'A', 'T', 101, 'A', 'T', 2, 3, 0, now(), now())
            """);

        var mine = await MineAsync(alice);

        // Cinq jouables et une seule version (101) pour deux muets : six, comme le tirage qui n'ajoute 101 qu'une fois ; plus aucun muet.
        Assert.Equal(6, mine.CurrentPlayableTracks);
        Assert.Equal(0, mine.SilentTracks);
    }

    [Fact]
    public async Task UnePartieEnCours_NeChangeJamaisDeMorceau()
    {
        await StartAsync();
        var alice = await NewTesterAsync("Alice");
        var created = await CreateAsync(alice, 10);
        var muet = await FirstTrackOfFirstChallengeAsync();
        Assert.Equal(HttpStatusCode.OK, (await alice.Client.PostAsync($"/api/playlists/{created.Code}/sessions", null, Ct)).StatusCode);
        await AddSubstitutionAsync(muet, 900);
        _source.WithoutPreview.Add(muet);

        await alice.Client.GetAsync($"/api/playlists/{created.Code}/previews", Ct);

        Assert.Equal(muet, await FirstTrackOfFirstChallengeAsync());
        Assert.Equal(0, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_challenge_tracks WHERE substitution IS NOT NULL"));
    }

    [Fact]
    public async Task UnNouveauTirage_ECritLeTypeDuRemplacementEtLeTitreRemplace()
    {
        await StartAsync();
        var alice = await NewTesterAsync("Alice");
        var created = await CreateAsync(alice, 5);
        await MakeSilentAsync(1);
        await AddSubstitutionAsync(1, 101);

        Assert.Equal((long)HttpStatusCode.OK, await RedrawStatusAsync(alice, created.Code));

        Assert.Equal(2, await _game.Api.ScalarAsync<short>("SELECT substitution FROM playlists.playlist_challenge_tracks WHERE deezer_track_id = 101"));
        Assert.Equal(1, await _game.Api.ScalarAsync<long>("SELECT substituted_from_track_id FROM playlists.playlist_challenge_tracks WHERE deezer_track_id = 101"));
        Assert.Equal(0, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_challenge_tracks WHERE deezer_track_id <> 101 AND substitution IS NOT NULL"));
    }

    [Fact]
    public async Task Piege16_UnMorceauSansReponseDeDeezer_NEstPasMisEnFile()
    {
        await StartAsync();
        var alice = await NewTesterAsync("Alice");
        var created = await CreateAsync(alice, 10);
        _source.UnavailablePreview.Add(3);

        await alice.Client.GetAsync($"/api/playlists/{created.Code}/previews", Ct);
        await Task.Delay(500, Ct);

        Assert.Equal(0, _finder.Calls);
        Assert.Equal(0, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.deezer_substitutions"));
    }

    private sealed class ScriptedFinder : IPlayableVersionFinder
    {
        private int _calls;

        public PlayableVersionLookup Answer { get; set; } = new PlayableVersionLookup.NoneFound();

        public int Calls => Volatile.Read(ref _calls);

        public Task<PlayableVersionLookup> FindAsync(PlayableVersionQuery original, CancellationToken ct = default)
        {
            Interlocked.Increment(ref _calls);
            return Task.FromResult(Answer);
        }
    }
}
