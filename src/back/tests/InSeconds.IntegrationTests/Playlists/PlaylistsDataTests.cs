using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Players.Application;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.IntegrationTests.Daily;
using InSeconds.IntegrationTests.Players;
using Microsoft.Extensions.DependencyInjection;

namespace InSeconds.IntegrationTests.Playlists;

/// <summary>Les défis sur playlist en base, et les droits RGPD de leur créateur (copie et effacement, piège 48).</summary>
public class PlaylistsDataTests(PostgresFixture postgres) : IAsyncLifetime
{
    private GameApi _game = null!;

    public async ValueTask InitializeAsync() => _game = await GameApi.CreateAsync(await postgres.CreateDatabaseAsync(), tracks: 10);

    public ValueTask DisposeAsync() => _game.DisposeAsync();

    private static PlaylistTrack Track(long id) => new(id, $"Artiste {id}", $"Titre {id}", $"Titre {id}", null);

    private async Task<string> CreateChallengeAsync(Guid creatorId, string playlistTitle = "Ma playlist", int tracks = 5, string? originReference = null)
    {
        using var scope = _game.Api.Services.CreateScope();
        var store = scope.ServiceProvider.GetRequiredService<IChallengeStore>();
        var code = ChallengeCode.Generate();
        store.Add(Challenge.Create(code, creatorId, 123, playlistTitle, null, 11, [.. Enumerable.Range(1, tracks).Select(i => Track(i))], DateTimeOffset.UtcNow, originReference));
        await scope.ServiceProvider.GetRequiredService<InSecondsDbContext>().SaveChangesAsync(Ct);
        return code;
    }

    [Fact]
    public async Task Store_RetrouveUnDefiParSonCode_AvecSesMorceauxDansLOrdre_EtCompteCeuxDUnCreateur()
    {
        var alice = await _game.NewPlayerAsync("Alice");
        var bob = await _game.NewPlayerAsync("Bob");
        var code = await CreateChallengeAsync(alice.Id, "Soirée 90s");
        await CreateChallengeAsync(alice.Id);
        await CreateChallengeAsync(bob.Id);

        using var scope = _game.Api.Services.CreateScope();
        var store = scope.ServiceProvider.GetRequiredService<IChallengeStore>();
        var found = await store.FindByCodeAsync(code, Ct);

        Assert.NotNull(found);
        Assert.Equal(("Soirée 90s", alice.Id, 123L), (found.PlaylistTitle, found.CreatorId, found.PlaylistId));
        Assert.Equal([1, 2, 3, 4, 5], found.Tracks.Select(t => t.Position));
        Assert.Equal([1L, 2L, 3L, 4L, 5L], found.Tracks.Select(t => t.DeezerTrackId));
        Assert.True(await store.CodeExistsAsync(code, Ct));
        Assert.False(await store.CodeExistsAsync("ZZZZZZZZ", Ct));
        Assert.Null(await store.FindByCodeAsync("ZZZZZZZZ", Ct));
        Assert.Equal(2, await store.CountByCreatorAsync(alice.Id, Ct));
        Assert.Equal(1, await store.CountByCreatorAsync(bob.Id, Ct));
    }

    [Fact]
    public async Task Export_LesDefisDuCreateur_SansCeuxDesAutres()
    {
        var alice = await _game.NewPlayerAsync("Alice");
        var bob = await _game.NewPlayerAsync("Bob");
        var code = await CreateChallengeAsync(alice.Id, "Ma playlist");
        await CreateChallengeAsync(bob.Id, "Playlist de Bob");

        var export = (await alice.Client.GetFromJsonAsync<PlayerDataExport>("/api/players/me/export", Ct))!;

        var section = ExportReading.Section<PlaylistsDataExport>(export, "playlists");
        var challenge = Assert.Single(section.Challenges);
        Assert.Equal((code, "Ma playlist"), (challenge.Code, challenge.PlaylistTitle));
        Assert.Equal(5, challenge.Tracks.Count);
        Assert.Equal((1, "Artiste 1", "Titre 1"), (challenge.Tracks[0].Position, challenge.Tracks[0].Artist, challenge.Tracks[0].Title));
        Assert.DoesNotContain("Bob", System.Text.Json.JsonSerializer.Serialize(export), StringComparison.Ordinal);
    }

    [Fact]
    public async Task Export_UnDefiTireDUnePlaylistSpotify_GardeLeLienDOrigine_UnDefiDeezerNon()
    {
        var alice = await _game.NewPlayerAsync("Alice");
        const string origin = "https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M";
        var spotify = await CreateChallengeAsync(alice.Id, "Depuis Spotify", originReference: origin);
        var deezer = await CreateChallengeAsync(alice.Id, "Depuis Deezer");

        var export = (await alice.Client.GetFromJsonAsync<PlayerDataExport>("/api/players/me/export", Ct))!;

        var section = ExportReading.Section<PlaylistsDataExport>(export, "playlists");
        Assert.Equal(origin, section.Challenges.Single(c => c.Code == spotify).OriginReference);
        Assert.Null(section.Challenges.Single(c => c.Code == deezer).OriginReference);
    }

