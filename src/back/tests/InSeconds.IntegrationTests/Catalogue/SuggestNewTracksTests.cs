using System.Net;
using System.Net.Http.Json;
using System.Text;
using InSeconds.Api.Modules.Catalogue.Application;
using Microsoft.Extensions.DependencyInjection;
using Wolverine;

namespace InSeconds.IntegrationTests.Catalogue;

/// <summary>
/// Le passage de suggestion (<c>SuggestNewTracks</c>) : elle lit des playlists Deezer et dépose dans le sas les morceaux qui ne sont pas déjà connus, dans la
/// limite des plafonds. Le faux Deezer répond à <c>/playlist/777/tracks</c> par la liste que chaque test pose.
/// </summary>
public class SuggestNewTracksTests(PostgresFixture postgres)
{
    private const string Preview = "http://localhost/p.mp3";

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private static string Item(long id, string artist, string title, int rank, string? preview = Preview) =>
        $$$"""{"id":{{{id}}},"title":"{{{title}}}","preview":"{{{preview}}}","rank":{{{rank}}},"artist":{"name":"{{{artist}}}"},"album":{"id":1}}""";

    private async Task<CatalogueApi> CreateAsync(bool enabled, params (string Key, string Value)[] more)
    {
        var settings = new Dictionary<string, string>();
        if (enabled)
            settings["Catalogue:Suggestions:Enabled"] = "true";
        foreach (var (key, value) in more)
            settings[key] = value;
        var app = CatalogueApi.Create(await postgres.CreateDatabaseAsync(), settings);
        _ = app.Api.Server;
        // La migration suit « Top Hits 2015 » : ces tests lisent la playlist 777 du faux Deezer à la place.
        await app.Api.ExecuteAsync(
            "DELETE FROM catalogue.followed_playlists; " +
            "INSERT INTO catalogue.followed_playlists (deezer_playlist_id, title, track_count, added_at) VALUES (777, 'Test', 10, now())");
        return app;
    }

