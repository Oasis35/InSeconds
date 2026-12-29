using System.Net;
using System.Text;
using InSeconds.Deezer;
using InSeconds.UnitTests.Support;

namespace InSeconds.UnitTests.Deezer;

/// <summary>Le client Deezer : ses sept ports, ses erreurs renvoyées en HTTP 200 (piège 16) et le téléchargement d'extrait (piège 50).</summary>
public class DeezerClientTests
{
    private const string Quota = """{"error":{"type":"Exception","message":"Quota limit exceeded","code":4}}""";
    private const string Busy = """{"error":{"type":"Exception","message":"Service busy","code":700}}""";
    private const string NoData = """{"error":{"type":"DataException","message":"no data","code":800}}""";

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    // ---------- Extrait (IPreviewProvider) ----------

    [Fact]
    public async Task Preview_Trouvee()
    {
        var lookup = await Create(Ok("""{"preview":"https://fake-preview.mp3"}""")).GetPreviewAsync(123, Ct);

        Assert.Equal(new PreviewLookup.Found("https://fake-preview.mp3"), lookup);
    }

    [Theory]
    [InlineData("""{"id":123,"title":"T","preview":"","artist":{"name":"A"}}""")]
    [InlineData("""{"id":123,"title":"T","artist":{"name":"A"}}""")]
    public async Task Preview_VideChezDeezer_Absente(string body) =>
        Assert.IsType<PreviewLookup.Missing>(await Create(Ok(body)).GetPreviewAsync(123, Ct));

    [Fact]
    public async Task Preview_ErreurNoData800_MorceauSupprime_Absente() =>
        Assert.IsType<PreviewLookup.Missing>(await Create(Ok(NoData)).GetPreviewAsync(123, Ct));

    [Theory]
    [InlineData(Quota)]
    [InlineData(Busy)]
    [InlineData("""{"error":{"type":"Exception","message":"?","code":9999}}""")]
    public async Task Preview_ErreurDeezerEnHttp200_Indisponible_PasAbsente(string body) =>
        Assert.IsType<PreviewLookup.Unavailable>(await Create(Ok(body)).GetPreviewAsync(123, Ct));

    [Fact]
    public async Task Morceau_LitLAlbum_OuRienSiLaReponseNEnDonnePas()
    {
        var withAlbum = await Create(Ok("""{"id":1,"title":"T","artist":{"name":"A"},"album":{"id":302127,"cover_medium":null}}""")).GetTrackAsync(1, Ct);
        var withoutAlbum = await Create(Ok("""{"id":2,"title":"T","artist":{"name":"A"},"album":{"cover_medium":null}}""")).GetTrackAsync(2, Ct);

        Assert.Equal(302127, Assert.IsType<TrackMetadataLookup.Found>(withAlbum).Track.AlbumId);
        Assert.Null(Assert.IsType<TrackMetadataLookup.Found>(withoutAlbum).Track.AlbumId);
    }

    // ---------- Listes (ITrackListSource) : playlists et palmarès ----------

    [Fact]
    public async Task Playlist_LitLesMorceaux_AvecRangEtExtrait_EtEcarteLesInexploitables()
    {
        var lookup = await Create(Ok("""
            {"data":[
              {"id":1,"title":"T1","preview":"https://p/1.mp3","rank":900,"artist":{"name":"A"},"album":{"id":7}},
              {"id":2,"title":"","preview":"","rank":1,"artist":{"name":"A"}},
              {"id":0,"title":"T3","artist":{"name":"A"}}
            ],"total":3}
            """)).GetPlaylistTracksAsync(42, 100, Ct);

        var track = Assert.Single(Assert.IsType<TrackListLookup.Found>(lookup).Tracks);
        Assert.Equal((1L, "A", "T1", 900, 7L), (track.DeezerTrackId, track.Artist, track.Title, track.Rank, track.AlbumId));
        Assert.Equal("https://p/1.mp3", track.PreviewUrl);
        Assert.Null(track.ReleaseYear);
    }

    private static string Page(int from, int count) =>
        "{\"data\":[" + string.Join(",", Enumerable.Range(from, count).Select(i =>
            "{\"id\":" + i + ",\"title\":\"T" + i + "\",\"preview\":\"https://p/" + i + ".mp3\",\"artist\":{\"name\":\"A\"}}")) + "]}";

