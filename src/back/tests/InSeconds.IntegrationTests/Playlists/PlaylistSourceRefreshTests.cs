using System.Net.Http.Json;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.IntegrationTests.Daily;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace InSeconds.IntegrationTests.Playlists;

/// <summary>
/// La taille, l'empreinte et l'accessibilité des playlists Deezer déjà utilisées : un tirage les lit, l'ouverture de « Tes playlists » (et chaque battement de l'écran)
/// met en file la vérification de celles qui n'ont pas été vues depuis 45 secondes (au plus <c>Playlists:RefreshOnOpenMax</c>, jamais deux fois), et ce que la
/// vérification trouve se lit à la liste suivante. Une playlist qui a changé (taille ou empreinte) est relue à côté ; le ▶ ne l'attend jamais. Une réponse
/// « indisponible » ne change rien (piège 16).
/// </summary>
public class PlaylistSourceRefreshTests(PostgresFixture postgres) : IAsyncLifetime
{
    private const long PlaylistId = 9876543210;

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private readonly ScriptedPlaylistSource _deezer = new();
    private GameApi _game = null!;

    public async ValueTask InitializeAsync()
    {
        _game = await GameApi.CreateAsync(
            await postgres.CreateDatabaseAsync(), tracks: 0, settings: new Dictionary<string, string> { ["Playlists:RefreshOnOpenMax"] = "2" },
            services =>
            {
                services.RemoveAll<IPlaylistSource>();
                services.AddSingleton<IPlaylistSource>(_deezer);
            });
        _game.Time.SetUtcNow(DateTimeOffset.UtcNow);
    }

    public ValueTask DisposeAsync() => _game.DisposeAsync();

    private async Task<Gamer> NewTesterAsync(string pseudo)
    {
        var gamer = await _game.NewPlayerAsync(pseudo);
        await _game.Api.ExecuteAsync($"INSERT INTO players.account_permissions (player_id, key, granted_at) VALUES ('{gamer.Id}', 'players.tester', now())");
        return gamer;
    }

