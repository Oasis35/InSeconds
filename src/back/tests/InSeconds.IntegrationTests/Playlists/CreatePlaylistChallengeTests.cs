using System.Net;
using System.Net.Http.Json;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.IntegrationTests.Daily;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;

namespace InSeconds.IntegrationTests.Playlists;

/// <summary>
/// La création d'un défi sur playlist par HTTP : réservée aux comptes testeurs, limitée par compte, jamais plus qu'une lecture de Deezer par essai, et sans
/// rien qui identifie un morceau dans la réponse ni dans les journaux. Deezer est un faux (<see cref="ScriptedPlaylistSource"/>).
/// </summary>
public class CreatePlaylistChallengeTests(PostgresFixture postgres) : IAsyncLifetime
{
    private const string Pasted = "https://www.deezer.com/fr/playlist/9876543210";

    private readonly ScriptedPlaylistSource _deezer = new();
    private readonly CapturingLoggerProvider _logs = new();
    private GameApi _game = null!;

    public async ValueTask InitializeAsync() => _game = await NewGameAsync(settings: null);

    public ValueTask DisposeAsync() => _game.DisposeAsync();

    private async Task<GameApi> NewGameAsync(IReadOnlyDictionary<string, string>? settings) =>
        await GameApi.CreateAsync(
            await postgres.CreateDatabaseAsync(), tracks: 0, settings,
            services =>
            {
                services.RemoveAll<IPlaylistSource>();
                services.AddSingleton<IPlaylistSource>(_deezer);
                services.AddSingleton<ILoggerProvider>(_logs);
            });

    private async Task<Gamer> NewTesterAsync(string pseudo)
    {
        var gamer = await _game.NewPlayerAsync(pseudo);
        await _game.Api.ExecuteAsync($"INSERT INTO players.account_permissions (player_id, key, granted_at) VALUES ('{gamer.Id}', 'players.tester', now())");
        return gamer;
    }

    private static Task<HttpResponseMessage> CreateAsync(Gamer gamer, string playlist = Pasted) =>
        gamer.Client.PostAsJsonAsync("/api/playlists", new CreatePlaylistChallenge(playlist), Ct);

