using InSeconds.Deezer;
using InSeconds.UnitTests.Support;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;

namespace InSeconds.UnitTests.Deezer;

/// <summary>
/// Le cache des recherches publiques : une taille posée sur chaque entrée (piège 24), jamais le cache d'une recherche
/// vide ni d'un Deezer indisponible. Les extraits n'ont pas de cache (piège 14 : adresses signées pour 15 min).
/// </summary>
public class DeezerCacheTests
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private readonly RecordingMemoryCache _recording = new();

    // ---------- Extraits ----------

    [Fact]
    public void Piege14_Extrait_SansCache_LePortEstLeClientBrut()
    {
        // Deezer signe ses adresses d'extrait pour 15 min : un cache servirait des adresses presque expirées. Chaque
        // demande d'extrait doit repartir chez Deezer.
        var services = new ServiceCollection().AddLogging();
        services.AddDeezer(new ConfigurationBuilder().Build());
        using var provider = services.BuildServiceProvider();

        Assert.IsType<DeezerClient>(provider.GetRequiredService<IPreviewProvider>());
    }

    [Fact]
    public async Task Piege14_DeuxDemandesDuMemeExtrait_FontDeuxRequetes_JamaisLaMemeAdresseServieDeuxFois()
    {
        // Le comportement, pas seulement le type : le port rend la réponse de Deezer à chaque appel, sans rien garder. Deux appels pour le même morceau
        // repartent chez Deezer, et la seconde adresse (nouvelle signature) remplace la première au lieu d'être celle d'avant.
        var requests = new List<string>();
        var signatures = new Queue<string>(["https://cdn.example/a.mp3?hdnea=premiere", "https://cdn.example/a.mp3?hdnea=seconde"]);
        var handler = new StubHttpHandler((request, _) =>
        {
            requests.Add(request.RequestUri!.PathAndQuery);
            return Task.FromResult(new HttpResponseMessage(System.Net.HttpStatusCode.OK)
            {
                Content = new StringContent($$"""{"preview":"{{signatures.Dequeue()}}"}"""),
            });
        });
        // Le client lui-même : un cache ajouté dans le client serait vu ici ; un décorateur de cache enregistré par `AddDeezer` pour le port, lui, est vu par
        // le test de type juste au-dessus (le câblage). Les deux se complètent.
        var client = new DeezerClient(new HttpClient(handler) { BaseAddress = new Uri("https://api.deezer.com") }, NullLogger<DeezerClient>.Instance);

        var first = await client.GetPreviewAsync(123, Ct);
        var second = await client.GetPreviewAsync(123, Ct);

        Assert.Equal(["/track/123", "/track/123"], requests);
        Assert.Equal(new PreviewLookup.Found("https://cdn.example/a.mp3?hdnea=premiere"), first);
        Assert.Equal(new PreviewLookup.Found("https://cdn.example/a.mp3?hdnea=seconde"), second);
    }

    // ---------- Recherches ----------

    [Fact]
    public async Task Recherche_MiseEnCachePour24h_UneSeuleRequete_CleNormalisee()
    {
        var inner = new ScriptedSearch([Track(1)]);
        var search = new CachedTrackSearch(inner, _recording);

        var first = await search.SearchAsync("Daft Punk", 20, Ct);
        var second = await search.SearchAsync("  daft punk ", 20, Ct);

        Assert.Same(first, second);
        Assert.Equal(1, inner.Calls);
        var entry = Assert.Single(_recording.Entries);
        Assert.Equal(TimeSpan.FromHours(24), entry.Ttl);
        Assert.Equal(1, entry.Size);
        Assert.Equal(CacheItemPriority.Normal, entry.Priority);
    }

    [Fact]
    public async Task Recherche_LaLimiteFaitPartieDeLaCle()
    {
        var inner = new ScriptedSearch([Track(1)]);
        var search = new CachedTrackSearch(inner, _recording);

        await search.SearchAsync("daft punk", 10, Ct);
        await search.SearchAsync("daft punk", 20, Ct);

        Assert.Equal(2, inner.Calls);
    }

    [Fact]
    public async Task Recherche_ResultatVide_JamaisMisEnCache()
    {
        var inner = new ScriptedSearch([]);
        var search = new CachedTrackSearch(inner, _recording);

        await search.SearchAsync("zzz", 20, Ct);
        await search.SearchAsync("zzz", 20, Ct);

        Assert.Empty(_recording.Entries);
        Assert.Equal(2, inner.Calls);
    }

    [Fact]
    public async Task Recherche_DeezerIndisponible_JamaisMisEnCache()
    {
        var inner = new ScriptedSearch(new SearchLookup.Unavailable());
        var search = new CachedTrackSearch(inner, _recording);

        Assert.IsType<SearchLookup.Unavailable>(await search.SearchAsync("daft punk", 20, Ct));
        await search.SearchAsync("daft punk", 20, Ct);

        Assert.Empty(_recording.Entries);
        Assert.Equal(2, inner.Calls);
    }

    // ---------- Taille : une SizeLimit exige un Size sur chaque entrée (piège 24) ----------

    [Fact]
    public async Task CacheBorne_LeDecorateurPoseUneTaille_SansExceptionALExecution()
    {
        using var cache = new DeezerCache();
        var search = new CachedTrackSearch(new ScriptedSearch([Track(1)]), cache.Memory);

        // Sans Size, MemoryCache.Set lèverait « Cache entry must specify a value for Size ».
        await search.SearchAsync("daft punk", 20, Ct);

        Assert.True(cache.Memory.TryGetValue("deezer:search:20:daft punk", out _));
    }

    [Fact]
    public async Task CacheDedie_BorneEnNombreDEntrees_EtSeVide()
    {
        using var cache = new DeezerCache();
        var search = new CachedTrackSearch(new ScriptedSearch([Track(1)]), cache.Memory);
        await search.SearchAsync("daft punk", 20, Ct);

        cache.Clear();

        Assert.False(cache.Memory.TryGetValue("deezer:search:20:daft punk", out _));
    }

    // ---------- Playlists ----------

    [Fact]
    public async Task Playlist_InfoEtMorceaux_GardesPour24h_UneSeuleRequeteChacun()
    {
        var inner = new ScriptedLists(new PlaylistInfoLookup.Found(new DeezerPlaylistInfo(7, "Ma playlist", 1)), new TrackListLookup.Found([Track(1)]));
        var lists = new CachedTrackListSource(inner, _recording);

        await lists.GetPlaylistInfoAsync(7, Ct);
        await lists.GetPlaylistInfoAsync(7, Ct);
        await lists.GetPlaylistTracksAsync(7, 100, Ct);
        await lists.GetPlaylistTracksAsync(7, 100, Ct);

        Assert.Equal(1, inner.InfoCalls);
        Assert.Equal(1, inner.TracksCalls);
        Assert.All(_recording.Entries, e => Assert.Equal(TimeSpan.FromHours(24), e.Ttl));
        Assert.Equal([1, CachedTrackListSource.TracksSize], _recording.Entries.Select(e => e.Size));
    }

    [Fact]
    public async Task Playlist_EchecOuIntrouvable_JamaisMisEnCache()
    {
        var inner = new ScriptedLists(new PlaylistInfoLookup.NotFound(), new TrackListLookup.Unavailable());
        var lists = new CachedTrackListSource(inner, _recording);

        await lists.GetPlaylistInfoAsync(7, Ct);
        await lists.GetPlaylistInfoAsync(7, Ct);
        await lists.GetPlaylistTracksAsync(7, 100, Ct);
        await lists.GetPlaylistTracksAsync(7, 100, Ct);

        Assert.Empty(_recording.Entries);
        Assert.Equal(2, inner.InfoCalls);
        Assert.Equal(2, inner.TracksCalls);
    }

    [Fact]
    public async Task Playlist_LaLimiteEtLIdentifiantFontPartieDeLaCle_EtLePalmaresN_EstPasGarde()
    {
        var inner = new ScriptedLists(new PlaylistInfoLookup.Unavailable(), new TrackListLookup.Found([Track(1)]));
        var lists = new CachedTrackListSource(inner, _recording);

        await lists.GetPlaylistTracksAsync(7, 100, Ct);
        await lists.GetPlaylistTracksAsync(7, 50, Ct);
        await lists.GetPlaylistTracksAsync(8, 100, Ct);
        await lists.GetChartTracksAsync(10, Ct);
        await lists.GetChartTracksAsync(10, Ct);

        Assert.Equal(3, inner.TracksCalls);
        Assert.Equal(2, inner.ChartCalls);
    }

    [Fact]
    public async Task Playlist_CacheBorne_UneTailleSurChaqueEntree()
    {
        using var cache = new DeezerCache();
        var lists = new CachedTrackListSource(new ScriptedLists(new PlaylistInfoLookup.Found(new DeezerPlaylistInfo(7, "P", 1)), new TrackListLookup.Found([Track(1)])), cache.Memory);

        await lists.GetPlaylistInfoAsync(7, Ct);
        await lists.GetPlaylistTracksAsync(7, 100, Ct);

        Assert.True(cache.Memory.TryGetValue("deezer:playlist:7:info", out _));
        Assert.True(cache.Memory.TryGetValue("deezer:playlist:7:tracks:100", out _));
    }

    private sealed class ScriptedLists(PlaylistInfoLookup info, TrackListLookup tracks) : ITrackListSource
    {
        public int InfoCalls { get; private set; }

        public int TracksCalls { get; private set; }

        public int ChartCalls { get; private set; }

        public Task<PlaylistInfoLookup> GetPlaylistInfoAsync(long playlistId, CancellationToken ct = default)
        {
            InfoCalls++;
            return Task.FromResult(info);
        }

        public Task<TrackListLookup> GetPlaylistTracksAsync(long playlistId, int limit, CancellationToken ct = default)
        {
            TracksCalls++;
            return Task.FromResult(tracks);
        }

        public Task<TrackListLookup> GetChartTracksAsync(int limit, CancellationToken ct = default)
        {
            ChartCalls++;
            return Task.FromResult(tracks);
        }
    }

    private static DeezerTrack Track(long id) => new(id, "Daft Punk", "One More Time", "https://p.mp3", null, 2000, 1, null);

    private sealed class ScriptedSearch(SearchLookup lookup) : ITrackSearch
    {
        public ScriptedSearch(IReadOnlyList<DeezerTrack> results)
            : this(new SearchLookup.Found(results))
        {
        }

        public int Calls { get; private set; }

        public Task<SearchLookup> SearchAsync(string query, int limit, CancellationToken ct)
        {
            Calls++;
            return Task.FromResult(lookup);
        }
    }
}