    private static async Task<PlaylistChallengeResponse> CreateAsync(Gamer gamer, string pasted = "https://www.deezer.com/fr/playlist/9876543210") =>
        (await (await gamer.Client.PostAsJsonAsync("/api/playlists", new CreatePlaylistChallenge(pasted), Ct)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;

    private static async Task<MyPlaylistsResponse> MineAsync(Gamer gamer) =>
        (await gamer.Client.GetFromJsonAsync<MyPlaylistsResponse>("/api/playlists/mine", Ct))!;

    /// <summary>
    /// La file traite une vérification à la fois, avec une pause sur l'horloge de l'API (fausse en test) : on la fait avancer pendant l'attente.
    /// </summary>
    private async Task WaitForAsync(Func<bool> condition)
    {
        for (var i = 0; i < 200 && !condition(); i++)
        {
            _game.Time.Advance(TimeSpan.FromMilliseconds(300));
            await Task.Delay(25, Ct);
        }

        Assert.True(condition(), "La vérification n'a pas eu lieu à temps.");
    }

    private async Task<int> ClaimedCountAsync() =>
        (int)await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_sources WHERE refresh_claimed_at IS NOT NULL");

    private async Task<Gamer> TesterWithOldPlaylistAsync(string title = "Soirée 90s", int count = 20)
    {
        _deezer.Reading = ScriptedPlaylistSource.Found(title, count);
        var alice = await NewTesterAsync("Alice");
        await CreateAsync(alice);
        // Plus de 45 secondes : la playlist est « à revérifier ».
        _game.Time.Advance(TimeSpan.FromMinutes(6));
        return alice;
    }

    [Fact]
    public async Task UnTirage_NoteLaTailleAnnoncee_EtLaListeNeMetRienEnFileTantQuElleEstRecente()
    {
        _deezer.Reading = ScriptedPlaylistSource.Found("Soirée 90s", 20);
        var alice = await NewTesterAsync("Alice");
        await CreateAsync(alice);

        var mine = await MineAsync(alice);

        var line = Assert.Single(mine.Playlists);
        Assert.Equal((20, null, false, 0), (line.AnnouncedTracks, line.TruncatedAt, line.Gone, mine.Refreshing));
        Assert.Empty(_deezer.Checked);
    }

    [Fact]
    public async Task OuvrirLaListe_VerifieUnePlaylistPasVueDepuisPlusDe45Secondes_EtLaRelitQuandElleAChange()
    {
        var alice = await TesterWithOldPlaylistAsync();
        _deezer.Check = new PlaylistCheck.Found(1500);

        var opened = await MineAsync(alice);
        await WaitForAsync(() => _deezer.Refreshed.Count == 1);
        // La taille s'enregistre après la relecture (et libère la ligne) : on attend aussi elle.
        await WaitForAsync(() => ClaimedCountAsync().GetAwaiter().GetResult() == 0);
        var next = Assert.Single((await MineAsync(alice)).Playlists);

        Assert.Equal(1, opened.Refreshing);
        // 1500 titres annoncés : plus que le plafond de lecture (1200 par défaut), la liste le dit.
        Assert.Equal((1500, 1200, false), (next.AnnouncedTracks, next.TruncatedAt, next.Gone));
        // Forcée : la playlist a changé. Jamais oubliée d'abord : l'ancienne liste reste servie pendant la lecture.
        Assert.Equal([(PlaylistId, true)], _deezer.Refreshed);
        Assert.Empty(_deezer.Forgotten);
    }

    [Fact]
    public async Task UneEmpreinteQuiChange_MemeATailleEgale_FaitRelireLaPlaylist()
    {
        var alice = await TesterWithOldPlaylistAsync();
        _deezer.Check = new PlaylistCheck.Found(20, "aaa");
        await MineAsync(alice);
        await WaitForAsync(() => _deezer.Refreshed.Count == 1);
        await WaitForAsync(() => ClaimedCountAsync().GetAwaiter().GetResult() == 0);

        // Un titre remplacé par un autre : la taille ne bouge pas, l'empreinte oui.
        _game.Time.Advance(TimeSpan.FromMinutes(2));
        _deezer.Check = new PlaylistCheck.Found(20, "bbb");
        await MineAsync(alice);
        await WaitForAsync(() => _deezer.Refreshed.Count == 2);
        // L'empreinte s'enregistre après la relecture (et libère la ligne) : on attend aussi elle.
        await WaitForAsync(() => ClaimedCountAsync().GetAwaiter().GetResult() == 0);

        Assert.Equal(("bbb", true), (await _game.Api.ScalarAsync<string>("SELECT checksum FROM playlists.playlist_sources"), _deezer.Refreshed[1].Force));
        // La première vérification (empreinte inconnue avant elle) n'a rien forcé : seul le réchauffage du cache est parti.
        Assert.False(_deezer.Refreshed[0].Force);
    }

    [Fact]
    public async Task UneRelectureQuiEchoue_NEnregistrePasLeChangement_LaVerificationSuivanteLeRevoit()
    {
        var alice = await TesterWithOldPlaylistAsync();
        _deezer.Check = new PlaylistCheck.Found(41, "aaa");
        _deezer.RefreshSucceeds = false;
        await MineAsync(alice);
        await WaitForAsync(() => _deezer.Refreshed.Count == 1);
        await WaitForAsync(() => ClaimedCountAsync().GetAwaiter().GetResult() == 0);
        // Deezer n'a pas répondu à la relecture : la taille connue reste l'ancienne, le changement sera revu.
        _game.Time.Advance(TimeSpan.FromMinutes(2));
        _deezer.RefreshSucceeds = true;
        await MineAsync(alice);
        await WaitForAsync(() => _deezer.Refreshed.Count == 2);

        Assert.True(_deezer.Refreshed[1].Force);
        await WaitForAsync(() => ClaimedCountAsync().GetAwaiter().GetResult() == 0);
        Assert.Equal(41, Assert.Single((await MineAsync(alice)).Playlists).AnnouncedTracks);
    }

    [Fact]
    public async Task UneEmpreinteInconnueDUnCote_NeDitRienDuChangement()
    {
        var alice = await TesterWithOldPlaylistAsync();
        _deezer.Check = new PlaylistCheck.Found(20, "aaa");
        await MineAsync(alice);
        await WaitForAsync(() => _deezer.Refreshed.Count == 1);
        await WaitForAsync(() => ClaimedCountAsync().GetAwaiter().GetResult() == 0);

        // Deezer ne donne plus d'empreinte cette fois : taille égale, rien n'est forcé (seul le réchauffage du cache part).
        _game.Time.Advance(TimeSpan.FromMinutes(2));
        _deezer.Check = new PlaylistCheck.Found(20);
        await MineAsync(alice);
        await WaitForAsync(() => _deezer.Refreshed.Count == 2);

        Assert.False(_deezer.Refreshed[1].Force);
    }

    [Fact]
    public async Task UneTailleInchangee_NeForcePasLaRelecture_MaisReveilleLeCacheDesPlusRecentes()
    {
        var alice = await TesterWithOldPlaylistAsync();
        _deezer.Check = new PlaylistCheck.Found(20);

        await MineAsync(alice);
        await WaitForAsync(() => _deezer.Checked.Count == 1);
        await WaitForAsync(() => ClaimedCountAsync().GetAwaiter().GetResult() == 0);
        await WaitForAsync(() => _deezer.Refreshed.Count == 1);

        // Pas forcée : la source ne relit que si le cache de la playlist a expiré (le retour après plusieurs jours).
        Assert.Equal([(PlaylistId, false)], _deezer.Refreshed);
        Assert.Empty(_deezer.Forgotten);
    }

    [Fact]
    public async Task UnePlaylistDisparue_EstMarqueeDisparue_EtLeCacheEstOublie()
    {
        var alice = await TesterWithOldPlaylistAsync();
        _deezer.Check = new PlaylistCheck.NotFound();

        await MineAsync(alice);
        await WaitForAsync(() => _deezer.Checked.Count == 1);
        await WaitForAsync(() => ClaimedCountAsync().GetAwaiter().GetResult() == 0);
        // Le cache est oublié après l'enregistrement de la disparition (qui libère la ligne) : on attend aussi cet oubli.
        await WaitForAsync(() => _deezer.Forgotten.Count == 1);
        var line = Assert.Single((await MineAsync(alice)).Playlists);

        Assert.True(line.Gone);
        // La dernière taille connue est gardée.
        Assert.Equal(20, line.AnnouncedTracks);
        Assert.Equal([PlaylistId], _deezer.Forgotten);
    }

    [Fact]
    public async Task Piege16_DeezerQuiNeRepondPas_NeChangeRien()
    {
        var alice = await TesterWithOldPlaylistAsync();
        _deezer.Check = new PlaylistCheck.Unavailable();

        await MineAsync(alice);
        await WaitForAsync(() => _deezer.Checked.Count == 1);
        // La fin de la vérification : une écriture à tort après la réponse de Deezer doit se voir.
        await WaitForAsync(() => ClaimedCountAsync().GetAwaiter().GetResult() == 0);
        var line = Assert.Single((await MineAsync(alice)).Playlists);

        Assert.Equal((20, false), (line.AnnouncedTracks, line.Gone));
        Assert.Empty(_deezer.Forgotten);
        Assert.Empty(_deezer.Refreshed);
    }

    [Fact]
    public async Task UneVerificationEnFile_NEstPasMiseUneSecondeFois()
    {
        var alice = await TesterWithOldPlaylistAsync();

        var first = await MineAsync(alice);
        var second = await MineAsync(alice);

        Assert.Equal((1, 0), (first.Refreshing, second.Refreshing));
    }

    [Fact]
    public async Task UneOuverture_NeMetEnFileQueRefreshOnOpenMax_LesPlusAnciennesDAbord()
    {
        var alice = await NewTesterAsync("Alice");
        for (var i = 1; i <= 3; i++)
        {
            _deezer.Reading = ScriptedPlaylistSource.Found($"Playlist {i}", 20, playlistId: 1000 + i);
            await CreateAsync(alice, $"https://www.deezer.com/fr/playlist/{1000 + i}");
            _game.Time.Advance(TimeSpan.FromMinutes(1));
        }

        _game.Time.Advance(TimeSpan.FromMinutes(6));
        var mine = await MineAsync(alice);
        await WaitForAsync(() => _deezer.Checked.Count == 2);

        // Réglage à 2 : la plus ancienne (1001) puis 1002 ; la 1003 attendra la prochaine ouverture.
        Assert.Equal(2, mine.Refreshing);
        Assert.Equal([1001L, 1002L], _deezer.Checked.OrderBy(id => id));
    }

    [Fact]
    public async Task UneSpotifyEstVerifiee_UneFaiteALaMainNeLEstJamais_ElleNAQueSonPool()
    {
        var alice = await NewTesterAsync("Alice");
        _deezer.Reading = ScriptedPlaylistSource.FoundFromSpotify("Ma verte", 20, 25);
        await CreateAsync(alice, "https://open.spotify.com/playlist/37i9dQZF1DX8a1tdzq5tbM");
        await alice.Client.PostAsJsonAsync("/api/playlists/custom", new CreateHandMadePlaylist("Ma soirée rock", [1, 2, 3, 4, 5, 6]), Ct);
        _game.Time.Advance(TimeSpan.FromMinutes(20));

        var mine = await MineAsync(alice);

        // Seule la Spotify est mise en file (par son origine) ; la playlist faite à la main n'a pas de source à vérifier, seulement les extraits de son pool.
        Assert.Equal(1, mine.Refreshing);
        await WaitForAsync(() => _deezer.CheckedOrigins.Count == 1);
        Assert.Equal(["https://open.spotify.com/playlist/37i9dQZF1DX8a1tdzq5tbM"], _deezer.CheckedOrigins);
        Assert.Equal(6, mine.Playlists.Single(p => p.Kind == "hand").AnnouncedTracks);
    }

    [Fact]
    public async Task TirerDeNouveau_NAttendJamaisDeezer_TireDansLeCache_EtMetLaVerificationEnFileQuandElleEstPerimee()
    {
        var alice = await NewTesterAsync("Alice");
        _deezer.Reading = ScriptedPlaylistSource.Found("Soirée 90s", 20);
        _deezer.Check = new PlaylistCheck.Found(20);
        var first = await CreateAsync(alice);

        // Vue à l'instant : le tirage lit le cache, rien n'est mis en file.
        var quick = await alice.Client.PostAsync($"/api/playlists/{first.Code}/redraw", null, Ct);
        Assert.True(quick.IsSuccessStatusCode);
        Assert.Empty(_deezer.Checked);

        // Plus de 45 secondes : le tirage sert toujours le cache tout de suite, et la vérification part à côté (réchauffée, non forcée : rien n'a changé).
        _game.Time.Advance(TimeSpan.FromMinutes(6));
        var late = await alice.Client.PostAsync($"/api/playlists/{first.Code}/redraw", null, Ct);
        Assert.True(late.IsSuccessStatusCode);
        await WaitForAsync(() => _deezer.Checked.Count == 1);
        await WaitForAsync(() => _deezer.Refreshed.Count == 1);
        // La lecture du cache qui compte jouables et muets suit la relecture : on attend la fin de la vérification.
        await WaitForAsync(() => ClaimedCountAsync().GetAwaiter().GetResult() == 0);

        // Aucune relecture complète au clic : un seul ReadAsync (la création), les tirages passent par la lecture « sans attendre Deezer » (deux tirages, plus la lecture du cache
        // qui note combien de jouables et de muets la liste relue rend : aucun appel à Deezer).
        Assert.Equal((1, 3), (_deezer.Reads, _deezer.CachedReads));
        Assert.Equal([(PlaylistId, false)], _deezer.Refreshed);
        Assert.Empty(_deezer.Forgotten);
    }

    [Fact]
    public async Task LaPurge_SupprimeLaTailleDUnePlaylistDontPlusAucunDefiNeSert_EtGardeLesAutres()
    {
        var alice = await NewTesterAsync("Alice");
        _deezer.Reading = ScriptedPlaylistSource.Found("Soirée 90s", 20);
        await CreateAsync(alice);
        await _game.Api.ExecuteAsync("INSERT INTO playlists.playlist_sources (playlist_id, announced_tracks) VALUES (555, 40)");

        await using (var scope = _game.Api.Services.CreateAsyncScope())
            await scope.ServiceProvider.GetRequiredService<PlaylistsPurgeJob>().RunAsync(Ct);

        var left = await _game.Api.ScalarAsync<string>("SELECT string_agg(playlist_id::text, ',') FROM playlists.playlist_sources");
        Assert.Equal(PlaylistId.ToString(), left);
    }
}