    [Fact]
    public async Task Playlist_Longue_EstLueParPages_JusquAuBoutDeLaPlaylist()
    {
        var urls = new List<string>();
        var client = Create(new StubHttpHandler((request, _) =>
        {
            urls.Add(request.RequestUri!.PathAndQuery);
            var index = int.Parse(System.Web.HttpUtility.ParseQueryString(request.RequestUri.Query)["index"]!);
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(Page(index + 1, Math.Min(200, 450 - index)), Encoding.UTF8, "application/json"),
            });
        }));

        var found = Assert.IsType<TrackListLookup.Found>(await client.GetPlaylistTracksAsync(42, 1000, Ct));

        Assert.Equal(450, found.Tracks.Count);
        Assert.Equal(
            ["/playlist/42/tracks?limit=200&index=0", "/playlist/42/tracks?limit=200&index=200", "/playlist/42/tracks?limit=200&index=400"],
            urls);
    }

    [Fact]
    public async Task Playlist_DixMilleMorceaux_PlafonneAuMaximum_EtAuNombreDAppelsPrevu()
    {
        var calls = 0;
        var client = Create(new StubHttpHandler((request, _) =>
        {
            calls++;
            var index = int.Parse(System.Web.HttpUtility.ParseQueryString(request.RequestUri!.Query)["index"]!);
            var size = int.Parse(System.Web.HttpUtility.ParseQueryString(request.RequestUri.Query)["limit"]!);
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(Page(index + 1, size), Encoding.UTF8, "application/json"),
            });
        }));

        var found = Assert.IsType<TrackListLookup.Found>(await client.GetPlaylistTracksAsync(42, 100_000, Ct));

        Assert.Equal(DeezerClient.MaxPlaylistTracks, found.Tracks.Count);
        Assert.Equal(DeezerClient.MaxPlaylistPages, calls);
    }

    [Fact]
    public async Task Playlist_LignesInexploitables_NeDonnentJamaisUneLimiteNulleOuNegative()
    {
        var limits = new List<int>();
        var client = Create(new StubHttpHandler((request, _) =>
        {
            var query = System.Web.HttpUtility.ParseQueryString(request.RequestUri!.Query);
            var index = int.Parse(query["index"]!);
            var size = int.Parse(query["limit"]!);
            limits.Add(size);
            // Une ligne sans identifiant par page : la page est pleine en lignes brutes, mais les morceaux gardés restent sous la limite.
            var rows = Page(index + 1, size - 1)[..^2] + ",{\"id\":0,\"title\":\"X\",\"artist\":{\"name\":\"A\"}}]}";
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(rows, Encoding.UTF8, "application/json") });
        }));

        Assert.IsType<TrackListLookup.Found>(await client.GetPlaylistTracksAsync(42, 500, Ct));

        Assert.Equal([200, 200, 100], limits);
    }

    [Fact]
    public async Task Playlist_LimiteBasse_NeDemandeQueCeQuIlFaut()
    {
        var urls = new List<string>();
        var client = Create(new StubHttpHandler((request, _) =>
        {
            urls.Add(request.RequestUri!.PathAndQuery);
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(Page(1, 50), Encoding.UTF8, "application/json") });
        }));

        Assert.Equal(50, Assert.IsType<TrackListLookup.Found>(await client.GetPlaylistTracksAsync(42, 50, Ct)).Tracks.Count);
        Assert.Equal(["/playlist/42/tracks?limit=50&index=0"], urls);
    }

    [Fact]
    public async Task Piege16_Playlist_PageEnEchec_Indisponible_JamaisUneListePartielle()
    {
        var calls = 0;
        var client = Create(new StubHttpHandler((_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(++calls == 1 ? Page(1, 200) : Quota, Encoding.UTF8, "application/json"),
        })));

        Assert.IsType<TrackListLookup.Unavailable>(await client.GetPlaylistTracksAsync(42, 1000, Ct));
        Assert.Equal(2, calls);
    }

    [Fact]
    public async Task Playlist_Vide_EstTrouveeVide() =>
        Assert.Empty(Assert.IsType<TrackListLookup.Found>(await Create(Ok("""{"data":[],"total":0}""")).GetPlaylistTracksAsync(42, 100, Ct)).Tracks);

    [Fact]
    public async Task Playlist_Erreur800_Absente() =>
        Assert.IsType<TrackListLookup.NotFound>(await Create(Ok(NoData)).GetPlaylistTracksAsync(42, 100, Ct));

    [Theory]
    [InlineData(Quota)]
    [InlineData(Busy)]
    [InlineData("{}")]
    public async Task Piege16_Playlist_ErreurOuCorpsSansData_Indisponible(string body) =>
        Assert.IsType<TrackListLookup.Unavailable>(await Create(Ok(body)).GetPlaylistTracksAsync(42, 100, Ct));

    [Fact]
    public async Task InfoPlaylist_LitLeTitreEtLaTaille()
    {
        var lookup = await Create(Ok("""{"id":42,"title":"Top Hits 2015","nb_tracks":60}""")).GetPlaylistInfoAsync(42, Ct);

        Assert.Equal(new DeezerPlaylistInfo(42, "Top Hits 2015", 60), Assert.IsType<PlaylistInfoLookup.Found>(lookup).Playlist);
    }

    [Theory]
    [InlineData("https://cdn-images.dzcdn.net/images/playlist/abc/250x250-000000-80-0-0.jpg", "https://cdn-images.dzcdn.net/images/playlist/abc/250x250-000000-80-0-0.jpg")]
    [InlineData("http://cdn-images.dzcdn.net/images/playlist/abc/250x250.jpg", null)] // pas https
    [InlineData("https://api.deezer.com/playlist/42/image", null)] // pas un serveur d'images : la CSP ne l'afficherait pas
    [InlineData("https://dzcdn.net.evil.example/a.jpg", null)]
    [InlineData("pas une adresse", null)]
    [InlineData("", null)]
    [InlineData(null, null)]
    public async Task InfoPlaylist_NeGardeQueLImageDUnServeurDImagesDeDeezer(string? picture, string? expected)
    {
        var json = System.Text.Json.JsonSerializer.Serialize(new { id = 42, title = "Top Hits", nb_tracks = 60, picture_medium = picture });

        var lookup = await Create(Ok(json)).GetPlaylistInfoAsync(42, Ct);

        Assert.Equal(expected, Assert.IsType<PlaylistInfoLookup.Found>(lookup).Playlist.PictureUrl);
    }

    [Fact]
    public async Task InfoPlaylist_Erreur800_Absente() =>
        Assert.IsType<PlaylistInfoLookup.NotFound>(await Create(Ok(NoData)).GetPlaylistInfoAsync(42, Ct));

    [Theory]
    [InlineData(Quota)]
    [InlineData(Busy)]
    [InlineData("{}")]
    [InlineData("""{"id":42,"title":"","nb_tracks":3}""")]
    public async Task Piege16_InfoPlaylist_ErreurOuReponseSansTitre_Indisponible(string body) =>
        Assert.IsType<PlaylistInfoLookup.Unavailable>(await Create(Ok(body)).GetPlaylistInfoAsync(42, Ct));

    [Fact]
    public async Task Palmares_AppelleLaBonneRouteEtLimite()
    {
        string? path = null;
        var handler = new StubHttpHandler((request, _) =>
        {
            path = request.RequestUri!.PathAndQuery;
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("""{"data":[]}""", Encoding.UTF8, "application/json") });
        });

        await Create(handler).GetChartTracksAsync(25, Ct);

        Assert.Equal("/chart/0/tracks?limit=25", path);
    }

    // ---------- Album (IAlbumSource) : les genres ----------

    [Fact]
    public async Task Album_LitLesGenres_DansLOrdreDeDeezer_EtEcarteCeuxSansNom()
    {
        var handler = Ok("""
            {"id":302127,"title":"Discovery","genres":{"data":[
              {"id":113,"name":"Dance","type":"genre"},
              {"id":132,"name":" Pop ","type":"genre"},
              {"id":5,"name":"  ","type":"genre"},
              {"id":0,"name":"Sans identifiant","type":"genre"}
            ]}}
            """);

        var lookup = await Create(handler).GetAlbumAsync(302127, Ct);

        Assert.Equal("/album/302127", handler.LastRequest!.RequestUri!.PathAndQuery);
        Assert.Equal([new DeezerGenre(113, "Dance"), new DeezerGenre(132, "Pop")], Assert.IsType<AlbumLookup.Found>(lookup).Genres);
    }

    [Fact]
    public async Task Album_SansGenre_EstTrouveAvecUneListeVide() =>
        Assert.Empty(Assert.IsType<AlbumLookup.Found>(await Create(Ok("""{"id":1,"title":"A","genres":{"data":[]}}""")).GetAlbumAsync(1, Ct)).Genres);

    // Sans le champ « genres », la réponse ne dit rien de l'album : il ne doit pas être noté « sans genre » pour toujours.
    [Theory]
    [InlineData("""{"id":1,"title":"A"}""")]
    [InlineData("null")]
    public async Task Album_ReponseSansChampGenres_Indisponible_PasUnAlbumSansGenre(string body) =>
        Assert.IsType<AlbumLookup.Unavailable>(await Create(Ok(body)).GetAlbumAsync(1, Ct));

    [Fact]
    public async Task Album_ErreurNoData800_AlbumSupprime_NonTrouve() =>
        Assert.IsType<AlbumLookup.NotFound>(await Create(Ok(NoData)).GetAlbumAsync(1, Ct));

    [Theory]
    [InlineData(Quota)]
    [InlineData(Busy)]
    [InlineData("""{"error":{"type":"Exception","message":"?","code":9999}}""")]
    public async Task Album_ErreurDeezerEnHttp200_Indisponible_PasUnAlbumSansGenre(string body) =>
        Assert.IsType<AlbumLookup.Unavailable>(await Create(Ok(body)).GetAlbumAsync(1, Ct));

    [Theory]
    [InlineData(HttpStatusCode.NotFound)]
    [InlineData(HttpStatusCode.InternalServerError)]
    [InlineData(HttpStatusCode.TooManyRequests)]
    public async Task Album_ErreurHttp_Indisponible(HttpStatusCode status) =>
        Assert.IsType<AlbumLookup.Unavailable>(await Create(new StubHttpHandler((_, _) => Task.FromResult(new HttpResponseMessage(status)))).GetAlbumAsync(1, Ct));

    [Fact]
    public async Task Album_CorpsQuiNEstPasDuJson_Indisponible() =>
        Assert.IsType<AlbumLookup.Unavailable>(await Create(Ok("<html>oups</html>")).GetAlbumAsync(1, Ct));

    [Theory]
    [InlineData(HttpStatusCode.NotFound)]
    [InlineData(HttpStatusCode.InternalServerError)]
    [InlineData(HttpStatusCode.TooManyRequests)]
    public async Task Preview_ErreurHttp_Indisponible(HttpStatusCode status) =>
        Assert.IsType<PreviewLookup.Unavailable>(await Create(new StubHttpHandler((_, _) => Task.FromResult(new HttpResponseMessage(status)))).GetPreviewAsync(123, Ct));

    [Fact]
    public async Task Preview_CorpsQuiNEstPasDuJson_Indisponible() =>
        Assert.IsType<PreviewLookup.Unavailable>(await Create(Ok("<html>oups</html>")).GetPreviewAsync(123, Ct));

    // ---------- Artiste (IArtistLookup) : les fans ----------

    [Fact]
    public async Task Artiste_LitLesFans()
    {
        var handler = Ok("""{"id":27,"name":"Daft Punk","nb_fan":4521987}""");

        var lookup = await Create(handler).GetArtistAsync(27, Ct);

        Assert.Equal("/artist/27", handler.LastRequest!.RequestUri!.PathAndQuery);
        Assert.Equal(new ArtistLookup.Found(27, 4_521_987), lookup);
    }

    // Zéro fan est une réponse : Deezer a répondu, l'artiste n'a simplement personne.
    [Fact]
    public async Task Artiste_ZeroFan_EstUneReponse() =>
        Assert.Equal(new ArtistLookup.Found(5, 0), await Create(Ok("""{"id":5,"name":"A","nb_fan":0}""")).GetArtistAsync(5, Ct));

    // Sans « nb_fan » (corps vide, réponse tronquée), la réponse ne dit rien de l'artiste : il ne doit jamais devenir « sans fan ».
    [Theory]
    [InlineData("""{"id":5,"name":"A"}""")]
    [InlineData("null")]
    public async Task Piege16_Artiste_ReponseSansNbFan_Indisponible_PasZeroFan(string body) =>
        Assert.IsType<ArtistLookup.Unavailable>(await Create(Ok(body)).GetArtistAsync(5, Ct));

    [Fact]
    public async Task Piege16_Artiste_ErreurNoData800_NonTrouve() =>
        Assert.IsType<ArtistLookup.NotFound>(await Create(Ok(NoData)).GetArtistAsync(5, Ct));

    [Theory]
    [InlineData(Quota)]
    [InlineData(Busy)]
    [InlineData("""{"error":{"type":"Exception","message":"?","code":9999}}""")]
    public async Task Piege16_Artiste_ErreurDeezerEnHttp200_Indisponible_PasNonTrouve(string body) =>
        Assert.IsType<ArtistLookup.Unavailable>(await Create(Ok(body)).GetArtistAsync(5, Ct));

    [Theory]
    [InlineData(HttpStatusCode.NotFound)]
    [InlineData(HttpStatusCode.InternalServerError)]
    [InlineData(HttpStatusCode.TooManyRequests)]
    public async Task Artiste_ErreurHttp_Indisponible(HttpStatusCode status) =>
        Assert.IsType<ArtistLookup.Unavailable>(await Create(new StubHttpHandler((_, _) => Task.FromResult(new HttpResponseMessage(status)))).GetArtistAsync(5, Ct));

    [Fact]
    public async Task Artiste_CorpsQuiNEstPasDuJson_Indisponible() =>
        Assert.IsType<ArtistLookup.Unavailable>(await Create(Ok("<html>oups</html>")).GetArtistAsync(5, Ct));

    [Fact]
    public async Task Morceau_LitLArtisteChezDeezer_OuRienSiLaReponseNeLeDonnePas()
    {
        var withId = await Create(Ok("""{"id":1,"title":"T","artist":{"id":27,"name":"Daft Punk"}}""")).GetTrackAsync(1, Ct);
        var withoutId = await Create(Ok("""{"id":2,"title":"T","artist":{"name":"Daft Punk"}}""")).GetTrackAsync(2, Ct);

        Assert.Equal(27, Assert.IsType<TrackMetadataLookup.Found>(withId).Track.ArtistId);
        Assert.Null(Assert.IsType<TrackMetadataLookup.Found>(withoutId).Track.ArtistId);
    }

    // ---------- Morceau (ITrackMetadataSource) ----------

    [Fact]
    public async Task Morceau_Trouve_AvecAnneeRangPochetteEtExtrait()
    {
        var lookup = await Create(Ok("""
            {"id":123,"title":"One More Time","preview":"https://p.mp3","rank":884273,"release_date":"2000-11-30",
             "artist":{"name":"Daft Punk"},
             "album":{"cover_medium":"https://cdn-images.dzcdn.net/images/cover/abc123def/250x250-000000-80-0-0.jpg"}}
            """)).GetTrackAsync(123, Ct);

        var found = Assert.IsType<TrackMetadataLookup.Found>(lookup);
        Assert.Equal(new DeezerTrack(123, "Daft Punk", "One More Time", "https://p.mp3", "abc123def", 2000, 884273, null), found.Track);
    }

    [Fact]
    public async Task GetTrack_LitLaDuree()
    {
        var lookup = await Create(Ok("""{"id":1,"title":"T","duration":213,"artist":{"name":"A"}}""")).GetTrackAsync(1, Ct);

        Assert.Equal(213, Assert.IsType<TrackMetadataLookup.Found>(lookup).Track.DurationSeconds);
    }

    [Fact]
    public async Task GetTrack_SansDuree_RendNull()
    {
        var lookup = await Create(Ok("""{"id":1,"title":"T","artist":{"name":"A"}}""")).GetTrackAsync(1, Ct);

        Assert.Null(Assert.IsType<TrackMetadataLookup.Found>(lookup).Track.DurationSeconds);
    }

    [Theory]
    [InlineData("""{"id":1,"title":"T","artist":{"name":"A"}}""", null)]
    [InlineData("""{"id":1,"title":"T","artist":{"name":"A"},"release_date":"n/a"}""", null)]
    [InlineData("""{"id":1,"title":"T","artist":{"name":"A"},"release_date":"2016-05-20"}""", 2016)]
    public async Task Morceau_AnneeDeSortie_VideSiAbsenteOuInattendue(string body, int? year)
    {
        var found = Assert.IsType<TrackMetadataLookup.Found>(await Create(Ok(body)).GetTrackAsync(1, Ct));

        Assert.Equal(year, found.Track.ReleaseYear);
        Assert.Null(found.Track.Rank);
        Assert.Null(found.Track.CoverHash);
    }

    [Fact]
    public async Task Morceau_ErreurNoData800_Introuvable() =>
        Assert.IsType<TrackMetadataLookup.NotFound>(await Create(Ok(NoData)).GetTrackAsync(123, Ct));

    [Fact]
    public async Task Morceau_SansTitreNiArtiste_Introuvable() =>
        Assert.IsType<TrackMetadataLookup.NotFound>(await Create(Ok("""{"id":123,"preview":"p"}""")).GetTrackAsync(123, Ct));

    [Theory]
    [InlineData(Quota)]
    [InlineData(Busy)]
    public async Task Morceau_QuotaOuService_Indisponible_PasIntrouvable(string body) =>
        Assert.IsType<TrackMetadataLookup.Unavailable>(await Create(Ok(body)).GetTrackAsync(123, Ct));

    [Fact]
    public async Task Morceau_ErreurHttp_Indisponible() =>
        Assert.IsType<TrackMetadataLookup.Unavailable>(await Create(new StubHttpHandler((_, _) =>
            Task.FromResult(new HttpResponseMessage(HttpStatusCode.NotFound)))).GetTrackAsync(123, Ct));

    // ---------- Recherche (ITrackSearch) ----------

    [Fact]
    public async Task Recherche_EnvoieLaRequeteEchappeeEtLaLimite()
    {
        var handler = Ok("""{"data":[]}""");

        await Create(handler).SearchAsync("daft punk & co", 20, Ct);

        Assert.Equal("/search?q=daft%20punk%20%26%20co&limit=20", handler.LastRequest!.RequestUri!.PathAndQuery);
    }

    [Fact]
    public async Task Recherche_LitAnneeRangEtIgnoreLesMorceauxSansTitreNiArtiste()
    {
        var results = await Create(Ok("""
            {"data":[
              {"id":1,"title":"T","preview":"p","rank":10,"artist":{"name":"A"},"release_date":"2001-01-01"},
              {"id":2,"preview":"p","artist":{"name":"B"}},
              {"id":3,"title":"U","preview":"p"}
            ]}
            """)).SearchAsync("a", 10, Ct);

        var track = Assert.Single(Assert.IsType<SearchLookup.Found>(results).Tracks);
        Assert.Equal(new DeezerTrack(1, "A", "T", "p", null, 2001, 10, null), track);
    }

    [Theory]
    [InlineData(Quota)]
    [InlineData(Busy)]
    public async Task Recherche_ErreurDeezerEnHttp200_Indisponible_PasUneListeVide(string body) =>
        Assert.IsType<SearchLookup.Unavailable>(await Create(Ok(body)).SearchAsync("daft punk", 10, Ct));

    [Fact]
    public async Task Recherche_ErreurHttp_Indisponible() =>
        Assert.IsType<SearchLookup.Unavailable>(await Create(new StubHttpHandler((_, _) =>
            Task.FromResult(new HttpResponseMessage(HttpStatusCode.InternalServerError)))).SearchAsync("daft punk", 10, Ct));

    [Fact]
    public async Task Recherche_AucunResultat_TrouveeMaisVide_PasIndisponible()
    {
        var lookup = await Create(Ok("""{"data":[]}""")).SearchAsync("zzz", 10, Ct);

        Assert.Empty(Assert.IsType<SearchLookup.Found>(lookup).Tracks);
    }

    [Fact]
    public async Task Recherche_ResultatSansIdentifiant_Ecarte()
    {
        var lookup = await Create(Ok("""
            {"data":[
              {"title":"T","artist":{"name":"A"}},
              {"id":2,"title":"U","artist":{"name":"B"}}
            ]}
            """)).SearchAsync("a", 10, Ct);

        Assert.Equal(2, Assert.Single(Assert.IsType<SearchLookup.Found>(lookup).Tracks).DeezerTrackId);
    }

    // ---------- Identifiant : celui demandé, pas celui de la réponse ----------

    [Theory]
    [InlineData("""{"title":"T","artist":{"name":"A"}}""")]
    [InlineData("""{"id":999,"title":"T","artist":{"name":"A"}}""")]
    public async Task Morceau_IdentifiantDeLaReponseAbsentOuDifferent_GardeLIdentifiantDemande(string body)
    {
        var found = Assert.IsType<TrackMetadataLookup.Found>(await Create(Ok(body)).GetTrackAsync(123, Ct));

        Assert.Equal(123, found.Track.DeezerTrackId);
    }

    // ---------- Annulation : relancée, jamais avalée (piège 13) ----------

    [Fact]
    public async Task Annulation_EstPropagee_SurLesTroisPorts()
    {
        var client = Create(new StubHttpHandler((_, ct) =>
        {
            ct.ThrowIfCancellationRequested();
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("""{"data":[]}""") });
        }));
        using var cts = new CancellationTokenSource();
        await cts.CancelAsync();

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => client.GetPreviewAsync(123, cts.Token));
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => client.GetTrackAsync(123, cts.Token));
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => client.SearchAsync("daft punk", 10, cts.Token));
    }

    [Fact]
    public async Task DelaiInterneDuHttpClient_PasUneAnnulation_EchecDeDeezer()
    {
        // Un timeout de HttpClient lève une TaskCanceledException alors que l'appelant n'a rien annulé : indisponible.
        var client = Create(new StubHttpHandler((_, _) => throw new TaskCanceledException("délai dépassé")));

        Assert.IsType<PreviewLookup.Unavailable>(await client.GetPreviewAsync(123, Ct));
        Assert.IsType<TrackMetadataLookup.Unavailable>(await client.GetTrackAsync(123, Ct));
        Assert.IsType<SearchLookup.Unavailable>(await client.SearchAsync("daft punk", 10, Ct));
    }

    [Theory]
    [InlineData("""{"id":1,"title":"   ","artist":{"name":"A"}}""")]
    [InlineData("""{"id":1,"title":"T","artist":{"name":""}}""")]
    [InlineData("""{"id":1,"title":"","artist":{"name":"  "}}""")]
    public async Task Morceau_ArtisteOuTitreBlanc_Introuvable(string body)
    {
        Assert.IsType<TrackMetadataLookup.NotFound>(await Create(Ok(body)).GetTrackAsync(1, Ct));
        Assert.Empty(Assert.IsType<SearchLookup.Found>(await Create(Ok("{\"data\":[" + body + "]}")).SearchAsync("a", 10, Ct)).Tracks);
    }

    [Theory]
    [InlineData("0000-00-00")]
    [InlineData("0000")]
    public async Task Morceau_AnneeZero_Inconnue(string releaseDate)
    {
        var body = "{\"id\":1,\"title\":\"T\",\"artist\":{\"name\":\"A\"},\"release_date\":\"" + releaseDate + "\"}";

        var found = Assert.IsType<TrackMetadataLookup.Found>(await Create(Ok(body)).GetTrackAsync(1, Ct));

        Assert.Null(found.Track.ReleaseYear);
    }

    // ---------- Journal : jamais le texte d'une recherche (piège 36) ----------

    [Theory]
    [InlineData(Quota)]
    [InlineData("<html>oups</html>")]
    public async Task Recherche_Journal_SeulementLaLongueurDeLaRequete_JamaisSonContenu(string body)
    {
        const string query = "un nom tres identifiant clement rageau";
        var logger = new CapturingLogger<DeezerClient>();

        await new DeezerClient(new HttpClient(Ok(body)) { BaseAddress = new Uri("https://api.deezer.com") }, logger).SearchAsync(query, 10, Ct);

        var entry = Assert.Single(logger.Entries);
        Assert.DoesNotContain(query, entry.Message, StringComparison.Ordinal);
        Assert.Contains(entry.Properties, p => p.Key == "QueryLength" && Equals(p.Value, query.Length));
        Assert.DoesNotContain(entry.Properties, p => p.Value?.ToString()?.Contains(query, StringComparison.Ordinal) == true);
    }

    [Fact]
    public async Task Recherche_ErreurHttp_Journalisee_SansLaRequete()
    {
        const string query = "un nom tres identifiant clement rageau";
        var logger = new CapturingLogger<DeezerClient>();
        var handler = new StubHttpHandler((_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.InternalServerError)));

        await new DeezerClient(new HttpClient(handler) { BaseAddress = new Uri("https://api.deezer.com") }, logger).SearchAsync(query, 10, Ct);

        var entry = Assert.Single(logger.Entries);
        Assert.Equal(Microsoft.Extensions.Logging.LogLevel.Warning, entry.Level);
        Assert.DoesNotContain(query, entry.Message, StringComparison.Ordinal);
        Assert.NotNull(entry.Exception);
    }

    [Fact]
    public async Task Extrait_ErreurDeezer_Journalisee_EnWarning_AvecLeCode()
    {
        var logger = new CapturingLogger<DeezerClient>();

        await new DeezerClient(new HttpClient(Ok(Quota)) { BaseAddress = new Uri("https://api.deezer.com") }, logger).GetPreviewAsync(123, Ct);

        var entry = Assert.Single(logger.Entries);
        Assert.Equal(Microsoft.Extensions.Logging.LogLevel.Warning, entry.Level);
        Assert.Contains(entry.Properties, p => p.Key == "DeezerCode" && Equals(p.Value, 4));
    }

    // ---------- Image d'une playlist (IPlaylistImageSource) ----------

    private const string PlaylistImageUrl = "https://cdn-images.dzcdn.net/images/playlist/x/250x250.jpg";

    [Fact]
    public async Task ImagePlaylist_DuCdn_Telechargee() =>
        Assert.Equal([1, 2], await CreateDownloader(Audio([1, 2])).DownloadImageAsync(PlaylistImageUrl, Ct));

    [Theory]
    [InlineData("http://cdn-images.dzcdn.net/x.jpg")]
    [InlineData("https://i.scdn.co/image/x")]
    [InlineData("https://dzcdn.net.evil.example/x.jpg")]
    [InlineData("https://127.0.0.1/x.jpg")]
    [InlineData("")]
    public async Task ImagePlaylist_UneAutreAdresse_AucuneRequete(string url)
    {
        var handler = Audio([1]);

        Assert.Null(await CreateDownloader(handler).DownloadImageAsync(url, Ct));
        Assert.Null(handler.LastRequest);
    }

    [Fact]
    public async Task ImagePlaylist_TropGrosseOuRedirection_Refusee()
    {
        Assert.Null(await CreateDownloader(Audio(new byte[1024 * 1024 + 1])).DownloadImageAsync(PlaylistImageUrl, Ct));
        var redirect = new StubHttpHandler((_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.Found)));
        Assert.Null(await CreateDownloader(redirect).DownloadImageAsync(PlaylistImageUrl, Ct));
    }

    // ---------- Téléchargement de l'extrait (IPreviewAudioSource) : garde-fous du piège 50 ----------

    private const string SignedUrl = "https://cdnt-preview.dzcdn.net/api/1/1/a/b/c.mp3?hdnea=exp=1~acl=/secret/*~hmac=SIGNATURE";
    private const int ThreeMegabytes = 3 * 1024 * 1024;

    [Fact]
    public async Task Telechargement_ExtraitDuCdn_Telecharge()
    {
        var bytes = new byte[] { 1, 2, 3, 4 };

        var download = await CreateDownloader(Audio(bytes)).DownloadAsync(SignedUrl, Ct);

        Assert.Equal(bytes, Assert.IsType<PreviewDownload.Downloaded>(download).Content);
    }

    [Theory]
    [InlineData("https://evil.example/extrait.mp3")]
    [InlineData("https://dzcdn.net.evil.example/extrait.mp3")]
    [InlineData("http://localhost:5175/api/admin")]
    [InlineData("http://169.254.169.254/latest/meta-data")]
    [InlineData("ftp://cdnt-preview.dzcdn.net/extrait.mp3")]
    [InlineData("file:///etc/passwd")]
    [InlineData("/relatif/extrait.mp3")]
    [InlineData("pas une adresse")]
    public async Task Telechargement_HoteOuSchemaHorsCdn_RefuseSansRequete(string url)
    {
        var handler = Audio([1, 2, 3]);

        var download = await CreateDownloader(handler).DownloadAsync(url, Ct);

        Assert.IsType<PreviewDownload.Unavailable>(download);
        Assert.Null(handler.LastRequest);
    }

    [Fact]
    public async Task Telechargement_RedirectionVersUnHoteHorsCdn_Refusee()
    {
        // HttpClient suit les redirections : l'adresse finale (RequestMessage de la réponse) doit rester sur le CDN.
        var handler = new StubHttpHandler((_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new ByteArrayContent([1, 2, 3]),
            RequestMessage = new HttpRequestMessage(HttpMethod.Get, "https://evil.example/extrait.mp3"),
        }));

        var download = await CreateDownloader(handler).DownloadAsync(SignedUrl, Ct);

        Assert.IsType<PreviewDownload.Unavailable>(download);
    }

    [Fact]
    public async Task Telechargement_RedirectionVersUnAutreHoteDuCdn_Acceptee()
    {
        var handler = new StubHttpHandler((_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new ByteArrayContent([1, 2, 3]),
            RequestMessage = new HttpRequestMessage(HttpMethod.Get, "https://cdn-other.dzcdn.net/extrait.mp3"),
        }));

        Assert.IsType<PreviewDownload.Downloaded>(await CreateDownloader(handler).DownloadAsync(SignedUrl, Ct));
    }

    [Theory]
    [InlineData(HttpStatusCode.Forbidden)]
    [InlineData(HttpStatusCode.NotFound)]
    [InlineData(HttpStatusCode.InternalServerError)]
    public async Task Telechargement_StatutNonSuccess_Indisponible(HttpStatusCode status)
    {
        var handler = new StubHttpHandler((_, _) => Task.FromResult(new HttpResponseMessage(status) { Content = new ByteArrayContent([1, 2, 3]) }));

        Assert.IsType<PreviewDownload.Unavailable>(await CreateDownloader(handler).DownloadAsync(SignedUrl, Ct));
    }

    [Fact]
    public async Task Telechargement_CorpsVide_Indisponible() =>
        Assert.IsType<PreviewDownload.Unavailable>(await CreateDownloader(Audio([])).DownloadAsync(SignedUrl, Ct));

    [Fact]
    public async Task Telechargement_ContentLengthAuDessusDe3Mo_RefuseSansLireLeCorps()
    {
        var content = new ByteArrayContent([1, 2, 3]);
        content.Headers.ContentLength = ThreeMegabytes + 1;
        var handler = new StubHttpHandler((_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = content }));

        Assert.IsType<PreviewDownload.Unavailable>(await CreateDownloader(handler).DownloadAsync(SignedUrl, Ct));
    }

    [Fact]
    public async Task Telechargement_SansContentLength_ArreteLaLectureAu3Mo()
    {
        // Pas de Content-Length fiable : la lecture s'arrête dès que la limite est dépassée.
        var handler = new StubHttpHandler((_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StreamContent(new ForwardOnlyStream(ThreeMegabytes + 1)),
        }));

        Assert.IsType<PreviewDownload.Unavailable>(await CreateDownloader(handler).DownloadAsync(SignedUrl, Ct));
    }

    [Fact]
    public async Task Telechargement_ExactementLaLimite_Telecharge()
    {
        var handler = new StubHttpHandler((_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StreamContent(new ForwardOnlyStream(ThreeMegabytes)),
        }));

        var download = await CreateDownloader(handler).DownloadAsync(SignedUrl, Ct);

        Assert.Equal(ThreeMegabytes, Assert.IsType<PreviewDownload.Downloaded>(download).Content.Length);
    }

    [Fact]
    public async Task Telechargement_AnnulationDeLAppelant_Relancee()
    {
        var handler = new StubHttpHandler((_, ct) =>
        {
            ct.ThrowIfCancellationRequested();
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent([1]) });
        });
        using var cts = new CancellationTokenSource();
        await cts.CancelAsync();

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => CreateDownloader(handler).DownloadAsync(SignedUrl, cts.Token));
    }

    [Fact]
    public async Task Telechargement_DelaiInterneDuHttpClient_PasUneAnnulation_Indisponible()
    {
        var handler = new StubHttpHandler((_, _) => throw new TaskCanceledException("délai dépassé"));

        Assert.IsType<PreviewDownload.Unavailable>(await CreateDownloader(handler).DownloadAsync(SignedUrl, Ct));
    }

    [Fact]
    public async Task Annulation_EstPropagee_AlbumEtTelechargement()
    {
        var client = Create(new StubHttpHandler((_, ct) =>
        {
            ct.ThrowIfCancellationRequested();
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("""{"data":[]}""") });
        }));
        using var cts = new CancellationTokenSource();
        await cts.CancelAsync();

        // Préviews, métadonnées et recherche sont déjà couvertes ci-dessus : ici l'album et le téléchargement.
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => client.GetAlbumAsync(1, cts.Token));
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => client.DownloadAsync(SignedUrl, cts.Token));
    }

    [Fact]
    public async Task Telechargement_Journal_JamaisLAdresseSigneeNiSaQuery()
    {
        var logger = new CapturingLogger<DeezerClient>();
        // Quatre échecs qui journalisent : statut 403, hôte final hors CDN après redirection, hôte initial refusé, exception réseau.
        var forbidden = new StubHttpHandler((_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.Forbidden) { Content = new ByteArrayContent([1]) }));
        var redirected = new StubHttpHandler((_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new ByteArrayContent([1]),
            RequestMessage = new HttpRequestMessage(HttpMethod.Get, "https://evil.example/x.mp3?hdnea=SIGNATURE"),
        }));

        await new DeezerClient(new HttpClient(forbidden), logger).DownloadAsync(SignedUrl, Ct);
        await new DeezerClient(new HttpClient(redirected), logger).DownloadAsync(SignedUrl, Ct);
        await new DeezerClient(new HttpClient(forbidden), logger).DownloadAsync("https://evil.example/x.mp3?hdnea=SIGNATURE", Ct);
        await new DeezerClient(new HttpClient(new StubHttpHandler((_, _) => throw new HttpRequestException("boom"))), logger).DownloadAsync(SignedUrl, Ct);

        Assert.NotEmpty(logger.Entries);
        foreach (var entry in logger.Entries)
        {
            Assert.DoesNotContain("SIGNATURE", entry.Message, StringComparison.Ordinal);
            Assert.DoesNotContain("hdnea", entry.Message, StringComparison.Ordinal);
            Assert.DoesNotContain("/secret/", entry.Message, StringComparison.Ordinal);
            Assert.DoesNotContain(entry.Properties, p => p.Value?.ToString()?.Contains("SIGNATURE", StringComparison.Ordinal) == true);
        }
    }

    private static DeezerClient CreateDownloader(StubHttpHandler handler) =>
        new(new HttpClient(handler), new CapturingLogger<DeezerClient>());

    private static StubHttpHandler Audio(byte[] bytes) =>
        new((_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(bytes) }));

    /// <summary>Flux sans longueur connue : <see cref="StreamContent"/> n'annonce alors aucun Content-Length.</summary>
    private sealed class ForwardOnlyStream(int length) : Stream
    {
        private int _remaining = length;

        public override bool CanRead => true;
        public override bool CanSeek => false;
        public override bool CanWrite => false;
        public override long Length => throw new NotSupportedException();
        public override long Position { get => throw new NotSupportedException(); set => throw new NotSupportedException(); }

        public override int Read(byte[] buffer, int offset, int count)
        {
            var n = Math.Min(count, _remaining);
            _remaining -= n;
            return n;
        }

        public override void Flush() { }
        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
        public override void SetLength(long value) => throw new NotSupportedException();
        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    }

    private static DeezerClient Create(StubHttpHandler handler) =>
        new(new HttpClient(handler) { BaseAddress = new Uri("https://api.deezer.com") }, new CapturingLogger<DeezerClient>());

    private static StubHttpHandler Ok(string body) =>
        new((_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(body, Encoding.UTF8, "application/json"),
        }));
}