    [Fact]
    public async Task Creation_UnTesteur_RendLeCode_EtGardeCinqMorceauxDeLaPlaylist()
    {
        _deezer.Reading = ScriptedPlaylistSource.Found("Soirée 90s", 20);
        var alice = await NewTesterAsync("Alice");

        var response = await CreateAsync(alice);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var created = (await response.Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;
        Assert.Equal("Soirée 90s", created.PlaylistTitle);
        Assert.Equal(created.Code, ChallengeCode.Normalize(created.Code));
        using var scope = _game.Api.Services.CreateScope();
        var challenge = (await scope.ServiceProvider.GetRequiredService<IChallengeStore>().FindByCodeAsync(created.Code, Ct))!;
        Assert.Equal((alice.Id, 9876543210L, "Soirée 90s"), (challenge.CreatorId, challenge.PlaylistId, challenge.PlaylistTitle));
        Assert.Equal([1, 2, 3, 4, 5], challenge.Tracks.Select(t => t.Position));
        Assert.Equal(5, challenge.Tracks.Select(t => t.DeezerTrackId).Distinct().Count());
        Assert.All(challenge.Tracks, t => Assert.InRange(t.DeezerTrackId, 1, 20));
        Assert.Equal(1, _deezer.Reads);
    }

    [Fact]
    public async Task Creation_LaReponseNeDitRienDesMorceaux()
    {
        _deezer.Reading = ScriptedPlaylistSource.Found("Ma playlist", 20);
        var alice = await NewTesterAsync("Alice");

        var body = await (await CreateAsync(alice)).Content.ReadAsStringAsync(Ct);

        // Piège 31 : ni artiste, ni titre, ni identifiant Deezer, ni pochette avant la réponse.
        Assert.DoesNotContain("Artiste", body, StringComparison.Ordinal);
        Assert.DoesNotContain("Titre", body, StringComparison.Ordinal);
        Assert.DoesNotContain("cdn.example", body, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("deezer", body, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Creation_RendLeNombreDeMorceauxJouables_LesVus_EtLaPetitePlaylist()
    {
        var alice = await NewTesterAsync("Alice");
        _deezer.Reading = ScriptedPlaylistSource.Found("Grande", 42);
        var big = (await (await CreateAsync(alice)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;
        // Un autre compte, une autre playlist : le compte des morceaux vus ne dépend que de ce que ce créateur a tiré.
        var bob = await NewTesterAsync("Bob");
        _deezer.Reading = ScriptedPlaylistSource.Found("Petite", 12);
        var small = (await (await CreateAsync(bob)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;

        Assert.Equal((42, 5, false), (big.PlayableTracks, big.SeenTracks, big.SmallPlaylist));
        Assert.Equal((12, 5, true), (small.PlayableTracks, small.SeenTracks, small.SmallPlaylist));
    }

    [Theory]
    [InlineData(5, false)]
    [InlineData(2, true)]
    public async Task Creation_LesTitresDontOnChercheEncoreUneVersionJouable_ComptentPourDirePetite(int pending, bool small)
    {
        var alice = await NewTesterAsync("Alice");
        var found = (PlaylistReading.Found)ScriptedPlaylistSource.Found("En préparation", 12);
        _deezer.Reading = new PlaylistReading.Found(found.Playlist with
        {
            Pending = [.. Enumerable.Range(100, pending).Select(i => new SubstitutionRequest(i, $"A{i}", $"T{i}"))],
        });

        var created = (await (await CreateAsync(alice)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;

        Assert.Equal((12, small), (created.PlayableTracks, created.SmallPlaylist));
    }

    [Fact]
    public async Task Creation_PlaylistPlusLongueQueLePlafond_LeDit_SousLePlafond_RienNEstDit()
    {
        var alice = await NewTesterAsync("Alice");
        _deezer.Reading = ScriptedPlaylistSource.FoundAnnouncing("Immense", 600, 1500);
        var capped = (await (await CreateAsync(alice)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;
        _deezer.Reading = ScriptedPlaylistSource.FoundAnnouncing("Longue", 600, 1141);
        var under = (await (await CreateAsync(alice)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;

        Assert.Equal((1500, 1200), (capped.TruncatedFrom, capped.TruncatedAt));
        Assert.Null(under.TruncatedFrom);
        Assert.Null(under.TruncatedAt);
    }

    [Fact]
    public async Task Creation_GardeLImageDeLaPlaylist_QueLeLienDonneEnPetit()
    {
        const string cover = "https://cdn-images.dzcdn.net/images/playlist/abc/250x250-000000-80-0-0.jpg";
        _deezer.Reading = ScriptedPlaylistSource.Found("Avec image", 20, cover);
        var alice = await NewTesterAsync("Alice");

        var created = (await (await CreateAsync(alice)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;
        // Le lien est public : un ami, sans compte, lit le même titre et la même image.
        var view = (await _game.Api.CreateClient().GetFromJsonAsync<PlaylistChallengeView>($"/api/playlists/{created.Code}", Ct))!;

        Assert.Equal(cover, created.PlaylistCoverUrl);
        Assert.Equal(cover, view.PlaylistCoverUrl);
        Assert.Equal(cover, await _game.Api.ScalarAsync<string>("SELECT playlist_cover_url FROM playlists.playlist_challenges"));
    }

    [Fact]
    public async Task Creation_SansImage_RendNull()
    {
        _deezer.Reading = ScriptedPlaylistSource.Found("Sans image", 20);
        var alice = await NewTesterAsync("Alice");

        var created = (await (await CreateAsync(alice)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;

        Assert.Null(created.PlaylistCoverUrl);
    }

    [Fact]
    public async Task Creation_UnInvite_403PasAutorise_SansLireDeezer()
    {
        var guest = await _game.NewPlayerAsync();

        var response = await CreateAsync(guest);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Equal(PlaylistsErrorCodes.NotAllowed, await CodeOfAsync(response));
        Assert.Equal(0, _deezer.Reads);
    }

    [Fact]
    public async Task Creation_UnCompteSansLeDroitTesteur_403PasAutorise_SansLireDeezer()
    {
        var bob = await _game.NewPlayerAsync("Bob");

        var response = await CreateAsync(bob);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Equal(PlaylistsErrorCodes.NotAllowed, await CodeOfAsync(response));
        Assert.Equal(0, _deezer.Reads);
        Assert.Equal(0L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_challenges"));
    }

    [Fact]
    public async Task Creation_SansCookie_401() =>
        Assert.Equal(HttpStatusCode.Unauthorized, (await _game.Api.CreateClient().PostAsJsonAsync("/api/playlists", new CreatePlaylistChallenge(Pasted), Ct)).StatusCode);

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public async Task Creation_TexteVide_400_SansLireDeezer(string pasted)
    {
        var alice = await NewTesterAsync("Alice");

        Assert.Equal(HttpStatusCode.BadRequest, (await CreateAsync(alice, pasted)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await CreateAsync(alice, new string('x', 301))).StatusCode);
        Assert.Equal(0, _deezer.Reads);
    }

    [Theory]
    [InlineData("notAPlaylist", HttpStatusCode.BadRequest, PlaylistsErrorCodes.InvalidPlaylist)]
    [InlineData("notFound", HttpStatusCode.NotFound, PlaylistsErrorCodes.PlaylistNotFound)]
    [InlineData("unavailable", HttpStatusCode.ServiceUnavailable, PlaylistsErrorCodes.DeezerUnavailable)]
    [InlineData("spotifyUnavailable", HttpStatusCode.ServiceUnavailable, PlaylistsErrorCodes.SpotifyUnavailable)]
    [InlineData("tooShort", HttpStatusCode.Conflict, PlaylistsErrorCodes.NotEnoughTracks)]
    public async Task Creation_UneLectureQuiNAboutitPas_RefuseAvecSonCode_EtNeCreeRien(string outcome, HttpStatusCode status, string code)
    {
        _deezer.Reading = outcome switch
        {
            "notAPlaylist" => new PlaylistReading.NotAPlaylist(),
            "notFound" => new PlaylistReading.NotFound(),
            "unavailable" => new PlaylistReading.Unavailable(),
            "spotifyUnavailable" => new PlaylistReading.SpotifyUnavailable(),
            _ => ScriptedPlaylistSource.Found("Trop courte", 4),
        };
        var alice = await NewTesterAsync("Alice");

        var response = await CreateAsync(alice);

        Assert.Equal(status, response.StatusCode);
        Assert.Equal(code, await CodeOfAsync(response));
        Assert.Equal(0L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_challenges"));
    }

    [Fact]
    public async Task Creation_DepuisSpotify_GardeLIdentifiantSpotify_EtDitCombienDeMorceauxOntEteLus()
    {
        const string link = "https://open.spotify.com/playlist/37i9dQZF1DX8a1tdzq5tbM?si=abc";
        _deezer.Reading = ScriptedPlaylistSource.FoundFromSpotify("Dance Classics", found: 82, read: 100);
        var alice = await NewTesterAsync("Alice");

        var created = (await (await CreateAsync(alice, link)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;

        Assert.Equal((82, 100, true), (created.PlayableTracks, created.SourceTracks, created.SourceCapped));
        Assert.Equal("https://open.spotify.com/playlist/37i9dQZF1DX8a1tdzq5tbM", await _game.Api.ScalarAsync<string>("SELECT origin_reference FROM playlists.playlist_challenges"));
        Assert.Equal(link, _deezer.LastInput);
        Assert.DoesNotContain("spotify", await (await CreateAsync(await NewTesterAsync("Bob"), link)).Content.ReadAsStringAsync(Ct), StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Creation_DepuisSpotify_SousLePlafond_NeDitPasQuOnEnLitCent_EtUnePlaylistDeezerNAPasDeSource()
    {
        var alice = await NewTesterAsync("Alice");
        _deezer.Reading = ScriptedPlaylistSource.FoundFromSpotify("Petite", found: 30, read: 40);
        var spotify = (await (await CreateAsync(alice, "spotify:playlist:37i9dQZF1DX8a1tdzq5tbM")).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;
        _deezer.Reading = ScriptedPlaylistSource.Found("Deezer", 30);
        var deezer = (await (await CreateAsync(alice)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;

        Assert.Equal((40, false), (spotify.SourceTracks, spotify.SourceCapped));
        Assert.Equal((null, false), (deezer.SourceTracks, deezer.SourceCapped));
    }

    [Fact]
    public async Task NouveauTirage_DUnDefiSpotify_RelitLePlaylistSpotify_NonUnIdentifiantDeezer()
    {
        var alice = await NewTesterAsync("Alice");
        _deezer.Reading = ScriptedPlaylistSource.FoundFromSpotify("Dance Classics", found: 40, read: 100);
        var first = (await (await CreateAsync(alice, "https://open.spotify.com/playlist/37i9dQZF1DX8a1tdzq5tbM")).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;

        var again = await alice.Client.PostAsync($"/api/playlists/{first.Code}/redraw", content: null, Ct);

        Assert.Equal(HttpStatusCode.OK, again.StatusCode);
        Assert.Equal("https://open.spotify.com/playlist/37i9dQZF1DX8a1tdzq5tbM", _deezer.LastInput);
        var next = (await again.Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;
        Assert.Equal((40, 100), (next.PlayableTracks, next.SourceTracks));
        // Le nouveau tirage préfère ce que le créateur n'a pas vu : l'historique se range sous l'identifiant dérivé de la playlist Spotify.
        Assert.Equal(10, next.SeenTracks);
    }

    [Fact]
    public async Task Creation_PileCinqMorceauxJouables_Passe()
    {
        _deezer.Reading = ScriptedPlaylistSource.Found("Juste assez", 5);
        var alice = await NewTesterAsync("Alice");

        Assert.Equal(HttpStatusCode.OK, (await CreateAsync(alice)).StatusCode);
    }

    [Fact]
    public async Task Limite_AuDela_409_SansLireDeezer_EtUnAutreCompteCreeToujours()
    {
        await _game.DisposeAsync();
        _game = await NewGameAsync(new Dictionary<string, string> { ["Playlists:MaxChallengesPerPlayer"] = "2" });
        _deezer.Reading = ScriptedPlaylistSource.Found("Ma playlist", 20);
        var alice = await NewTesterAsync("Alice");
        var bob = await NewTesterAsync("Bob");
        Assert.Equal(HttpStatusCode.OK, (await CreateAsync(alice)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await CreateAsync(alice)).StatusCode);
        var reads = _deezer.Reads;

        var third = await CreateAsync(alice);

        Assert.Equal(HttpStatusCode.Conflict, third.StatusCode);
        Assert.Equal(PlaylistsErrorCodes.LimitReached, await CodeOfAsync(third));
        Assert.Equal(reads, _deezer.Reads);
        Assert.Equal(HttpStatusCode.OK, (await CreateAsync(bob)).StatusCode);
    }

    [Fact]
    public async Task Limite_DeuxCreationsSimultanees_NeDepassentPasLaLimite()
    {
        await _game.DisposeAsync();
        _game = await NewGameAsync(new Dictionary<string, string> { ["Playlists:MaxChallengesPerPlayer"] = "1" });
        _deezer.Reading = ScriptedPlaylistSource.Found("Ma playlist", 20);
        var alice = await NewTesterAsync("Alice");

        var statuses = (await Task.WhenAll(CreateAsync(alice), CreateAsync(alice), CreateAsync(alice))).Select(r => r.StatusCode).ToList();

        Assert.Equal(1, statuses.Count(s => s == HttpStatusCode.OK));
        Assert.Equal(2, statuses.Count(s => s == HttpStatusCode.Conflict));
        Assert.Equal(1L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_challenges"));
    }

    [Fact]
    public async Task Creation_PlusieursJoueursEnMemeTemps_ReussissentChacunAvecUnCodeDifferent()
    {
        _deezer.Reading = ScriptedPlaylistSource.Found("Ma playlist", 20);
        var gamers = await Task.WhenAll(Enumerable.Range(1, 5).Select(i => NewTesterAsync($"Joueur{i}")));

        var responses = await Task.WhenAll(gamers.Select(g => CreateAsync(g)));

        Assert.All(responses, r => Assert.Equal(HttpStatusCode.OK, r.StatusCode));
        Assert.Equal(5L, await _game.Api.ScalarAsync<long>("SELECT count(DISTINCT code) FROM playlists.playlist_challenges"));
    }

    [Fact]
    public async Task AttribuerUnCode_HorsTransaction_EstRefuse()
    {
        using var scope = _game.Api.Services.CreateScope();

        await Assert.ThrowsAsync<InvalidOperationException>(() => scope.ServiceProvider.GetRequiredService<IChallengeStore>().LockCodeAllocationAsync(Ct));
    }

    [Fact]
    public async Task Creation_UnTitreQuiSeFaitPasserPourLeJeu_EstRemplace()
    {
        _deezer.Reading = ScriptedPlaylistSource.Found("InSeconds officiel", 20);
        var alice = await NewTesterAsync("Alice");

        var created = (await (await CreateAsync(alice)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;

        Assert.Equal(Challenge.GenericTitle, created.PlaylistTitle);
        Assert.Equal(Challenge.GenericTitle, await _game.Api.ScalarAsync<string>("SELECT playlist_title FROM playlists.playlist_challenges"));
    }

    [Fact]
    public async Task Piege36_LesJournauxNeGardentNiLeTexteCollé_NiLeTitre_NiLeCode()
    {
        const string title = "Playlist secrète de Marie Dupont";
        _deezer.Reading = ScriptedPlaylistSource.Found(title, 20);
        var alice = await NewTesterAsync("Alice");

        var created = (await (await CreateAsync(alice)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;

        var all = string.Join('\n', _logs.Messages);
        Assert.Contains("Défi playlist", all, StringComparison.Ordinal);
        Assert.DoesNotContain(created.Code, all, StringComparison.Ordinal);
        Assert.DoesNotContain(title, all, StringComparison.Ordinal);
        Assert.DoesNotContain("9876543210", all, StringComparison.Ordinal);
    }

    private static Task<HttpResponseMessage> RedrawAsync(Gamer gamer, string code) => gamer.Client.PostAsync($"/api/playlists/{code}/redraw", null, Ct);

    private async Task<HashSet<long>> TracksOfAsync(string code)
    {
        using var scope = _game.Api.Services.CreateScope();
        return (await scope.ServiceProvider.GetRequiredService<IChallengeStore>().FindByCodeAsync(code, Ct))!.Tracks.Select(t => t.DeezerTrackId).ToHashSet();
    }

    [Fact]
    public async Task Redraw_TireD_AbordLesMorceauxJamaisVus_PuisReboucleSansRienDire()
    {
        _deezer.Reading = ScriptedPlaylistSource.Found("Petite", 12);
        var alice = await NewTesterAsync("Alice");
        var first = (await (await CreateAsync(alice)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;

        // L'horloge de l'hôte de test est figée : sans elle, les trois défis auraient la même date et rien ne dirait lequel est le moins récent.
        _game.Time.Advance(TimeSpan.FromMinutes(1));
        var second = await RedrawAsync(alice, first.Code);
        var secondBody = (await second.Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;
        _game.Time.Advance(TimeSpan.FromMinutes(1));
        var third = (await (await RedrawAsync(alice, first.Code)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;

        Assert.Equal(HttpStatusCode.OK, second.StatusCode);
        Assert.NotEqual(first.Code, secondBody.Code);
        var one = await TracksOfAsync(first.Code);
        var two = await TracksOfAsync(secondBody.Code);
        var three = await TracksOfAsync(third.Code);
        // Deux tirages sans doublon, le troisième prend d'abord les 2 jamais tirés puis reboucle sur les moins récents (le premier défi).
        Assert.Empty(one.Intersect(two));
        Assert.Equal(12, one.Union(two).Union(three).Count());
        Assert.Equal((10, 12), (secondBody.SeenTracks, secondBody.PlayableTracks));
        Assert.Equal(12, third.SeenTracks);
        Assert.Equal(2, three.Except(one).Except(two).Count());
        Assert.Equal(3, three.Intersect(one).Count());
    }

    [Fact]
    public async Task Redraw_LaReponseEtLaLimite_ComptentCommeUneCreation()
    {
        await _game.DisposeAsync();
        _game = await NewGameAsync(new Dictionary<string, string> { ["Playlists:MaxChallengesPerPlayer"] = "2" });
        _deezer.Reading = ScriptedPlaylistSource.Found("Ma playlist", 20);
        var alice = await NewTesterAsync("Alice");
        var first = (await (await CreateAsync(alice)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;
        Assert.Equal(HttpStatusCode.OK, (await RedrawAsync(alice, first.Code)).StatusCode);
        var reads = _deezer.Reads;

        var third = await RedrawAsync(alice, first.Code);

        Assert.Equal(HttpStatusCode.Conflict, third.StatusCode);
        Assert.Equal(PlaylistsErrorCodes.LimitReached, await CodeOfAsync(third));
        Assert.Equal(reads, _deezer.Reads);
    }

    [Fact]
    public async Task Redraw_UnDefiQuiNEstPasAuJoueur_OuInconnu_404MemeReponse_SansLireDeezer()
    {
        _deezer.Reading = ScriptedPlaylistSource.Found("Ma playlist", 20);
        var alice = await NewTesterAsync("Alice");
        var bob = await NewTesterAsync("Bob");
        var created = (await (await CreateAsync(alice)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;
        var reads = _deezer.Reads;

        var others = await RedrawAsync(bob, created.Code);
        var unknown = await RedrawAsync(bob, "ZZZZZZZZ");
        var malformed = await RedrawAsync(bob, "abc");

        foreach (var response in new[] { others, unknown, malformed })
        {
            Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
            Assert.Equal(PlaylistsErrorCodes.ChallengeNotFound, await CodeOfAsync(response));
        }

        Assert.Equal(reads, _deezer.Reads);
        Assert.Equal(1L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_challenges"));
    }

    [Fact]
    public async Task Redraw_SansLeDroitTesteur_403_EtSansCookie_401()
    {
        _deezer.Reading = ScriptedPlaylistSource.Found("Ma playlist", 20);
        var alice = await NewTesterAsync("Alice");
        var created = (await (await CreateAsync(alice)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;
        await _game.Api.ExecuteAsync($"DELETE FROM players.account_permissions WHERE player_id = '{alice.Id}'");

        Assert.Equal(HttpStatusCode.Unauthorized, (await _game.Api.CreateClient().PostAsync($"/api/playlists/{created.Code}/redraw", null, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await RedrawAsync(alice, created.Code)).StatusCode);
    }

    [Fact]
    public async Task Redraw_DeezerEnPanne_503_EtNeCreeRien()
    {
        _deezer.Reading = ScriptedPlaylistSource.Found("Ma playlist", 20);
        var alice = await NewTesterAsync("Alice");
        var created = (await (await CreateAsync(alice)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;
        _deezer.Reading = new PlaylistReading.Unavailable();

        var response = await RedrawAsync(alice, created.Code);

        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        Assert.Equal(PlaylistsErrorCodes.DeezerUnavailable, await CodeOfAsync(response));
        Assert.Equal(1L, await _game.Api.ScalarAsync<long>("SELECT count(*) FROM playlists.playlist_challenges"));
    }

    private static async Task<string?> CodeOfAsync(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<ProblemDetails>(Ct))!.Extensions["code"]?.ToString();

    private static CancellationToken Ct => TestContext.Current.CancellationToken;
}