    [Fact]
    public async Task Export_AucunDefi_SectionVideMaisPresente()
    {
        var carol = await _game.NewPlayerAsync("Carol");

        var section = ExportReading.Section<PlaylistsDataExport>((await carol.Client.GetFromJsonAsync<PlayerDataExport>("/api/players/me/export", Ct))!, "playlists");

        Assert.Empty(section.Challenges);
        Assert.Empty(section.Sessions);
    }

    /// <summary>Une partie jouée par <paramref name="playerId"/> sur ce défi, avec une réponse (juste, au premier palier).</summary>
    private async Task PlayAsync(Guid playerId, string code)
    {
        using var scope = _game.Api.Services.CreateScope();
        var challenge = (await scope.ServiceProvider.GetRequiredService<IChallengeStore>().FindByCodeAsync(code, Ct))!;
        var session = PlaySession.Start(playerId, challenge.Id, DateTimeOffset.UtcNow);
        session.Answer(new InSeconds.Api.Modules.Gameplay.Contracts.RoundOutcome(true, true, 0.5m), 1000, challenge.Tracks.Count, DateTimeOffset.UtcNow);
        await scope.ServiceProvider.GetRequiredService<IPlaySessionStore>().AddAsync(session, Ct);
        await scope.ServiceProvider.GetRequiredService<InSecondsDbContext>().SaveChangesAsync(Ct);
    }

    [Fact]
    public async Task Export_LesPartiesDuJoueur_SansCellesDesAutres_EtSansLeTexteTape()
    {
        var alice = await _game.NewPlayerAsync("Alice");
        var bob = await _game.NewPlayerAsync("Bob");
        var code = await CreateChallengeAsync(bob.Id, "Playlist de Bob");
        await PlayAsync(alice.Id, code);
        await PlayAsync(bob.Id, code);

        var export = (await alice.Client.GetFromJsonAsync<PlayerDataExport>("/api/players/me/export", Ct))!;

        var section = ExportReading.Section<PlaylistsDataExport>(export, "playlists");
        var session = Assert.Single(section.Sessions);
        Assert.Equal((code, 1000), (session.ChallengeCode, session.TotalScore));
        var answer = Assert.Single(session.Answers);
        Assert.Equal((1, true, true, 1000), (answer.Position, answer.ArtistCorrect, answer.TitleCorrect, answer.Score));
    }

    [Fact]
    public async Task Effacement_SupprimeLesPartiesDuJoueur_Et_CellesDesAutresSurSesDefis()
    {
        var alice = await _game.NewPlayerAsync("Alice");
        var bob = await _game.NewPlayerAsync("Bob");
        var carol = await _game.NewPlayerAsync("Carol");
        var aliceChallenge = await CreateChallengeAsync(alice.Id);
        var bobChallenge = await CreateChallengeAsync(bob.Id);
        await PlayAsync(alice.Id, bobChallenge); // sa partie sur le défi de Bob
        await PlayAsync(bob.Id, aliceChallenge); // la partie de Bob sur le défi d'Alice : part avec le défi
        await PlayAsync(carol.Id, bobChallenge); // celle de Carol reste

        (await alice.Client.PostAsJsonAsync("/api/players/me/delete", new DeleteMyAccount("Alice"), Ct)).EnsureSuccessStatusCode();

        Assert.Equal(1L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.play_sessions"));
        Assert.Equal(1L, await _game.Api.ScalarAsync<long>($"SELECT count(*) FROM playlists.play_sessions WHERE player_id = '{carol.Id}'"));
        Assert.Equal(1L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.play_answers"));
    }

    [Fact]
    public async Task Effacement_SupprimeLesDefisEtLeursMorceauxDuCreateur_PasCeuxDesAutres()
    {
        var alice = await _game.NewPlayerAsync("Alice");
        var bob = await _game.NewPlayerAsync("Bob");
        await CreateChallengeAsync(alice.Id);
        await CreateChallengeAsync(alice.Id);
        var kept = await CreateChallengeAsync(bob.Id);

        (await alice.Client.PostAsJsonAsync("/api/players/me/delete", new DeleteMyAccount("Alice"), Ct)).EnsureSuccessStatusCode();

        Assert.Equal(0L, await _game.Api.ScalarAsync<long>($"SELECT count(*) FROM playlists.playlist_challenges WHERE creator_id = '{alice.Id}'"));
        Assert.Equal(1L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_challenges"));
        // Les morceaux partent avec leur défi : il ne reste que les cinq de Bob.
        Assert.Equal(5L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_challenge_tracks"));
        using var scope = _game.Api.Services.CreateScope();
        Assert.NotNull(await scope.ServiceProvider.GetRequiredService<IChallengeStore>().FindByCodeAsync(kept, Ct));
    }

    [Fact]
    public async Task Piege48_ToutesLesColonnesQuiDesignentUnJoueurDansPlaylists_SontConnuesDeLEffacement()
    {
        var columns = (await _game.Api.ScalarAsync<string[]>("""
            SELECT array_agg(table_schema || '.' || table_name || '.' || column_name) FROM information_schema.columns
            WHERE column_name IN ('player_id', 'owner_id', 'creator_id') AND table_schema = 'playlists'
            """))!;

        Assert.Equal(["playlists.play_sessions.player_id", "playlists.playlist_challenges.creator_id", "playlists.playlist_imports.creator_id", "playlists.playlist_pool_additions.creator_id"], columns.Order(StringComparer.Ordinal));
    }

    private static CancellationToken Ct => TestContext.Current.CancellationToken;
}
