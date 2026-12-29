using System.Collections.Concurrent;
using System.Net;
using System.Text;
using System.Text.Json;
using InSeconds.Api.Testing.E2E;
using InSeconds.Deezer;

namespace InSeconds.Api.Testing.Deezer;

/// <summary>
/// L'état du faux Deezer, partagé par ses requêtes : ce qu'on lui a demandé, et un comportement que le test
/// peut imposer (<see cref="Intercept"/>). Vidé par <c>POST /api/e2e/reset</c>.
/// </summary>
public sealed class FakeDeezerState
{
    private readonly ConcurrentQueue<string> _requests = new();

    /// <summary>Chemin et requête de chaque appel reçu (<c>/track/123</c>, <c>/search?q=…</c>), dans l'ordre.</summary>
    public IReadOnlyCollection<string> Requests => _requests;

    /// <summary>
    /// Répond à la place du comportement par défaut ; une réponse <c>null</c> laisse le comportement par défaut.
    /// Permet à un test de simuler un quota, une panne ou une réponse lente.
    /// </summary>
    public Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage?>>? Intercept { get; set; }

    internal void Record(HttpRequestMessage request) =>
        _requests.Enqueue(request.RequestUri?.PathAndQuery ?? string.Empty);

    public void Reset()
    {
        _requests.Clear();
        Intercept = null;
    }
}

/// <summary>
/// Le faux Deezer de l'hôte de test (S9 : jamais dans l'image de prod) : le vrai client Deezer et son cache
/// tournent sur ce transport truqué. Conventions :
/// <list type="bullet">
/// <item><description>un morceau d'identifiant ≥ <see cref="NoPreviewFrom"/> n'a pas d'extrait ;</description></item>
/// <item><description>l'extrait (<c>/test-audio.mp3</c>, le fichier que le front de test sert aussi au navigateur) est un MP3 synthétique de 6 s : 2 s de basse
/// forte, 2 s d'aigu faible, 2 s de silence ;</description></item>
/// <item><description>un identifiant ≥ <see cref="NotFoundFrom"/> (et en dessous) : Deezer ne le connaît pas (erreur 800 en HTTP 200) ;</description></item>
/// <item><description>un identifiant ≥ <see cref="QuotaFrom"/> (et en dessous) : quota dépassé (erreur 4 en HTTP 200, piège 16) ;</description></item>
/// <item><description>l'album d'un morceau est <see cref="AlbumIdOf"/> et ses genres (<c>/album/{id}</c>) se déduisent de son identifiant
/// (<see cref="GenresOf"/>) : aucun, Pop, Rap/Hip Hop et Dance, ou Rock ; les erreurs d'un album se simulent par <see cref="FakeDeezerState.Intercept"/> ;</description></item>
/// <item><description>un artiste (<c>/artist/{id}</c>) a <see cref="FansOf"/> fans ; un identifiant ≥ <see cref="NotFoundFrom"/> est inconnu (800) et ≥ <see cref="QuotaFrom"/>
/// dépasse le quota (4), comme pour un morceau ;</description></item>
/// <item><description>la playlist <see cref="KnownPlaylistId"/> (<c>/playlist/{id}</c> et <c>/playlist/{id}/tracks</c>) a <see cref="PlaylistTrackCount"/> morceaux, d'identifiants
/// <see cref="PlaylistFirstTrackId"/> et suivants (leur extrait se lit par <c>/track/{id}</c>, comme tout morceau) ; un identifiant ≥ <see cref="NotFoundFrom"/>
/// est inconnu (800) et ≥ <see cref="QuotaFrom"/> dépasse le quota (4), toute autre playlist répond 404 ;</description></item>
/// <item><description>la recherche répond un seul morceau, pour une requête contenant <c>maison-test</c> six morceaux de la fausse playlist, ou, pour une requête contenant <c>dedup-test</c>,
/// trois variantes parenthésées du même morceau et un morceau distinct.</description></item>
/// </list>
/// </summary>
public sealed partial class FakeDeezerHandler(FakeDeezerState state) : HttpMessageHandler
{
    public const long QuotaFrom = 7_000_000_000L;
    public const long NotFoundFrom = 8_000_000_000L;
    public const long NoPreviewFrom = 9_000_000_000L;

    /// <summary>Les morceaux d'une fausse playlist : leurs identifiants vont de <see cref="PlaylistFirstTrackId"/> à ce premier plus ce nombre moins un.</summary>
    public const int PlaylistTrackCount = 12;

    public const long PlaylistFirstTrackId = 5001;

