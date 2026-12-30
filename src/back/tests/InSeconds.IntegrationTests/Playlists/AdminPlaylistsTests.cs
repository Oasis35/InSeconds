using System.Net;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.IntegrationTests.Daily;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace InSeconds.IntegrationTests.Playlists;

/// <summary>L'écran Playlists de l'admin : la liste et la fiche des playlists déposées par les joueurs, en lecture seule, avec les mêmes chiffres que « Tes playlists ».</summary>
public class AdminPlaylistsTests(PostgresFixture postgres) : IAsyncLifetime
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private readonly ScriptedPlaylistSource _source = new();
    private GameApi _game = null!;

    public async ValueTask InitializeAsync()
    {
        _game = await GameApi.CreateAsync(
            await postgres.CreateDatabaseAsync(), tracks: 0, settings: null,
            services =>
            {
                services.RemoveAll<IPlaylistSource>();
                services.AddSingleton<IPlaylistSource>(_source);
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

    private async Task<PlaylistChallengeResponse> CreateDeezerAsync(Gamer gamer, int count = 12)
    {
        _source.Reading = ScriptedPlaylistSource.Found("Road trip", count);
        return (await (await gamer.Client.PostAsJsonAsync("/api/playlists", new CreatePlaylistChallenge("123"), Ct)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;
    }

    private async Task<PlaylistChallengeResponse> CreateHandMadeAsync(Gamer gamer, int count) =>
        (await (await gamer.Client.PostAsJsonAsync("/api/playlists/custom", new CreateHandMadePlaylist("Mes tubes", [.. Enumerable.Range(1, count).Select(i => (long)i)]), Ct))
            .Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;

    private async Task<IReadOnlyList<AdminPlaylistResponse>> ListAsync() =>
        (await _game.App.Admin().GetFromJsonAsync<AdminPlaylistsResponse>("/api/admin/playlists", Ct))!.Playlists;

    private async Task PurgeAsync()
    {
        await using var scope = _game.Api.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<PlaylistsPurgeJob>().RunAsync(Ct);
    }

    private Task AddSubstitutionAsync(long original, long replacement) =>
        _game.Api.ExecuteAsync($"""
            INSERT INTO catalogue.deezer_substitutions (original_deezer_track_id, original_artist, original_title, replacement_deezer_track_id, replacement_artist, replacement_title, kind, origin, status, created_at, last_read_at)
            VALUES ({original}, 'Trouvé {original}', 'Titre', {replacement}, 'Trouvé {original}', 'Version {replacement}', 2, 3, 0, now(), now())
            """);

    [Fact]
    public async Task Liste_MontreLePseudoDuDeposantEtLesCompteursDeLaPlaylist()
    {
        var alice = await NewTesterAsync("Alice");
        await CreateDeezerAsync(alice, 12);

        var row = Assert.Single(await ListAsync());

        Assert.Equal("Alice", row.CreatorPseudo);
        Assert.Equal("Road trip", row.Title);
        Assert.Equal("deezer", row.Kind);
        Assert.Equal(12, row.Announced);
        Assert.Equal(1, row.Challenges);
        Assert.Equal(0, row.Sessions);
        Assert.False(row.Problem);
        Assert.NotNull(row.CheckedAt);
        Assert.NotNull(row.NextCheckAt);
    }

    [Fact]
    public async Task Liste_ReserveeALAdmin_UnJoueurOrdinaireAuraitUn403()
    {
        var alice = await NewTesterAsync("Alice");

        Assert.Equal(HttpStatusCode.Forbidden, (await alice.Client.GetAsync("/api/admin/playlists", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await alice.Client.GetAsync("/api/admin/playlists/1", Ct)).StatusCode);
    }

    [Fact]
    public async Task Liste_UneLigneParCreateurEtPlaylist_LaPlusRecenteDAbord()
    {
        var alice = await NewTesterAsync("Alice");
        var bob = await NewTesterAsync("Bob");
        await CreateDeezerAsync(alice);
        _game.Time.Advance(TimeSpan.FromMinutes(5));
        await CreateDeezerAsync(bob);
        _game.Time.Advance(TimeSpan.FromMinutes(5));
        // Un second tirage d'Alice sur la même playlist n'ajoute pas de ligne : il compte dans les défis.
        var created = await CreateDeezerAsync(alice);
        Assert.NotNull(created.Code);

        var rows = await ListAsync();

        Assert.Equal(2, rows.Count);
        Assert.Equal(["Alice", "Bob"], rows.Select(r => r.CreatorPseudo));
        Assert.Equal(2, rows[0].Challenges);
    }

    [Fact]
    public async Task Titre_Masque_SeCacheAuxJoueurs_ResteDansLAdmin_EtSeRetablit()
    {
        var alice = await NewTesterAsync("Alice");
        var created = await CreateDeezerAsync(alice);
        await _game.Api.ExecuteAsync("UPDATE playlists.playlist_challenges SET playlist_cover_url = 'https://e-cdns-images.dzcdn.net/a.jpg'");
        var id = Assert.Single(await ListAsync()).Id;

        Assert.Equal(HttpStatusCode.NoContent, (await _game.App.Admin().PutAsync($"/api/admin/playlists/{id}/title-mask", null, Ct)).StatusCode);
        // Deux fois de suite : le même résultat.
        Assert.Equal(HttpStatusCode.NoContent, (await _game.App.Admin().PutAsync($"/api/admin/playlists/{id}/title-mask", null, Ct)).StatusCode);

        var link = (await alice.Client.GetFromJsonAsync<PlaylistChallengeView>($"/api/playlists/{created.Code}", Ct))!;
        Assert.Equal(Challenge.GenericTitle, link.PlaylistTitle);
        Assert.Null(link.PlaylistCoverUrl);
        var mine = Assert.Single((await alice.Client.GetFromJsonAsync<MyPlaylistsResponse>("/api/playlists/mine", Ct))!.Playlists);
        Assert.Equal(Challenge.GenericTitle, mine.Title);
        Assert.Null(mine.CoverUrl);
        var row = Assert.Single(await ListAsync());
        Assert.Equal("Road trip", row.Title);
        Assert.True(row.TitleMasked);

        Assert.Equal(HttpStatusCode.NoContent, (await _game.App.Admin().DeleteAsync($"/api/admin/playlists/{id}/title-mask", Ct)).StatusCode);

        link = (await alice.Client.GetFromJsonAsync<PlaylistChallengeView>($"/api/playlists/{created.Code}", Ct))!;
        Assert.Equal("Road trip", link.PlaylistTitle);
        Assert.NotNull(link.PlaylistCoverUrl);
        Assert.False(Assert.Single(await ListAsync()).TitleMasked);
    }

    [Fact]
    public async Task Titre_Masque_LeResteApresUnNouveauLien_EtUneSuppressionSuivieDUnNouveauDepot()
    {
        var alice = await NewTesterAsync("Alice");
        await CreateDeezerAsync(alice);
        await _game.App.Admin().PutAsync($"/api/admin/playlists/{Assert.Single(await ListAsync()).Id}/title-mask", null, Ct);

        var second = await CreateDeezerAsync(alice);
        Assert.Equal(Challenge.GenericTitle, second.PlaylistTitle);

        Assert.Equal(HttpStatusCode.NoContent, (await alice.Client.DeleteAsync($"/api/playlists/{second.Code}", Ct)).StatusCode);
        await PurgeAsync();
        Assert.Equal(Challenge.GenericTitle, (await CreateDeezerAsync(alice)).PlaylistTitle);
    }

    [Fact]
    public async Task Titre_Masque_LeResteMemeQuandIlNeResteRienDeLaPlaylist()
    {
        var alice = await NewTesterAsync("Alice");
        await CreateDeezerAsync(alice);
        await _game.App.Admin().PutAsync($"/api/admin/playlists/{Assert.Single(await ListAsync()).Id}/title-mask", null, Ct);
        await _game.Api.ExecuteAsync("DELETE FROM playlists.playlist_challenges; DELETE FROM playlists.playlist_sources");
        await PurgeAsync();

        Assert.Equal(Challenge.GenericTitle, (await CreateDeezerAsync(alice)).PlaylistTitle);
    }

    [Fact]
    public async Task Titre_Masque_VautPourTousSesDeposants_EtUnNouveauTirage()
    {
        var alice = await NewTesterAsync("Alice");
        var bob = await NewTesterAsync("Bob");
        var hers = await CreateDeezerAsync(alice);
        var his = await CreateDeezerAsync(bob);
        await _game.Api.ExecuteAsync("UPDATE playlists.playlist_challenges SET playlist_cover_url = 'https://e-cdns-images.dzcdn.net/a.jpg'");
        var id = (await ListAsync()).Single(p => p.CreatorPseudo == "Alice").Id;

        await _game.App.Admin().PutAsync($"/api/admin/playlists/{id}/title-mask", null, Ct);

        var link = (await alice.Client.GetFromJsonAsync<PlaylistChallengeView>($"/api/playlists/{his.Code}", Ct))!;
        Assert.Equal((Challenge.GenericTitle, null), (link.PlaylistTitle, link.PlaylistCoverUrl));
        Assert.Equal(Challenge.GenericTitle, Assert.Single((await bob.Client.GetFromJsonAsync<MyPlaylistsResponse>("/api/playlists/mine", Ct))!.Playlists).Title);
        Assert.All(await ListAsync(), p => Assert.Equal((true, Challenge.GenericTitle), (p.TitleMasked, p.ShownTitle)));
        var redrawn = (await (await alice.Client.PostAsync($"/api/playlists/{hers.Code}/redraw", null, Ct)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;
        Assert.Equal((Challenge.GenericTitle, null), (redrawn.PlaylistTitle, redrawn.PlaylistCoverUrl));
    }

    [Fact]
    public async Task Titre_Masque_UnRenommageDeLaPlaylistALaMain_NeLeLevePas()
    {
        var alice = await NewTesterAsync("Alice");
        var created = await CreateHandMadeAsync(alice, 6);
        await _game.App.Admin().PutAsync($"/api/admin/playlists/{Assert.Single(await ListAsync()).Id}/title-mask", null, Ct);

        (await alice.Client.PutAsJsonAsync($"/api/playlists/{created.Code}/pool", new EditHandMadePool("Autre titre gênant", [1, 2, 3, 4, 5, 6]), Ct)).EnsureSuccessStatusCode();

        Assert.Equal(Challenge.GenericTitle, (await alice.Client.GetFromJsonAsync<PlaylistChallengeView>($"/api/playlists/{created.Code}", Ct))!.PlaylistTitle);
        Assert.Equal("Autre titre gênant", Assert.Single(await ListAsync()).Title);
    }

    [Fact]
    public async Task Titre_Masquer_PlaylistInconnue404_JoueurOrdinaire403()
    {
        var alice = await NewTesterAsync("Alice");

        Assert.Equal(HttpStatusCode.NotFound, (await _game.App.Admin().PutAsync("/api/admin/playlists/999/title-mask", null, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _game.App.Admin().DeleteAsync("/api/admin/playlists/999/title-mask", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await alice.Client.PutAsync("/api/admin/playlists/1/title-mask", null, Ct)).StatusCode);
    }

    [Fact]
    public async Task UnMuetSansSolution_FaitDeLaPlaylistUnProbleme_UnMuetRemplace_Non()
    {
        var alice = await NewTesterAsync("Alice");
        await CreateHandMadeAsync(alice, 7);
        await _game.Api.ExecuteAsync("UPDATE playlists.playlist_pool_additions SET preview_state = 2 WHERE deezer_track_id IN (1, 2)");

        var before = Assert.Single(await ListAsync());
        Assert.Equal(2, before.Silent);
        Assert.True(before.Problem);

        await AddSubstitutionAsync(1, 101);
        await AddSubstitutionAsync(2, 102);

        var after = Assert.Single(await ListAsync());
        Assert.Equal(0, after.Silent);
        Assert.Equal(7, after.Playable);
        Assert.False(after.Problem);
    }

    [Fact]
    public async Task LesChiffres_SontCeuxDeTesPlaylists()
    {
        var alice = await NewTesterAsync("Alice");
        await CreateHandMadeAsync(alice, 8);
        await _game.Api.ExecuteAsync("UPDATE playlists.playlist_pool_additions SET preview_state = 2 WHERE deezer_track_id = 3");
        await AddSubstitutionAsync(3, 103);

        var mine = Assert.Single((await (await alice.Client.GetAsync("/api/playlists/mine", Ct)).Content.ReadFromJsonAsync<MyPlaylistsResponse>(Ct))!.Playlists);
        var admin = Assert.Single(await ListAsync());

        Assert.Equal(mine.AnnouncedTracks, admin.Announced);
        Assert.Equal(mine.CurrentPlayableTracks, admin.Playable);
        Assert.Equal(mine.SilentTracks, admin.Silent);
    }

    [Fact]
    public async Task UneSourceNonVerifieeDepuisPlusDe24h_EstSignaleeCommeAncienne_MaisPasCommeUnProbleme_UneDisparue_SiPiege16()
    {
        var alice = await NewTesterAsync("Alice");
        var bob = await NewTesterAsync("Bob");
        await CreateDeezerAsync(alice);
        _source.Reading = ScriptedPlaylistSource.Found("Autre", 6, playlistId: 555);
        await bob.Client.PostAsJsonAsync("/api/playlists", new CreatePlaylistChallenge("555"), Ct);
        await _game.Api.ExecuteAsync("UPDATE playlists.playlist_sources SET checked_at = now() - interval '2 days' WHERE playlist_id = 9876543210");
        await _game.Api.ExecuteAsync("UPDATE playlists.playlist_sources SET gone = true WHERE playlist_id = 555");

        var rows = await ListAsync();

        // Personne ne revérifie une playlist hors des visites de son créateur : une date ancienne n'est pas une panne.
        var stale = rows.Single(r => r.CreatorPseudo == "Alice");
        Assert.True(stale.Stale);
        Assert.False(stale.Problem);
        Assert.False(stale.Gone);
        var gone = rows.Single(r => r.CreatorPseudo == "Bob");
        Assert.True(gone.Gone);
        Assert.True(gone.Problem);
        Assert.False(gone.Stale);
    }

    [Fact]
    public async Task UnePlaylistSpotifyConvertie_AvecSesMuetsPerdus_AMemesChiffresQueTesPlaylists()
    {
        var alice = await NewTesterAsync("Alice");
        _source.Reading = ScriptedPlaylistSource.FoundFromSpotify("Soirée", found: 8, read: 10);
        await alice.Client.PostAsJsonAsync("/api/playlists", new CreatePlaylistChallenge("https://open.spotify.com/playlist/37i9dQZF1DX8a1tdzq5tbM"), Ct);

        var mine = Assert.Single((await (await alice.Client.GetAsync("/api/playlists/mine", Ct)).Content.ReadFromJsonAsync<MyPlaylistsResponse>(Ct))!.Playlists);
        var admin = Assert.Single(await ListAsync());

        Assert.Equal("spotify", admin.Kind);
        Assert.Equal(mine.AnnouncedTracks, admin.Announced);
        Assert.Equal(mine.CurrentPlayableTracks, admin.Playable);
        Assert.Equal(mine.SilentTracks, admin.Silent);
    }

    [Fact]
    public async Task UnePlaylistSansSourceLue_NAPasDeDateDeVerification_NiDeProbleme()
    {
        var alice = await NewTesterAsync("Alice");
        await CreateDeezerAsync(alice);
        await _game.Api.ExecuteAsync("DELETE FROM playlists.playlist_sources");

        var row = Assert.Single(await ListAsync());

        Assert.Null(row.CheckedAt);
        Assert.Null(row.NextCheckAt);
        Assert.False(row.Stale);
        Assert.False(row.Problem);
    }

    [Fact]
    public async Task LaLecture_NeToucheJamaisLaDateDeLectureDesRemplacements()
    {
        var alice = await NewTesterAsync("Alice");
        await CreateHandMadeAsync(alice, 7);
        await _game.Api.ExecuteAsync("UPDATE playlists.playlist_pool_additions SET preview_state = 2 WHERE deezer_track_id = 1");
        await AddSubstitutionAsync(1, 101);
        await _game.Api.ExecuteAsync("UPDATE catalogue.deezer_substitutions SET last_read_at = now() - interval '10 days'");
        var before = await _game.Api.ScalarAsync<DateTime>("SELECT last_read_at FROM catalogue.deezer_substitutions");
        var id = (await ListAsync()).Single().Id;

        await _game.App.Admin().GetAsync($"/api/admin/playlists/{id}", Ct);
        await ListAsync();

        Assert.Equal(before, await _game.Api.ScalarAsync<DateTime>("SELECT last_read_at FROM catalogue.deezer_substitutions"));
    }

    [Fact]
    public async Task Fiche_MontreLesMorceauxDuDernierDefiEtLePoolAvecLesRemplacements()
    {
        var alice = await NewTesterAsync("Alice");
        await CreateHandMadeAsync(alice, 7);
        await _game.Api.ExecuteAsync("UPDATE playlists.playlist_pool_additions SET preview_state = 2 WHERE deezer_track_id IN (1, 2)");
        await AddSubstitutionAsync(1, 101);
        var id = (await ListAsync()).Single().Id;

        var detail = (await _game.App.Admin().GetFromJsonAsync<AdminPlaylistDetailResponse>($"/api/admin/playlists/{id}", Ct))!;

        Assert.Equal("Mes tubes", detail.Playlist.Title);
        Assert.Equal("Alice", detail.Playlist.CreatorPseudo);
        Assert.Equal(5, detail.Tracks.Count);
        Assert.Equal(7, detail.Pool.Count);
        var replaced = Assert.Single(detail.Pool, p => p.State == "replaced");
        Assert.Equal("Version 101", replaced.ReplacementTitle);
        Assert.Equal("close_version", replaced.ReplacementKind);
        Assert.Single(detail.Pool, p => p.State == "silent");
        Assert.Equal(5, detail.Pool.Count(p => p.State == "playable"));
    }

    [Fact]
    public async Task Fiche_UnePlaylistDeezer_ListeTousSesMuetsSansSolution_Pas_Seulement_CeuxDuTirage()
    {
        var alice = await NewTesterAsync("Alice");
        await CreateDeezerAsync(alice);
        _source.Reading = new PlaylistReading.Found(new PlaylistContent(
            9876543210, "Road trip", 14, [.. Enumerable.Range(1, 12).Select(i => new PlaylistTrack(i, $"Artiste {i}", $"Titre {i}", $"Titre {i}", null))],
            Silent: [new PlaylistTrack(901, "Muet A", "Titre A", "Titre A", null), new PlaylistTrack(902, "Muet B", "Titre B", "Titre B", null)]));
        var id = (await ListAsync()).Single().Id;

        var detail = (await _game.App.Admin().GetFromJsonAsync<AdminPlaylistDetailResponse>($"/api/admin/playlists/{id}", Ct))!;

        Assert.NotNull(detail.Silent);
        Assert.Equal(["Muet A", "Muet B"], detail.Silent.Select(t => t.Artist));
    }

    [Fact]
    public async Task Fiche_LeCompteTombeJuste_RemplacesDeToutePlaylist_Doublons_EtTitresQueDeezerNeDonnePas()
    {
        var alice = await NewTesterAsync("Alice");
        await CreateDeezerAsync(alice, 12);
        // 20 annoncés : 12 jouables tels quels, 4 sans extrait remplacés (dont 2 par une version déjà comptée), 1 muet, 3 que Deezer ne donne pas.
        var tracks = Enumerable.Range(1, 12).Select(i => new PlaylistTrack(i, $"Artiste {i}", $"Titre {i}", $"Titre {i}", null))
            .Concat([new PlaylistTrack(801, "R", "A", "A", null, new TrackSubstitution(901, SubstitutionKind.SameIsrc)), new PlaylistTrack(802, "R", "B", "B", null, new TrackSubstitution(902, SubstitutionKind.SameIsrc))]);
        _source.Reading = new PlaylistReading.Found(new PlaylistContent(
            9876543210, "Road trip", 20, [.. tracks], Silent: [new PlaylistTrack(905, "Muet", "Titre", "Titre", null)], SilentOriginals: [901, 902, 903, 904, 905]));
        var id = (await ListAsync()).Single().Id;

        var detail = (await _game.App.Admin().GetFromJsonAsync<AdminPlaylistDetailResponse>($"/api/admin/playlists/{id}", Ct))!;

        Assert.Equal((20, 14, 1), (detail.Playlist.Announced, detail.Playlist.Playable, detail.Playlist.Silent));
        Assert.Equal(new PlaylistComposition(Replaced: 2, Duplicates: 2, Missing: 3, OverLimit: 0), detail.Composition);
    }

    [Fact]
    public async Task Fiche_PlaylistFaiteALaMain_DeuxMuetsRemplacesParLaMemeVersion_LeCompteTombeJuste()
    {
        var alice = await NewTesterAsync("Alice");
        await CreateHandMadeAsync(alice, 7);
        await _game.Api.ExecuteAsync("UPDATE playlists.playlist_pool_additions SET preview_state = 2 WHERE deezer_track_id IN (1, 2)");
        await AddSubstitutionAsync(1, 101);
        await AddSubstitutionAsync(2, 101);
        var id = (await ListAsync()).Single().Id;

        var detail = (await _game.App.Admin().GetFromJsonAsync<AdminPlaylistDetailResponse>($"/api/admin/playlists/{id}", Ct))!;

        Assert.Equal((7, 6, 0), (detail.Playlist.Announced, detail.Playlist.Playable, detail.Playlist.Silent));
        Assert.Equal(new PlaylistComposition(Replaced: 1, Duplicates: 1, Missing: 0, OverLimit: 0), detail.Composition);
    }

    private const string SpotifyLink = "https://open.spotify.com/playlist/37i9dQZF1DX8a1tdzq5tbM";

    private async Task CreateFromAsync(Gamer gamer, string kind)
    {
        if (kind == "deezer")
        {
            await CreateDeezerAsync(gamer);
            return;
        }

        _source.Reading = ScriptedPlaylistSource.FoundFromSpotify("Soirée", found: 8, read: 10);
        (await gamer.Client.PostAsJsonAsync("/api/playlists", new CreatePlaylistChallenge(SpotifyLink), Ct)).EnsureSuccessStatusCode();
    }

    [Theory]
    [InlineData("deezer")]
    [InlineData("spotify")]
    public async Task Fiche_ListePasEnCache_NAppelleNiDeezerNiSpotify_EtNAPasDeListeDeMuets_SiPiege16(string kind)
    {
        var alice = await NewTesterAsync("Alice");
        await CreateFromAsync(alice, kind);
        _source.CacheEmpty = true;
        var row = (await ListAsync()).Single();
        var calls = (_source.Reads, _source.CachedReads, _source.Checked.Count, _source.Refreshed.Count);

        var detail = (await _game.App.Admin().GetFromJsonAsync<AdminPlaylistDetailResponse>($"/api/admin/playlists/{row.Id}", Ct))!;

        Assert.Null(detail.Silent);
        Assert.Null(detail.Composition);
        // Les compteurs restent ceux de la dernière vérification.
        Assert.Equal(row, detail.Playlist);
        Assert.Equal(calls, (_source.Reads, _source.CachedReads, _source.Checked.Count, _source.Refreshed.Count));
    }

    [Fact]
    public async Task Fiche_LesCompteursEtLEtatEnProbleme_SuiventLaListeMontree()
    {
        var alice = await NewTesterAsync("Alice");
        await CreateDeezerAsync(alice, 12);
        // La liste en cache a changé depuis le dernier comptage : deux titres sont devenus muets.
        _source.Reading = new PlaylistReading.Found(new PlaylistContent(
            9876543210, "Road trip", 12, [.. Enumerable.Range(1, 10).Select(i => new PlaylistTrack(i, $"Artiste {i}", $"Titre {i}", $"Titre {i}", null))],
            Silent: [new PlaylistTrack(11, "Muet A", "Titre A", "Titre A", null), new PlaylistTrack(12, "Muet B", "Titre B", "Titre B", null)]));
        var row = (await ListAsync()).Single();
        Assert.False(row.Problem);

        var detail = (await _game.App.Admin().GetFromJsonAsync<AdminPlaylistDetailResponse>($"/api/admin/playlists/{row.Id}", Ct))!;

        Assert.Equal((12, 10, 2, true), (detail.Playlist.Announced, detail.Playlist.Playable, detail.Playlist.Silent, detail.Playlist.Problem));
        Assert.Equal(detail.Playlist.Silent, detail.Silent!.Count);
    }

    [Fact]
    public async Task Fiche_PlaylistFaiteALaMain_ListeLesMuetsDeSonPool_SansLesRemplacables()
    {
        var alice = await NewTesterAsync("Alice");
        await CreateHandMadeAsync(alice, 7);
        await _game.Api.ExecuteAsync("UPDATE playlists.playlist_pool_additions SET preview_state = 2 WHERE deezer_track_id IN (1, 2)");
        await AddSubstitutionAsync(1, 101);
        var id = (await ListAsync()).Single().Id;

        var detail = (await _game.App.Admin().GetFromJsonAsync<AdminPlaylistDetailResponse>($"/api/admin/playlists/{id}", Ct))!;

        Assert.Equal("Morceau 2", Assert.Single(detail.Silent!).Title);
        Assert.Null(detail.OriginUrl);
        // Deux muets : l'un remplacé, l'autre jamais cherché (aucune recherche en cours).
        Assert.Equal(new AdminSilentSearchResponse(1, 0, 1, "idle", null), detail.Search);
        Assert.Equal(new PlaylistComposition(1, 0, 0, 0), detail.Composition);
    }

    [Fact]
    public async Task Fiche_PlaylistSpotify_ListeLesPerdusNonRetrouvesEtLesMuetsDuPool_CommeLeCompteur()
    {
        var alice = await NewTesterAsync("Alice");
        _source.Reading = ScriptedPlaylistSource.FoundFromSpotify("Soirée", found: 8, read: 11);
        var created = (await (await alice.Client.PostAsJsonAsync("/api/playlists", new CreatePlaylistChallenge("https://open.spotify.com/playlist/37i9dQZF1DX8a1tdzq5tbM"), Ct))
            .Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;
        // Deux perdus retrouvés à la main ; l'un des deux morceaux ajoutés perd ensuite son extrait.
        foreach (var (track, lost) in new[] { (501L, 9), (502L, 10) })
            (await alice.Client.PostAsJsonAsync($"/api/playlists/{created.Code}/additions", new AddPoolTrack(track, $"Perdu {lost}", $"Chanson {lost}"), Ct)).EnsureSuccessStatusCode();
        await _game.Api.ExecuteAsync("UPDATE playlists.playlist_pool_additions SET preview_state = 2 WHERE deezer_track_id = 502");
        var row = Assert.Single(await ListAsync());

        var detail = (await _game.App.Admin().GetFromJsonAsync<AdminPlaylistDetailResponse>($"/api/admin/playlists/{row.Id}", Ct))!;

        Assert.Equal(["Chanson 11", "Morceau 502"], detail.Silent!.Select(t => t.Title));
        // Les morceaux jamais retrouvés n'ont pas d'identifiant Deezer : pas de suivi de recherche pour une playlist Spotify.
        Assert.Null(detail.Search);
        Assert.Equal(row.Silent, detail.Silent!.Count);
    }

    [Fact]
    public async Task Fiche_UnePlaylistDeezer_RendLeLienDeSaPlaylistChezDeezer()
    {
        var alice = await NewTesterAsync("Alice");
        await CreateDeezerAsync(alice);
        var id = (await ListAsync()).Single().Id;

        var detail = (await _game.App.Admin().GetFromJsonAsync<AdminPlaylistDetailResponse>($"/api/admin/playlists/{id}", Ct))!;

        Assert.Equal("https://www.deezer.com/playlist/9876543210", detail.OriginUrl);
    }

    [Theory]
    [InlineData("https://open.spotify.com/playlist/abc?si=zz", "https://open.spotify.com/playlist/abc")]
    [InlineData("http://open.spotify.com/playlist/abc", null)]
    [InlineData("https://evil.example/playlist/abc", null)]
    [InlineData(null, null)]
    public void LienSpotify_N_EstRendu_QueSiIlMeneAOpenSpotify(string? reference, string? expected)
    {
        var row = new AdminPlaylistRow(1, Guid.NewGuid(), -5, "t", "spotify", DateTimeOffset.UnixEpoch, null, DateTimeOffset.UnixEpoch, 1, 0, 0, 0, null, null, 0, 0);

        Assert.Equal(expected, GetAdminPlaylistEndpoint.OriginUrl(row, reference));
    }

    [Fact]
    public async Task Fiche_UnDefiInconnu_Repond404()
    {
        var response = await _game.App.Admin().GetAsync("/api/admin/playlists/999", Ct);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task Fiche_NeRendJamaisLeCodeDuLien()
    {
        var alice = await NewTesterAsync("Alice");
        var created = await CreateDeezerAsync(alice);
        var id = (await ListAsync()).Single().Id;

        var body = await _game.App.Admin().GetStringAsync($"/api/admin/playlists/{id}", Ct);
        var list = await _game.App.Admin().GetStringAsync("/api/admin/playlists", Ct);

        Assert.DoesNotContain(created.Code, body, StringComparison.Ordinal);
        Assert.DoesNotContain(created.Code, list, StringComparison.Ordinal);
    }

    private async Task WaitForAsync(Func<Task<bool>> condition)
    {
        for (var i = 0; i < 200 && !await condition(); i++)
        {
            _game.Time.Advance(TimeSpan.FromMilliseconds(300));
            await Task.Delay(25, Ct);
        }

        Assert.True(await condition(), "La vérification n'a pas eu lieu à temps.");
    }

    [Fact]
    public async Task Actualiser_RelanceLaVerificationDeCetteSeulePlaylist_SansAttendreSonEcheance()
    {
        var alice = await NewTesterAsync("Alice");
        await CreateDeezerAsync(alice, 12);
        var id = (await ListAsync()).Single().Id;
        _game.Time.Advance(TimeSpan.FromMinutes(6));
        var before = await _game.Api.ScalarAsync<long>("SELECT (extract(epoch from checked_at) * 1000)::bigint FROM playlists.playlist_sources");
        _source.Check = new PlaylistCheck.Found(14);
        var checksBefore = _source.Checked.Count;

        var response = await _game.App.Admin().PostAsync($"/api/admin/playlists/{id}/refresh", null, Ct);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        await WaitForAsync(async () => await _game.Api.ScalarAsync<long>("SELECT (extract(epoch from checked_at) * 1000)::bigint FROM playlists.playlist_sources") > before);
        Assert.Equal(checksBefore + 1, _source.Checked.Count);
        Assert.Equal(14, (await ListAsync()).Single().Announced);
    }

    [Theory]
    [InlineData("deezer")]
    [InlineData("spotify")]
    public async Task Actualiser_UnePlaylistInchangeeDontLeCacheEstVide_LeRemplit_EtLaFicheRetrouveSaListe(string kind)
    {
        var alice = await NewTesterAsync("Alice");
        await CreateFromAsync(alice, kind);
        var row = (await ListAsync()).Single();
        _source.Check = new PlaylistCheck.Found(row.Announced!.Value);
        _source.CacheEmpty = true;
        _game.Time.Advance(TimeSpan.FromMinutes(6));

        (await _game.App.Admin().PostAsync($"/api/admin/playlists/{row.Id}/refresh", null, Ct)).EnsureSuccessStatusCode();
        await WaitForAsync(() => Task.FromResult(!_source.CacheEmpty));

        if (kind == "spotify")
            Assert.Equal(2, (await _game.App.Admin().GetFromJsonAsync<AdminPlaylistDetailResponse>($"/api/admin/playlists/{row.Id}", Ct))!.Silent!.Count);
        else
            Assert.Contains((9876543210L, false), _source.Refreshed);
    }

    [Fact]
    public async Task Actualiser_CacheVideEtSpotifyMuet_NEstPasUneVerificationAboutie_SiPiege16()
    {
        var alice = await NewTesterAsync("Alice");
        await CreateFromAsync(alice, "spotify");
        var row = (await ListAsync()).Single();
        _source.Check = new PlaylistCheck.Found(row.Announced!.Value);
        _source.CacheEmpty = true;
        _source.Reading = new PlaylistReading.SourceUnavailable(PlaylistService.Spotify);
        _game.Time.Advance(TimeSpan.FromMinutes(6));

        (await _game.App.Admin().PostAsync($"/api/admin/playlists/{row.Id}/refresh", null, Ct)).EnsureSuccessStatusCode();
        await WaitForAsync(async () => await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_sources WHERE refresh_claimed_at IS NULL") == 1);

        var after = (await ListAsync()).Single();
        Assert.Equal(2, _source.Reads);
        Assert.Equal((row.CheckedAt, row.Playable, row.Silent), (after.CheckedAt, after.Playable, after.Silent));
    }

    [Fact]
    public async Task Actualiser_UneSecondeFoisTropVite_EstRefusee()
    {
        var alice = await NewTesterAsync("Alice");
        await CreateDeezerAsync(alice, 12);
        var id = (await ListAsync()).Single().Id;

        // La playlist vient d'être vérifiée (à la création) : 429 tant que la pause de 5 minutes n'est pas passée.
        var response = await _game.App.Admin().PostAsync($"/api/admin/playlists/{id}/refresh", null, Ct);

        Assert.Equal(HttpStatusCode.TooManyRequests, response.StatusCode);
        Assert.Contains("playlists.refresh_too_soon", await response.Content.ReadAsStringAsync(Ct));
    }

    [Fact]
    public async Task Actualiser_PlaylistInconnue_404_EtJoueurOrdinaire_403()
    {
        var alice = await NewTesterAsync("Alice");

        Assert.Equal(HttpStatusCode.NotFound, (await _game.App.Admin().PostAsync("/api/admin/playlists/999/refresh", null, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await alice.Client.PostAsync("/api/admin/playlists/1/refresh", null, Ct)).StatusCode);
    }

    [Fact]
    public async Task Actualiser_PlaylistFaiteALaMain_RelitLesExtraitsDeSonPool()
    {
        var alice = await NewTesterAsync("Alice");
        await CreateHandMadeAsync(alice, 6);
        var id = (await ListAsync()).Single().Id;
        await _game.Api.ExecuteAsync("UPDATE playlists.playlist_pool_additions SET preview_checked_at = now() - interval '10 minutes'");
        var before = await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_pool_additions WHERE preview_checked_at < now() - interval '5 minutes'");

        var response = await _game.App.Admin().PostAsync($"/api/admin/playlists/{id}/refresh", null, Ct);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.True(before > 0);
        await WaitForAsync(async () => await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_pool_additions WHERE preview_checked_at < now() - interval '5 minutes'") == 0);
    }
}
