using InSeconds.Api.Modules.Catalogue.Application;
using System.Net;
using System.Net.Http.Json;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.IntegrationTests.Daily;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace InSeconds.IntegrationTests.Playlists;

/// <summary>
/// Le journal des vérifications d'une playlist : seulement ce qui change (taille, jouables et muets, morceaux du pool devenus muets ou redevenus jouables, ajouts et retraits),
/// jamais une vérification qui ne change rien ; rattaché à la playlist, jamais à un joueur ; purgé avec la playlist et au bout de 180 jours.
/// </summary>
public class RefreshJournalTests(PostgresFixture postgres) : IAsyncLifetime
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

    private async Task<int> AdminIdAsync() => (await _game.App.Admin().GetFromJsonAsync<AdminPlaylistsResponse>("/api/admin/playlists", Ct))!.Playlists.Single().Id;

    private Task<long> RunsAsync(string where = "TRUE") => _game.Api.ScalarAsync<long>($"SELECT count(*) FROM playlists.refresh_runs WHERE {where}");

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
    public async Task UnePlaylistDeezer_QuiChange_EcritUneLigne_UneVerificationInchangeeNEnEcritAucune()
    {
        var alice = await NewTesterAsync("Alice");
        _source.Reading = ScriptedPlaylistSource.Found("Road trip", 12);
        _source.Check = new PlaylistCheck.Found(12);
        await alice.Client.PostAsJsonAsync("/api/playlists", new CreatePlaylistChallenge("123"), Ct);
        var id = await AdminIdAsync();
        var baseline = await RunsAsync();

        // Inchangée : rien n'est écrit.
        _game.Time.Advance(TimeSpan.FromMinutes(6));
        var checks = _source.Checked.Count;
        Assert.Equal(HttpStatusCode.NoContent, (await _game.App.Admin().PostAsync($"/api/admin/playlists/{id}/refresh", null, Ct)).StatusCode);
        await WaitForAsync(async () => _source.Checked.Count == checks + 1 && await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_sources WHERE refresh_claimed_at IS NOT NULL") == 0);
        Assert.Equal(baseline, await RunsAsync());

        // La taille change : une ligne, marquée « demandée par l'admin ».
        _source.Check = new PlaylistCheck.Found(15);
        _source.Reading = ScriptedPlaylistSource.Found("Road trip", 15);
        _game.Time.Advance(TimeSpan.FromMinutes(6));
        await _game.App.Admin().PostAsync($"/api/admin/playlists/{id}/refresh", null, Ct);
        await WaitForAsync(async () => await RunsAsync("forced AND announced_before = 12 AND announced_after = 15") == 1);
    }

    [Fact]
    public async Task LaRechercheDesMuetsFinie_JournaliseLesCompteursEtChaqueTitreCherche_UneSeuleFois()
    {
        var alice = await NewTesterAsync("Alice");
        _source.Reading = ScriptedPlaylistSource.Found("Road trip", 12);
        _source.Check = new PlaylistCheck.Found(12);
        await alice.Client.PostAsJsonAsync("/api/playlists", new CreatePlaylistChallenge("123"), Ct);
        var id = await _game.Api.ScalarAsync<long>("SELECT playlist_id FROM playlists.playlist_sources");
        await _game.Api.ExecuteAsync("UPDATE playlists.playlist_sources SET playable_tracks = 10, silent_tracks = 2");
        var baseline = await RunsAsync();
        // La recherche a trouvé les deux muets : la liste en cache n'en a plus.
        _source.Reading = new PlaylistReading.Found(((PlaylistReading.Found)ScriptedPlaylistSource.Found("Road trip", 12)).Playlist with { Silent = [] });

        for (var i = 0; i < 2; i++)
        {
            await using var scope = _game.Api.Services.CreateAsyncScope();
            await scope.ServiceProvider.GetRequiredService<IPlaylistSearchListener>().SearchEndedAsync(id, i == 0 ? [new SearchedTitle(1, "A", "Trouvé", true, "A2", "Version"), new SearchedTitle(2, "B", "Rien", false)] : [], Ct);
        }

        Assert.Equal(baseline + 1, await RunsAsync());
        Assert.Equal(1, await RunsAsync("playable_before = 10 AND playable_after = 12 AND silent_before = 2 AND silent_after = 0"));
        Assert.Equal("A2 · Version", await _game.Api.ScalarAsync<string>("SELECT replacement_artist || ' · ' || replacement_title FROM playlists.refresh_run_changes WHERE kind = 4"));
        Assert.Equal("4:Trouvé,5:Rien", await _game.Api.ScalarAsync<string>("SELECT string_agg(kind || ':' || title, ',' ORDER BY kind) FROM playlists.refresh_run_changes"));
    }

    [Fact]
    public async Task Actualiser_OublieLesRecherchesRateesDesMuets()
    {
        var alice = await NewTesterAsync("Alice");
        var playlist = ((PlaylistReading.Found)ScriptedPlaylistSource.Found("Road trip", 12)).Playlist;
        _source.Reading = new PlaylistReading.Found(playlist with { Silent = [new PlaylistTrack(999, "A", "Rien", "Rien", null)] });
        _source.Check = new PlaylistCheck.Found(12);
        await alice.Client.PostAsJsonAsync("/api/playlists", new CreatePlaylistChallenge("123"), Ct);
        var id = await AdminIdAsync();
        var attempts = _game.Api.Services.GetRequiredService<SubstitutionAttempts>();
        attempts.NoteNone(999);

        _game.Time.Advance(TimeSpan.FromMinutes(6));
        await _game.App.Admin().PostAsync($"/api/admin/playlists/{id}/refresh", null, Ct);

        await WaitForAsync(() => Task.FromResult(attempts.NoneAt(999) is null));
    }

    [Fact]
    public async Task UnePlaylistDisparue_EcritUneLigneGone()
    {
        var alice = await NewTesterAsync("Alice");
        _source.Reading = ScriptedPlaylistSource.Found("Road trip", 12);
        _source.Check = new PlaylistCheck.Found(12);
        await alice.Client.PostAsJsonAsync("/api/playlists", new CreatePlaylistChallenge("123"), Ct);
        var id = await AdminIdAsync();

        _source.Check = new PlaylistCheck.NotFound();
        _game.Time.Advance(TimeSpan.FromMinutes(6));
        await _game.App.Admin().PostAsync($"/api/admin/playlists/{id}/refresh", null, Ct);

        await WaitForAsync(async () => await RunsAsync("gone") == 1);
    }

    [Fact]
    public async Task UnMorceauDuPool_DevenuMuet_EstJournalise_LaPlaylistFaiteALaMainSeulementPourCeQuiChange()
    {
        var alice = await NewTesterAsync("Alice");
        await alice.Client.PostAsJsonAsync("/api/playlists/custom", new CreateHandMadePlaylist("Mes tubes", [1, 2, 3, 4, 5, 6]), Ct);
        var id = await AdminIdAsync();
        _source.WithoutPreview.Add(3);
        _game.Time.Advance(TimeSpan.FromMinutes(6));
        await _game.Api.ExecuteAsync("UPDATE playlists.playlist_pool_additions SET preview_checked_at = now() - interval '1 day'");

        await _game.App.Admin().PostAsync($"/api/admin/playlists/{id}/refresh", null, Ct);

        await WaitForAsync(async () => await _game.Api.ScalarAsync<long>(
            "SELECT count(*) FROM playlists.refresh_run_changes c JOIN playlists.refresh_runs r ON r.id = c.run_id WHERE c.deezer_track_id = 3 AND c.kind = 2 AND r.scope = 1 AND r.forced") == 1);
        Assert.Equal(1L, await RunsAsync("scope = 1"));
        Assert.Equal(1L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.refresh_runs WHERE scope = 1 AND playable_before = 6 AND playable_after = 5 AND silent_before = 0 AND silent_after = 1"));

        // Il redevient jouable : une seconde ligne, kind « redevenu jouable ».
        _source.WithoutPreview.Clear();
        _game.Time.Advance(TimeSpan.FromMinutes(6));
        await _game.Api.ExecuteAsync("UPDATE playlists.playlist_pool_additions SET preview_checked_at = now() - interval '1 day'");
        await _game.App.Admin().PostAsync($"/api/admin/playlists/{id}/refresh", null, Ct);
        await WaitForAsync(async () => await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.refresh_run_changes WHERE deezer_track_id = 3 AND kind = 3") == 1);
    }

    [Fact]
    public async Task EffacerLeCompte_SupprimeLeJournalDesPlaylistsALaMain()
    {
        var alice = await NewTesterAsync("Alice");
        var created = (await (await alice.Client.PostAsJsonAsync("/api/playlists/custom", new CreateHandMadePlaylist("Mes tubes", [1, 2, 3, 4, 5, 6]), Ct)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;
        await alice.Client.PutAsJsonAsync($"/api/playlists/{created.Code}/pool", new EditHandMadePool(null, [1, 2, 3, 4, 5, 7]), Ct);
        Assert.Equal(1L, await RunsAsync());

        using var scope = _game.Api.Services.CreateScope();
        await scope.ServiceProvider.GetServices<IPlayerDataContributor>().Single(c => c.Module == "playlists").DeleteAsync(alice.Id, Ct);

        Assert.Equal(0L, await RunsAsync());
    }

    [Fact]
    public async Task EditerLaPlaylistALaMain_JournaliseLesRetraitsEtLesAjouts_RienSiLaListeNeChangePas()
    {
        var alice = await NewTesterAsync("Alice");
        var created = (await (await alice.Client.PostAsJsonAsync("/api/playlists/custom", new CreateHandMadePlaylist("Mes tubes", [1, 2, 3, 4, 5, 6]), Ct)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;

        // Même liste : rien d'écrit.
        await alice.Client.PutAsJsonAsync($"/api/playlists/{created.Code}/pool", new EditHandMadePool(null, [1, 2, 3, 4, 5, 6]), Ct);
        Assert.Equal(0L, await RunsAsync());

        // Un retiré (6), un ajouté (7).
        await alice.Client.PutAsJsonAsync($"/api/playlists/{created.Code}/pool", new EditHandMadePool(null, [1, 2, 3, 4, 5, 7]), Ct);

        Assert.Equal(1L, await RunsAsync("scope = 1 AND NOT forced"));
        Assert.Equal(1L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.refresh_run_changes WHERE deezer_track_id = 6 AND kind = 1"));
        Assert.Equal(1L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.refresh_run_changes WHERE deezer_track_id = 7 AND kind = 0"));
    }

    [Fact]
    public async Task LeJournal_NaAucuneColonneJoueur()
    {
        Assert.Equal(0L, await _game.Api.ScalarAsync<long>(
            "SELECT count(*) FROM information_schema.columns WHERE table_schema = 'playlists' AND table_name IN ('refresh_runs', 'refresh_run_changes') AND column_name IN ('player_id', 'creator_id')"));
    }

    [Fact]
    public async Task LaPurge_GardeLesLignesRecentes_SupprimeLesVieillesEtCellesDUnePlaylistSansDefi()
    {
        var alice = await NewTesterAsync("Alice");
        _source.Reading = ScriptedPlaylistSource.Found("Road trip", 12);
        await alice.Client.PostAsJsonAsync("/api/playlists", new CreatePlaylistChallenge("123"), Ct);
        var playlistId = await _game.Api.ScalarAsync<long>("SELECT playlist_id FROM playlists.playlist_challenges LIMIT 1");
        await _game.Api.ExecuteAsync("DELETE FROM playlists.refresh_runs");
        await _game.Api.ExecuteAsync($"""
            INSERT INTO playlists.refresh_runs (playlist_id, scope, at, forced, gone) VALUES
              ({playlistId}, 0, now() - interval '10 days', false, false),
              ({playlistId}, 0, now() - interval '200 days', false, false),
              (777, 0, now() - interval '1 day', false, false)
            """);
        await _game.Api.ExecuteAsync("INSERT INTO playlists.refresh_run_changes (run_id, deezer_track_id, artist, title, kind) SELECT id, 1, 'A', 'T', 2 FROM playlists.refresh_runs");

        using var scope = _game.Api.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<PlaylistsPurgeJob>().RunAsync(Ct);

        Assert.Equal(1L, await RunsAsync());
        Assert.Equal(1L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.refresh_run_changes"));
    }

    [Fact]
    public async Task Historique_ListeLesVerificationsLaPlusRecenteDAbord_EtLeDetailDUneLigne()
    {
        var alice = await NewTesterAsync("Alice");
        var created = (await (await alice.Client.PostAsJsonAsync("/api/playlists/custom", new CreateHandMadePlaylist("Mes tubes", [1, 2, 3, 4, 5, 6]), Ct)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;
        var id = await AdminIdAsync();
        await alice.Client.PutAsJsonAsync($"/api/playlists/{created.Code}/pool", new EditHandMadePool(null, [1, 2, 3, 4, 5, 7]), Ct);
        _game.Time.Advance(TimeSpan.FromMinutes(1));
        await alice.Client.PutAsJsonAsync($"/api/playlists/{created.Code}/pool", new EditHandMadePool(null, [1, 2, 3, 4, 5, 8]), Ct);

        var history = (await _game.App.Admin().GetFromJsonAsync<AdminPlaylistHistoryResponse>($"/api/admin/playlists/{id}/history", Ct))!;

        Assert.Equal(2, history.Runs.Count);
        Assert.True(history.Runs[0].At >= history.Runs[1].At);
        Assert.All(history.Runs, r => Assert.Equal("pool", r.Scope));
        Assert.Equal(2, history.Runs[0].ChangedTracks);

        var detail = (await _game.App.Admin().GetFromJsonAsync<AdminRefreshRunDetailResponse>($"/api/admin/playlists/{id}/history/{history.Runs[0].Id}", Ct))!;
        Assert.Contains(detail.Changes, c => c.Kind == "added");
        Assert.Contains(detail.Changes, c => c.Kind == "removed");
    }

    [Fact]
    public async Task Historique_PlaylistOuLigneInconnue_404_JoueurOrdinaire_403()
    {
        var alice = await NewTesterAsync("Alice");
        await alice.Client.PostAsJsonAsync("/api/playlists/custom", new CreateHandMadePlaylist("Mes tubes", [1, 2, 3, 4, 5, 6]), Ct);
        var id = await AdminIdAsync();

        Assert.Equal(HttpStatusCode.NotFound, (await _game.App.Admin().GetAsync("/api/admin/playlists/999/history", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _game.App.Admin().GetAsync($"/api/admin/playlists/{id}/history/12345", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await alice.Client.GetAsync($"/api/admin/playlists/{id}/history", Ct)).StatusCode);
    }
}