    /// <summary>Les morceaux « E2E Track 50xx » que la recherche retrouve par leur nom : ceux de la fausse playlist et les suivants, pour la fausse playlist Spotify (qui en a besoin d'assez pour ne pas être « petite »).</summary>
    public const int NamedTrackCount = 20;

    /// <summary>La seule playlist que le faux Deezer connaît : toute autre (hors les seuils de quota et d'inconnu) répond 404, comme avant.</summary>
    public const long KnownPlaylistId = 424242;

    // Port du front (E2E_FRONT_PORT) : l'extrait est le fichier audio de test servi par le front.
    private static readonly string PreviewUrl =
        $"http://localhost:{Environment.GetEnvironmentVariable("E2E_FRONT_PORT") ?? "5176"}/test-audio.mp3";

    private static readonly byte[] PlaylistImage =
        Convert.FromBase64String("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==");

    private static class SyntheticPreview
    {
        public static readonly byte[] Value = Load();

        private static byte[] Load()
        {
            using var stream = typeof(FakeDeezerHandler).Assembly.GetManifestResourceStream("synthetic.mp3")
                ?? throw new InvalidOperationException("Le MP3 synthétique du faux Deezer est absent de l'assembly.");
            using var buffer = new MemoryStream();
            stream.CopyTo(buffer);
            return buffer.ToArray();
        }
    }

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        state.Record(request);

        if (state.Intercept is { } intercept && await intercept(request, cancellationToken) is { } custom)
            return custom;

        var path = request.RequestUri?.AbsolutePath ?? "";