    // Comme Deezer, la page demandée (limit, index) : sans cela un test ne verrait pas qu'une lecture se limite aux premiers titres.
    private static void ServePlaylist(CatalogueApi app, params string[] items) =>
        app.Deezer.Intercept = (request, _) =>
        {
            if (request.RequestUri!.AbsolutePath != "/playlist/777/tracks")
                return Task.FromResult<HttpResponseMessage?>(null);
            var query = System.Web.HttpUtility.ParseQueryString(request.RequestUri.Query);
            var limit = int.TryParse(query["limit"], out var l) ? l : items.Length;
            var index = int.TryParse(query["index"], out var i) ? i : 0;
            var page = items.Skip(index).Take(limit);
            return Task.FromResult<HttpResponseMessage?>(new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent($$"""{"data":[{{string.Join(",", page)}}],"total":{{items.Length}}}""", Encoding.UTF8, "application/json"),
            });
        };

    private static async Task<Dictionary<string, int>> RunAsync(CatalogueApi app)
    {
        await using var scope = app.Api.Services.CreateAsyncScope();
        var result = await scope.ServiceProvider.GetRequiredService<IMessageBus>().InvokeAsync<SuggestionRunResult>(new SuggestNewTracks(), Ct);
        return result.ToReport();
    }

    private static Task<long> SuggestedAsync(CatalogueApi app) =>
        app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.candidates WHERE source = 1");

    [Fact]
    public async Task InterrupteurFerme_NeLitRienEtNeDeposeRien()
    {
        await using var app = await CreateAsync(enabled: false);
        ServePlaylist(app, Item(101, "Art A", "Song One", 900_000));

        var report = await RunAsync(app);

        Assert.Equal(0, report["enabled"]);
        Assert.Equal(0, await app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.candidates"));
        Assert.DoesNotContain(app.Deezer.Requests, r => r.StartsWith("/playlist/", StringComparison.Ordinal));
    }

    [Fact]
    public async Task EtatDuCatalogue_GardeLeDernierPassage_EtRienAvantLePremier()
    {
        await using var app = await CreateAsync(enabled: true);
        ServePlaylist(app, Item(101, "Art A", "Song One", 900_000), Item(102, "Art B", "Song Two", 800_000));

        var before = await app.Admin().GetFromJsonAsync<CatalogueHealthResponse>("/api/admin/catalogue/health", Ct);
        Assert.Null(before!.LastSuggestion);

        var report = await RunAsync(app);

        var after = await app.Admin().GetFromJsonAsync<CatalogueHealthResponse>("/api/admin/catalogue/health", Ct);
        Assert.NotNull(after!.LastSuggestion);
        Assert.Equal(report["added"], after.LastSuggestion.Added);
        Assert.Equal(report["seen"], after.LastSuggestion.Seen);
        Assert.False(after.LastSuggestion.SasFull);
    }

    [Fact]
    public async Task Ouvert_DeposeLesMorceauxNeufs_EtEcarteLesAutres()
    {
        await using var app = await CreateAsync(enabled: true, ("Catalogue:Suggestions:MinRank", "100000"));
        await app.AddAsync(106);
        var pool = await app.AddAsync(110);
        ServePlaylist(app,
            Item(101, "Art A", "Song One", 900_000),
            Item(102, "Art A", "Song One (Remastered 2011)", 800_000),
            Item(103, "Art B", "Song Two", 700_000, preview: ""),
            Item(104, "Art C", "Song Three", 50_000),
            Item(105, "Art D", "Song Four", 600_000),
            Item(106, "Art E", "Song Five", 600_000),
            Item(111, "E2E Artist", $"{pool.Title} - Live", 600_000),
            Item(105, "Art D", "Song Four", 600_000));

        var report = await RunAsync(app);

        Assert.Equal(1, report["enabled"]);
        Assert.Equal(1, report["listsRead"]);
        Assert.Equal(7, report["seen"]);
        Assert.Equal(2, report["added"]);
        Assert.Equal(1, report["known"]);
        Assert.Equal(1, report["noPreview"]);
        Assert.Equal(1, report["belowRank"]);
        Assert.Equal(2, report["otherVersion"]);
        Assert.Equal(2L, await SuggestedAsync(app));
        Assert.Equal(1L, await app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.candidates WHERE source = 1 AND deezer_track_id = 101"));
        Assert.Equal(1L, await app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.candidates WHERE source = 1 AND deezer_track_id = 105"));
    }

    [Fact]
    public async Task UnePlaylistSuivie_EstLueEnEntier_PasSeulementLesPremiersTitres()
    {
        // Les titres du début sont déjà connus : sans lecture complète, chaque passage ne verrait qu'eux et ne déposerait jamais rien.
        await using var app = await CreateAsync(enabled: true, ("Catalogue:Suggestions:PerListFetch", "2"));
        await app.AddAsync(101);
        await app.AddAsync(102);
        ServePlaylist(app,
            Item(101, "Art A", "Song One", 900_000),
            Item(102, "Art B", "Song Two", 800_000),
            Item(201, "Art C", "Song Three", 700_000));

        var report = await RunAsync(app);

        Assert.Equal(3, report["seen"]);
        Assert.Equal(1, report["added"]);
        Assert.Equal(1L, await app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.candidates WHERE source = 1 AND deezer_track_id = 201"));
    }

    [Fact]
    public async Task LeCandidat_GardeDansCombienDePlaylistsSuiviesIlFigure()
    {
        await using var app = await CreateAsync(enabled: true);
        await app.Api.ExecuteAsync("INSERT INTO catalogue.followed_playlists (deezer_playlist_id, title, track_count, added_at) VALUES (778, 'Seconde', 10, now())");
        static HttpResponseMessage Playlist(params string[] items) => new(HttpStatusCode.OK)
        {
            Content = new StringContent($$"""{"data":[{{string.Join(",", items)}}]}""", Encoding.UTF8, "application/json"),
        };
        app.Deezer.Intercept = (request, _) => Task.FromResult<HttpResponseMessage?>(request.RequestUri!.AbsolutePath switch
        {
            "/playlist/777/tracks" => Playlist(Item(101, "Art A", "Song One", 900_000), Item(105, "Art D", "Song Four", 600_000), Item(105, "Art D", "Song Four", 600_000)),
            "/playlist/778/tracks" => Playlist(Item(101, "Art A", "Song One", 900_000)),
            _ => null,
        });

        await RunAsync(app);

        // 101 est dans les deux playlists, 105 dans une seule (même deux fois dans sa liste : une playlist ne compte qu'une fois).
        Assert.Equal(2, await app.Api.ScalarAsync<int>("SELECT playlist_count FROM catalogue.candidates WHERE deezer_track_id = 101"));
        Assert.Equal(1, await app.Api.ScalarAsync<int>("SELECT playlist_count FROM catalogue.candidates WHERE deezer_track_id = 105"));
    }

    [Fact]
    public async Task LePassage_NoteSurChaquePlaylistCeQuIlEnADepose()
    {
        await using var app = await CreateAsync(enabled: true);
        ServePlaylist(app, Item(101, "Art A", "Song One", 900_000), Item(105, "Art D", "Song Four", 600_000));

        await RunAsync(app);

        Assert.Equal(2, await app.Api.ScalarAsync<int>("SELECT last_added FROM catalogue.followed_playlists WHERE deezer_playlist_id = 777"));
        Assert.Equal(1L, await app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.followed_playlists WHERE last_read_at IS NOT NULL"));
    }

    [Fact]
    public async Task UnePlaylistSansReponse_GardeSonDernierPassage()
    {
        await using var app = await CreateAsync(enabled: true);
        await app.Api.ExecuteAsync(
            "INSERT INTO catalogue.followed_playlists (deezer_playlist_id, title, track_count, added_at, last_read_at, last_added) " +
            "VALUES (778, 'Muette', 10, now(), '2026-11-24T09:00:00Z', 5)");
        ServePlaylist(app, Item(101, "Art A", "Song One", 900_000));

        var report = await RunAsync(app);

        Assert.Equal(1, report["listsRead"]);
        Assert.Equal(1, report["listsFailed"]);
        Assert.Equal(5, await app.Api.ScalarAsync<int>("SELECT last_added FROM catalogue.followed_playlists WHERE deezer_playlist_id = 778"));
        Assert.Equal(1, await app.Api.ScalarAsync<int>("SELECT last_added FROM catalogue.followed_playlists WHERE deezer_playlist_id = 777"));
    }

    [Fact]
    public async Task UnSecondPassage_NeRedeposeRien_EtUnEcarteNeRevientJamais()
    {
        await using var app = await CreateAsync(enabled: true);
        ServePlaylist(app, Item(101, "Art A", "Song One", 900_000), Item(105, "Art D", "Song Four", 600_000));
        await RunAsync(app);
        await app.Api.ExecuteAsync("UPDATE catalogue.candidates SET dismissed_at = now() WHERE deezer_track_id = 101");

        var report = await RunAsync(app);

        Assert.Equal(0, report["added"]);
        Assert.Equal(2, report["known"]);
        Assert.Equal(2L, await SuggestedAsync(app));
    }

    [Fact]
    public async Task PlafondParPassage_GardeLesPlusPopulaires()
    {
        await using var app = await CreateAsync(enabled: true, ("Catalogue:Suggestions:PerRun", "2"));
        ServePlaylist(app,
            Item(101, "Art A", "One", 100_000), Item(102, "Art B", "Two", 900_000), Item(103, "Art C", "Three", 500_000), Item(104, "Art D", "Four", 800_000));

        var report = await RunAsync(app);

        Assert.Equal(2, report["added"]);
        Assert.Equal(1L, await app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.candidates WHERE deezer_track_id = 102"));
        Assert.Equal(1L, await app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.candidates WHERE deezer_track_id = 104"));
    }

    [Fact]
    public async Task SasPlein_NeLitRienChezDeezer()
    {
        await using var app = await CreateAsync(enabled: true, ("Catalogue:Contributions:MaxSasToTreat", "1"));
        await app.Api.ExecuteAsync(
            "INSERT INTO catalogue.candidates (id, deezer_track_id, status, preview_status, created_at) VALUES (nextval('catalogue.candidates_hilo'), 5, 0, 0, now())");
        ServePlaylist(app, Item(101, "Art A", "Song One", 900_000));

        var report = await RunAsync(app);

        Assert.Equal(1, report["sasFull"]);
        Assert.Equal(0, report["added"]);
        Assert.DoesNotContain(app.Deezer.Requests, r => r.StartsWith("/playlist/", StringComparison.Ordinal));
    }

    [Fact]
    public async Task Piege16_DeezerIndisponible_RienDeposeEtAucuneListeLue()
    {
        await using var app = await CreateAsync(enabled: true);
        app.Deezer.Intercept = (request, _) => Task.FromResult<HttpResponseMessage?>(
            request.RequestUri!.AbsolutePath.StartsWith("/playlist/", StringComparison.Ordinal)
                ? new HttpResponseMessage(HttpStatusCode.OK)
                {
                    Content = new StringContent("""{"error":{"type":"Exception","message":"Quota limit exceeded","code":4}}""", Encoding.UTF8, "application/json"),
                }
                : null);

        var report = await RunAsync(app);

        Assert.Equal(0, report["listsRead"]);

        Assert.Equal(0L, await app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.candidates"));
    }

    [Theory]
    [InlineData("Artiste", "Titre (Radio Edit)", "Artiste", "Titre")]
    [InlineData("Artiste", "Titre - Remastered 2011", "ARTISTE", "titre")]
    [InlineData("Beyoncé", "Halo", "Beyonce", "Halo!")]
    public void CleDeNom_ReconnaitUneAutreVersion(string artistA, string titleA, string artistB, string titleB) =>
        Assert.Equal(TrackNameKey.Of(artistA, titleA), TrackNameKey.Of(artistB, titleB));

    [Fact]
    public void CleDeNom_DistingueDeuxMorceaux() =>
        Assert.NotEqual(TrackNameKey.Of("Artiste", "Un"), TrackNameKey.Of("Artiste", "Deux"));
}