        // Le fichier d'extrait que PreviewUrl désigne : un MP3 synthétique (jamais d'audio de Deezer), lu par le calcul de la forme.
        if (path.Equals("/test-audio.mp3", StringComparison.OrdinalIgnoreCase))
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(SyntheticPreview.Value) { Headers = { { "Content-Type", "audio/mpeg" } } } };

        // L'image d'une playlist : un pixel (jamais une image de Deezer).
        if (path.StartsWith("/images/playlist/", StringComparison.OrdinalIgnoreCase))
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(PlaylistImage) { Headers = { { "Content-Type", "image/png" } } } };

        if (path.StartsWith("/track/", StringComparison.OrdinalIgnoreCase) && long.TryParse(path["/track/".Length..], out var id))
            return TrackResponse(id);

        if (path.StartsWith("/album/", StringComparison.OrdinalIgnoreCase) && long.TryParse(path["/album/".Length..], out var albumId))
            return Json(AlbumJson(albumId));

        if (path.StartsWith("/artist/", StringComparison.OrdinalIgnoreCase) && long.TryParse(path["/artist/".Length..], out var artistId))
            return Json(ArtistJson(artistId));

        if (path.StartsWith("/playlist/", StringComparison.OrdinalIgnoreCase))
            return PlaylistResponse(path["/playlist/".Length..]);

        if (path.StartsWith("/search", StringComparison.OrdinalIgnoreCase))
        {
            var query = Uri.UnescapeDataString(request.RequestUri!.Query.Replace('+', ' '));
            if (query.Contains("maison-test", StringComparison.OrdinalIgnoreCase))
                return Json(HandMadeSearch);
            // Une playlist Spotify du faux Spotify nomme « E2E Track 50xx » : la recherche rend ce morceau, comme le vrai Deezer rend le morceau cherché.
            if (PlaylistTrackInQuery().Match(query) is { Success: true } named && long.Parse(named.Groups["id"].Value) is var namedId
                && namedId >= PlaylistFirstTrackId && namedId < PlaylistFirstTrackId + NamedTrackCount)
                return Json($$"""
                    { "data": [ { "id": {{namedId}}, "title": "E2E Track {{namedId}}", "preview": "{{PreviewUrl}}", "rank": {{500_000 + namedId % 1000}},
                      "artist": { "id": 1, "name": "E2E Artist" }, "album": { "id": {{AlbumIdOf(namedId)}}, "cover_medium": null } } ] }
                    """);
            return Json(query.Contains("dedup-test", StringComparison.OrdinalIgnoreCase) ? DedupSearch : DefaultSearchWith(query));
        }

        return new HttpResponseMessage(HttpStatusCode.NotFound);
    }

    /// <summary>Une playlist (<c>{id}</c>) ou ses morceaux (<c>{id}/tracks</c>) : douze morceaux, un titre, une image d'un serveur d'images de Deezer.</summary>
    private static HttpResponseMessage PlaylistResponse(string rest)
    {
        var parts = rest.Split('/');
        if (!long.TryParse(parts[0], out var id))
            return new HttpResponseMessage(HttpStatusCode.NotFound);
        if (id >= QuotaFrom && id < NotFoundFrom)
            return Json("""{"error":{"type":"Exception","message":"Quota limit exceeded","code":4}}""");
        if (id >= NotFoundFrom)
            return Json("""{"error":{"type":"DataException","message":"no data","code":800}}""");
        if (id != KnownPlaylistId)
            return new HttpResponseMessage(HttpStatusCode.NotFound);

        if (parts.Length == 1)
        {
            return Json($$"""
                { "id": {{id}}, "title": "Road trip E2E", "nb_tracks": {{PlaylistTrackCount}},
                  "picture_medium": "https://cdn-images.dzcdn.net/images/playlist/e2eplaylist{{id}}/250x250-000000-80-0-0.jpg" }
                """);
        }

        var tracks = Enumerable.Range(0, PlaylistTrackCount).Select(i => PlaylistFirstTrackId + i).Select(trackId => $$"""
            { "id": {{trackId}}, "title": "E2E Track {{trackId}}", "preview": "{{PreviewUrl}}", "rank": {{500_000 + trackId % 1000}},
              "artist": { "id": 1, "name": "E2E Artist" }, "album": { "id": {{AlbumIdOf(trackId)}}, "cover_medium": null } }
            """);
        return Json($$"""{ "data": [ {{string.Join(",\n", tracks)}} ] }""");
    }

    private static HttpResponseMessage TrackResponse(long id)
    {
        if (id >= NoPreviewFrom)
            return Json(TrackJson(id, preview: ""));
        if (id >= NotFoundFrom)
            return Json("""{"error":{"type":"DataException","message":"no data","code":800}}""");
        if (id >= QuotaFrom)
            return Json("""{"error":{"type":"Exception","message":"Quota limit exceeded","code":4}}""");
        return Json(TrackJson(id, PreviewUrl));
    }

    /// <summary>Les fans du faux artiste, déduits de son identifiant (le faux morceau a l'artiste 1 : 1 200 001 fans).</summary>
    public static int FansOf(long artistId) => 1_200_000 + (int)(artistId % 1000);

    private static string ArtistJson(long artistId)
    {
        if (artistId >= NotFoundFrom)
            return """{"error":{"type":"DataException","message":"no data","code":800}}""";
        if (artistId >= QuotaFrom)
            return """{"error":{"type":"Exception","message":"Quota limit exceeded","code":4}}""";
        return $$"""{ "id": {{artistId}}, "name": "E2E Artist", "nb_fan": {{FansOf(artistId)}} }""";
    }

    /// <summary>L'album du faux morceau : dix albums se partagent les morceaux, de 1 à 10.</summary>
    public static long AlbumIdOf(long trackId) => trackId % 10 + 1;

    /// <summary>
    /// Les genres du faux album, déduits de son identifiant : un multiple de 4 n'en a aucun, 1 modulo 4 est « Pop », 2 modulo 4 est
    /// « Rap/Hip Hop » et « Dance », 3 modulo 4 est « Rock ».
    /// </summary>
    public static IReadOnlyList<(long Id, string Name)> GenresOf(long albumId) => (albumId % 4) switch
    {
        1 => [(132, "Pop")],
        2 => [(116, "Rap/Hip Hop"), (113, "Dance")],
        3 => [(152, "Rock")],
        _ => [],
    };

    private static string AlbumJson(long albumId)
    {
        if (albumId >= NotFoundFrom)
            return """{"error":{"type":"DataException","message":"no data","code":800}}""";
        if (albumId >= QuotaFrom)
            return """{"error":{"type":"Exception","message":"Quota limit exceeded","code":4}}""";

        var genres = string.Join(",", GenresOf(albumId).Select(g => $$"""{ "id": {{g.Id}}, "name": "{{g.Name}}", "type": "genre" }"""));
        return $$"""{ "id": {{albumId}}, "title": "E2E Album {{albumId}}", "genres": { "data": [ {{genres}} ] } }""";
    }

    /// <summary>La durée du faux morceau, déduite de son identifiant (de 180 à 279 secondes).</summary>
    public static int DurationOf(long trackId) => 180 + (int)(trackId % 100);

    private static string TrackJson(long id, string preview) => $$"""
        {
          "id": {{id}},
          "title": "E2E Track {{id}}",
          "preview": "{{preview}}",
          "rank": {{500_000 + id % 1000}},
          "duration": {{DurationOf(id)}},
          "artist": { "id": 1, "name": "E2E Artist" },
          "album": { "id": {{AlbumIdOf(id)}}, "cover_medium": "https://cdn-images.dzcdn.net/images/cover/e2ecover{{id}}/250x250-000000-80-0-0.jpg" },
          "release_date": "2015-06-01"
        }
        """;

    // Plusieurs variantes parenthésées du même morceau et un morceau distinct, pour le nettoyage et la
    // déduplication de la recherche publique.
    private static readonly string DedupSearch = $$"""
        { "data": [
          { "id": 1, "title": "E2E Track (Remastered 2011)", "preview": "{{PreviewUrl}}", "rank": 400000,
            "artist": { "id": 1, "name": "E2E Artist" }, "album": { "id": 1, "cover_medium": null } },
          { "id": 2, "title": "E2E Track (Live)", "preview": "{{PreviewUrl}}", "rank": 300000,
            "artist": { "id": 1, "name": "E2E Artist" }, "album": { "id": 1, "cover_medium": null } },
          { "id": 3, "title": "E2E Track", "preview": "{{PreviewUrl}}", "rank": 200000,
            "artist": { "id": 1, "name": "E2E Artist" }, "album": { "id": 1, "cover_medium": null } },
          { "id": 4, "title": "Another Track", "preview": "{{PreviewUrl}}", "rank": 100000,
            "artist": { "id": 2, "name": "Other Artist" }, "album": { "id": 1, "cover_medium": null } }
        ]}
        """;

    /// <summary>La recherche d'une playlist faite à la main (<c>maison-test</c>) : six morceaux de la fausse playlist, dont l'extrait se lit par <c>/track/{id}</c>.</summary>
    private static readonly string HandMadeSearch = $$"""
        { "data": [ {{string.Join(",\n", Enumerable.Range(0, 6).Select(i => PlaylistFirstTrackId + i).Select(trackId => $$"""
            { "id": {{trackId}}, "title": "E2E Track {{trackId}}", "preview": "{{PreviewUrl}}", "rank": {{500_000 + trackId % 1000}},
              "artist": { "id": 1, "name": "E2E Artist" }, "album": { "id": {{AlbumIdOf(trackId)}}, "cover_medium": null } }
            """))}} ] }
        """;

    private static readonly string DefaultSearch = $$"""
        { "data": [
          { "id": 1, "title": "E2E Track", "preview": "{{PreviewUrl}}", "rank": 400000,
            "artist": { "id": 1, "name": "E2E Artist" },
            "album": { "id": 1, "cover_medium": null } }
        ]}
        """;

    /// <summary>
    /// La recherche par défaut, plus les morceaux du pool de test dont l'artiste et le titre sont dans la requête (comme le vrai Deezer, qui rend le
    /// morceau cherché avec son identifiant) : l'écoute d'un morceau du pool ne reprend que le résultat de même identifiant.
    /// </summary>
    private static string DefaultSearchWith(string query)
    {
        var known = CatalogueSeed.Tracks
            .Where(t => t.DeezerTrackId < NoPreviewFrom
                && query.Contains(t.Artist, StringComparison.OrdinalIgnoreCase) && query.Contains(t.Title, StringComparison.OrdinalIgnoreCase))
            .Select(t => $$"""
                { "id": {{t.DeezerTrackId}}, "title": {{JsonSerializer.Serialize(t.Title)}}, "preview": "{{PreviewUrl}}", "rank": 400000,
                  "artist": { "id": 1, "name": {{JsonSerializer.Serialize(t.Artist)}} }, "album": { "id": {{AlbumIdOf(t.DeezerTrackId)}}, "cover_medium": null } }
                """)
            .ToList();
        if (known.Count == 0)
            return DefaultSearch;

        var body = DefaultSearch.TrimEnd();
        var close = body.LastIndexOf(']');
        return body[..close].TrimEnd() + ",\n" + string.Join(",\n", known) + "\n" + body[close..];
    }

    [System.Text.RegularExpressions.GeneratedRegex(@"E2E Track (?<id>\d{4})")]
    private static partial System.Text.RegularExpressions.Regex PlaylistTrackInQuery();

    private static HttpResponseMessage Json(string json) =>
        new(HttpStatusCode.OK) { Content = new StringContent(json, Encoding.UTF8, "application/json") };
}

public static class FakeDeezerServiceCollectionExtensions
{
    /// <summary>Remplace le transport HTTP du client Deezer par <see cref="FakeDeezerHandler"/>.</summary>
    public static IServiceCollection AddFakeDeezer(this IServiceCollection services)
    {
        services.AddSingleton<FakeDeezerState>();
        services.ReplaceDeezerHttpHandler(sp => new FakeDeezerHandler(sp.GetRequiredService<FakeDeezerState>()));
        return services;
    }
}
