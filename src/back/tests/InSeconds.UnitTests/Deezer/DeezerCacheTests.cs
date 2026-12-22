using InSeconds.Deezer;
using InSeconds.UnitTests.Support;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;

namespace InSeconds.UnitTests.Deezer;

/// <summary>
/// Le cache des recherches publiques : une taille posée sur chaque entrée (piège 24), jamais le cache d'une recherche
/// vide ni d'un Deezer indisponible. Les adresses d'extrait ont leur propre mémoire, selon leur expiration (piège 14, `PreviewUrlCacheTests`).
/// </summary>
public class DeezerCacheTests
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private readonly RecordingMemoryCache _recording = new();
    private static readonly FixedOptionsMonitor<DeezerOptions> Options = new(new DeezerOptions());

    // ---------- Extraits ----------

    [Fact]
    public void Piege14_Extrait_LePortEstLeDecorateurDeMemoire_PasLeClientBrut()
    {
        // Deezer signe ses adresses d'extrait pour 15 min : la mémoire ne garde une adresse que selon sa date d'expiration (PreviewUrlCacheTests),
        // et c'est ce port-là que tout le monde reçoit.
        var services = new ServiceCollection().AddLogging();
        services.AddDeezer(new ConfigurationBuilder().Build());
        using var provider = services.BuildServiceProvider();

        Assert.IsType<CachedPreviewProvider>(provider.GetRequiredService<IPreviewProvider>());
    }

    [Fact]
    public async Task Piege14_DeuxDemandesDuMemeExtrait_FontDeuxRequetes_JamaisLaMemeAdresseServieDeuxFois()
    {
        // Le client brut : il rend la réponse de Deezer à chaque appel, sans rien garder (la mémoire est un décorateur, PreviewUrlCacheTests). Deux appels
        // pour le même morceau repartent chez Deezer, et la seconde adresse (nouvelle signature) remplace la première.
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
    public async Task Recherche_MiseEnCacheGlissante14hPlafond48h_UneSeuleRequete_CleNormalisee()
    {
        var inner = new ScriptedSearch([Track(1)]);
        var search = new CachedTrackSearch(inner, _recording, Options);

        var first = await search.SearchAsync("Daft Punk", 20, Ct);
        var second = await search.SearchAsync("  daft punk ", 20, Ct);

        Assert.Same(first, second);
        Assert.Equal(1, inner.Calls);
        var entry = Assert.Single(_recording.Entries);
        Assert.Equal(TimeSpan.FromHours(48), entry.Ttl);
        Assert.Equal(TimeSpan.FromHours(14), entry.Sliding);
        Assert.Equal(1, entry.Size);
        Assert.Equal(CacheItemPriority.Normal, entry.Priority);
    }

    [Fact]
    public async Task Recherche_LaLimiteFaitPartieDeLaCle()
    {
        var inner = new ScriptedSearch([Track(1)]);
        var search = new CachedTrackSearch(inner, _recording, Options);

        await search.SearchAsync("daft punk", 10, Ct);
        await search.SearchAsync("daft punk", 20, Ct);

        Assert.Equal(2, inner.Calls);
    }

    [Fact]
    public async Task Recherche_ResultatVide_JamaisMisEnCache()
    {
        var inner = new ScriptedSearch([]);
        var search = new CachedTrackSearch(inner, _recording, Options);

        await search.SearchAsync("zzz", 20, Ct);
        await search.SearchAsync("zzz", 20, Ct);

        Assert.Empty(_recording.Entries);
        Assert.Equal(2, inner.Calls);
    }

    [Fact]
    public async Task Recherche_DeezerIndisponible_JamaisMisEnCache()
    {
        var inner = new ScriptedSearch(new SearchLookup.Unavailable());
        var search = new CachedTrackSearch(inner, _recording, Options);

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
        var search = new CachedTrackSearch(new ScriptedSearch([Track(1)]), cache.Memory, Options);

        // Sans Size, MemoryCache.Set lèverait « Cache entry must specify a value for Size ».
        await search.SearchAsync("daft punk", 20, Ct);

        Assert.True(cache.Memory.TryGetValue("deezer:search:20:daft punk", out _));
    }

    [Fact]
    public async Task CacheDedie_BorneEnNombreDEntrees_EtSeVide()
    {
        using var cache = new DeezerCache();
        var search = new CachedTrackSearch(new ScriptedSearch([Track(1)]), cache.Memory, Options);
        await search.SearchAsync("daft punk", 20, Ct);

        cache.Clear();

        Assert.False(cache.Memory.TryGetValue("deezer:search:20:daft punk", out _));
    }

    // ---------- Playlists ----------

    private static readonly DeezerPlaylistInfo PlaylistInfo = new(7, "Ma playlist", 1);

    [Fact]
    public async Task Playlist_InfoEtMorceaux_GlissantsEtPlafonnes_UneSeuleRequeteChacun()
    {
        var inner = new ScriptedLists(new PlaylistInfoLookup.Found(PlaylistInfo), new TrackListLookup.Found([Track(1)]));
        var lists = new CachedTrackListSource(inner, _recording, Options);

        await lists.GetPlaylistInfoAsync(7, Ct);
        await lists.GetPlaylistInfoAsync(7, Ct);
        await lists.GetPlaylistTracksAsync(7, 100, Ct);
        await lists.GetPlaylistTracksAsync(7, 100, Ct);

        Assert.Equal(1, inner.InfoCalls);
        Assert.Equal(1, inner.TracksCalls);
        Assert.All(_recording.Entries, e =>
        {
            Assert.Equal(TimeSpan.FromHours(48), e.Ttl);
            Assert.Equal(TimeSpan.FromHours(14), e.Sliding);
        });
        Assert.Equal([1, CachedTrackListSource.TracksSize], _recording.Entries.Select(e => e.Size));
    }

    [Fact]
    public async Task Playlist_LesDureesSeReglent_EtUneValeurFausseRetombeSurLeDefaut()
    {
        var custom = new FixedOptionsMonitor<DeezerOptions>(new DeezerOptions { CacheSlidingHours = 2, CacheMaxHours = 6 });
        var lists = new CachedTrackListSource(new ScriptedLists(new PlaylistInfoLookup.Found(PlaylistInfo), new TrackListLookup.Unavailable()), _recording, custom);

        await lists.GetPlaylistInfoAsync(7, Ct);

        var entry = Assert.Single(_recording.Entries);
        Assert.Equal(TimeSpan.FromHours(2), entry.Sliding);
        Assert.Equal(TimeSpan.FromHours(6), entry.Ttl);
        Assert.Equal((TimeSpan.FromHours(14), TimeSpan.FromHours(48)), new DeezerOptions { CacheSlidingHours = 0, CacheMaxHours = -5 }.EffectiveCache());
        Assert.Equal((TimeSpan.FromHours(14), TimeSpan.FromHours(48)), new DeezerOptions { CacheSlidingHours = 14, CacheMaxHours = 10 }.EffectiveCache());
        Assert.Equal((TimeSpan.FromHours(100), TimeSpan.FromHours(100)), new DeezerOptions { CacheSlidingHours = 100, CacheMaxHours = 10 }.EffectiveCache());
    }

    [Fact]
    public async Task Playlist_EchecOuIntrouvable_JamaisGarde_ETRenduTelQuel()
    {
        var inner = new ScriptedLists(new PlaylistInfoLookup.NotFound(), new TrackListLookup.Unavailable());
        var store = new FakeStore();
        var lists = new CachedTrackListSource(inner, _recording, Options, store);

        Assert.IsType<PlaylistInfoLookup.NotFound>(await lists.GetPlaylistInfoAsync(7, Ct));
        Assert.IsType<PlaylistInfoLookup.NotFound>(await lists.GetPlaylistInfoAsync(7, Ct));
        Assert.IsType<TrackListLookup.Unavailable>(await lists.GetPlaylistTracksAsync(7, 100, Ct));
        Assert.IsType<TrackListLookup.Unavailable>(await lists.GetPlaylistTracksAsync(7, 100, Ct));

        Assert.Empty(_recording.Entries);
        Assert.Empty(store.Rows);
        Assert.Equal(2, inner.InfoCalls);
        Assert.Equal(2, inner.TracksCalls);
    }

    [Fact]
    public async Task Playlist_LaLimiteEtLIdentifiantFontPartieDeLaCle_EtLePalmaresN_EstPasGarde()
    {
        var inner = new ScriptedLists(new PlaylistInfoLookup.Unavailable(), new TrackListLookup.Found([Track(1)]));
        var lists = new CachedTrackListSource(inner, _recording, Options);

        await lists.GetPlaylistTracksAsync(7, 100, Ct);
        await lists.GetPlaylistTracksAsync(7, 50, Ct);
        await lists.GetPlaylistTracksAsync(8, 100, Ct);
        await lists.GetChartTracksAsync(10, Ct);
        await lists.GetChartTracksAsync(10, Ct);

        Assert.Equal(3, inner.TracksCalls);
        Assert.Equal(2, inner.ChartCalls);
    }

    [Fact]
    public async Task Playlist_Oubliee_EstRelueChezDeezer_EnMemoireEtEnBase()
    {
        var inner = new ScriptedLists(new PlaylistInfoLookup.Found(PlaylistInfo), new TrackListLookup.Found([Track(1)]));
        var store = new FakeStore();
        var lists = new CachedTrackListSource(inner, _recording, Options, store);
        await lists.GetPlaylistInfoAsync(7, Ct);
        await lists.GetPlaylistTracksAsync(7, 100, Ct);
        store.Rows["deezer:playlist:8:info"] = "{}";

        await lists.ForgetPlaylistAsync(7, 100, Ct);
        await lists.GetPlaylistInfoAsync(7, Ct);
        await lists.GetPlaylistTracksAsync(7, 100, Ct);

        Assert.Equal((2, 2), (inner.InfoCalls, inner.TracksCalls));
        // Une autre playlist garde son cache en base.
        Assert.Contains("deezer:playlist:8:info", store.Rows.Keys);
    }

    [Fact]
    public async Task Cache_SansRien_NAppellePasDeezer_EtRendNull()
    {
        var inner = new ScriptedLists(new PlaylistInfoLookup.Found(PlaylistInfo), new TrackListLookup.Found([Track(1)]));

        var cached = await new CachedTrackListSource(inner, _recording, Options, new FakeStore()).GetCachedPlaylistAsync(7, 100, Ct);

        Assert.Null(cached);
        Assert.Equal((0, 0), (inner.InfoCalls, inner.TracksCalls));
    }

    [Fact]
    public async Task Cache_ListeValide_EstRendueNonPerimee()
    {
        var inner = new ScriptedLists(new PlaylistInfoLookup.Found(PlaylistInfo), new TrackListLookup.Found([Track(1)]));
        var lists = new CachedTrackListSource(inner, _recording, Options, new FakeStore());
        await lists.GetPlaylistInfoAsync(7, Ct);
        await lists.GetPlaylistTracksAsync(7, 100, Ct);

        var cached = await lists.GetCachedPlaylistAsync(7, 100, Ct);

        Assert.NotNull(cached);
        Assert.False(cached.Stale);
        Assert.Equal((1, 1), (inner.InfoCalls, inner.TracksCalls));
    }

    [Fact]
    public async Task Cache_ListePerimee_EstServieEnDernierRecours_SansAppelerDeezer()
    {
        var store = new FakeStore();
        var seed = new CachedTrackListSource(new ScriptedLists(new PlaylistInfoLookup.Found(PlaylistInfo), new TrackListLookup.Found([Track(1), Track(2)])), new RecordingMemoryCache(), Options, store);
        await seed.GetPlaylistInfoAsync(7, Ct);
        await seed.GetPlaylistTracksAsync(7, 100, Ct);
        // Deux jours et plus plus tard : le plafond est dépassé, la mémoire est vide (redéploiement).
        store.Expired = true;
        var inner = new ScriptedLists(new PlaylistInfoLookup.Unavailable(), new TrackListLookup.Unavailable());

        var cached = await new CachedTrackListSource(inner, new RecordingMemoryCache(), Options, store).GetCachedPlaylistAsync(7, 100, Ct);

        Assert.NotNull(cached);
        Assert.True(cached.Stale);
        Assert.Equal([1L, 2L], cached.Tracks.Select(t => t.DeezerTrackId));
        Assert.Equal((0, 0), (inner.InfoCalls, inner.TracksCalls));
    }

    [Fact]
    public async Task Regarder_NAppellePasDeezer_NeToucheNiLaLigneNiLaMemoire()
    {
        var store = new FakeStore();
        var seed = new CachedTrackListSource(new ScriptedLists(new PlaylistInfoLookup.Found(PlaylistInfo), new TrackListLookup.Found([Track(1), Track(2)])), new RecordingMemoryCache(), Options, store);
        await seed.GetPlaylistInfoAsync(7, Ct);
        await seed.GetPlaylistTracksAsync(7, 100, Ct);
        var readsBefore = store.Reads;
        var memory = new RecordingMemoryCache();
        var inner = new ScriptedLists(new PlaylistInfoLookup.Unavailable(), new TrackListLookup.Unavailable());
        var lists = new CachedTrackListSource(inner, memory, Options, store);

        var valid = await lists.PeekPlaylistAsync(7, 100, Ct);
        store.Age = TimeSpan.FromDays(5);
        var stale = await lists.PeekPlaylistAsync(7, 100, Ct);
        var nothing = await lists.PeekPlaylistAsync(8, 100, Ct);

        Assert.Equal([1L, 2L], valid!.Tracks.Select(t => t.DeezerTrackId));
        Assert.False(valid.Stale);
        Assert.True(stale!.Stale);
        Assert.Null(nothing);
        Assert.Equal((0, 0), (inner.InfoCalls, inner.TracksCalls));
        // La lecture ordinaire de la base (GetAsync) avance la date de dernière lecture de la ligne : elle n'est jamais appelée.
        Assert.Equal(readsBefore, store.Reads);
        Assert.Empty(memory.Entries);
    }

    [Fact]
    public async Task Cache_ConservationAZero_UneListePerimeeNEstJamaisServie()
    {
        var store = new FakeStore();
        var seed = new CachedTrackListSource(new ScriptedLists(new PlaylistInfoLookup.Found(PlaylistInfo), new TrackListLookup.Found([Track(1)])), new RecordingMemoryCache(), Options, store);
        await seed.GetPlaylistInfoAsync(7, Ct);
        await seed.GetPlaylistTracksAsync(7, 100, Ct);
        store.Expired = true;
        var off = new FixedOptionsMonitor<DeezerOptions>(new DeezerOptions { CacheStaleDays = 0 });

        var cached = await new CachedTrackListSource(
            new ScriptedLists(new PlaylistInfoLookup.Unavailable(), new TrackListLookup.Unavailable()), new RecordingMemoryCache(), off, store).GetCachedPlaylistAsync(7, 100, Ct);

        Assert.Null(cached);
    }

    [Fact]
    public async Task Rafraichir_RemplaceLaListeSansLaVider_EtNeGardeAucuneAdresseDExtrait()
    {
        var store = new FakeStore();
        var memory = new RecordingMemoryCache();
        var old = new CachedTrackListSource(new ScriptedLists(new PlaylistInfoLookup.Found(PlaylistInfo), new TrackListLookup.Found([Track(1)])), memory, Options, store);
        await old.GetPlaylistInfoAsync(7, Ct);
        await old.GetPlaylistTracksAsync(7, 100, Ct);
        var inner = new ScriptedLists(new PlaylistInfoLookup.Found(PlaylistInfo with { TrackCount = 2 }), new TrackListLookup.Found([Track(1), Track(2)]));
        var lists = new CachedTrackListSource(inner, memory, Options, store);

        await lists.RefreshPlaylistAsync(7, 100, force: true, Ct);
        var read = Assert.IsType<TrackListLookup.Found>(await lists.GetPlaylistTracksAsync(7, 100, Ct));
        var info = Assert.IsType<PlaylistInfoLookup.Found>(await lists.GetPlaylistInfoAsync(7, Ct));

        // La lecture qui suit sert la nouvelle liste depuis le cache : pas d'appel de plus.
        Assert.Equal([1L, 2L], read.Tracks.Select(t => t.DeezerTrackId));
        Assert.Equal(2, info.Playlist.TrackCount);
        Assert.Equal((1, 1), (inner.InfoCalls, inner.TracksCalls));
        Assert.DoesNotContain("https://p.mp3", store.Rows["deezer:playlist:7:tracks:100"]);
    }

    [Fact]
    public async Task Rafraichir_SansForce_CacheValide_NeFaitRien_MaisCacheVide_Lit()
    {
        var inner = new ScriptedLists(new PlaylistInfoLookup.Found(PlaylistInfo), new TrackListLookup.Found([Track(1)]));
        var lists = new CachedTrackListSource(inner, _recording, Options, new FakeStore());

        await lists.RefreshPlaylistAsync(7, 100, force: false, Ct);
        await lists.RefreshPlaylistAsync(7, 100, force: false, Ct);

        // La première lit (cache vide), la seconde trouve un cache valide.
        Assert.Equal((1, 1), (inner.InfoCalls, inner.TracksCalls));
    }

    [Fact]
    public async Task Piege16_Rafraichir_DeezerQuiNeRepondPas_NeChangeRien_MaisUnePlaylistIntrouvableEstOubliee()
    {
        var store = new FakeStore();
        var memory = new RecordingMemoryCache();
        var old = new CachedTrackListSource(new ScriptedLists(new PlaylistInfoLookup.Found(PlaylistInfo), new TrackListLookup.Found([Track(1)])), memory, Options, store);
        await old.GetPlaylistInfoAsync(7, Ct);
        await old.GetPlaylistTracksAsync(7, 100, Ct);

        await new CachedTrackListSource(new ScriptedLists(new PlaylistInfoLookup.Unavailable(), new TrackListLookup.Unavailable()), memory, Options, store)
            .RefreshPlaylistAsync(7, 100, force: true, Ct);
        Assert.Equal(2, store.Rows.Count);

        await new CachedTrackListSource(new ScriptedLists(new PlaylistInfoLookup.NotFound(), new TrackListLookup.NotFound()), memory, Options, store)
            .RefreshPlaylistAsync(7, 100, force: true, Ct);
        Assert.Empty(store.Rows);
    }

    [Fact]
    public async Task Playlist_CacheBorne_UneTailleSurChaqueEntree()
    {
        using var cache = new DeezerCache();
        var lists = new CachedTrackListSource(new ScriptedLists(new PlaylistInfoLookup.Found(PlaylistInfo), new TrackListLookup.Found([Track(1)])), cache.Memory, Options);

        await lists.GetPlaylistInfoAsync(7, Ct);
        await lists.GetPlaylistTracksAsync(7, 100, Ct);

        Assert.True(cache.Memory.TryGetValue("deezer:playlist:7:info", out _));
        Assert.True(cache.Memory.TryGetValue("deezer:playlist:7:tracks:100", out _));
    }

    [Fact]
    public async Task Playlist_EnBase_JamaisUneAdresseDExtrait_MaisLaPresenceDUnExtraitSeRetrouve()
    {
        var inner = new ScriptedLists(
            new PlaylistInfoLookup.Found(PlaylistInfo),
            new TrackListLookup.Found([Track(1), Track(2) with { PreviewUrl = null }]));
        var store = new FakeStore();

        await new CachedTrackListSource(inner, _recording, Options, store).GetPlaylistTracksAsync(7, 100, Ct);

        var json = Assert.Single(store.Rows).Value;
        Assert.DoesNotContain("https://p.mp3", json);

        // Après un déploiement : mémoire vide, la base répond, Deezer n'est pas appelé.
        var restarted = new CachedTrackListSource(inner, new RecordingMemoryCache(), Options, store);
        var read = Assert.IsType<TrackListLookup.Found>(await restarted.GetPlaylistTracksAsync(7, 100, Ct));

        Assert.Equal(1, inner.TracksCalls);
        Assert.Equal([CachedTrackListSource.PreviewNotKept, null], read.Tracks.Select(t => t.PreviewUrl));
    }

    [Fact]
    public async Task Playlist_RelueDeLaBase_RemonteEnMemoireAvecCeQuiResteDuPlafond()
    {
        var store = new FakeStore();
        await store.SetAsync("deezer:playlist:7:info", System.Text.Json.JsonSerializer.Serialize(PlaylistInfo), TimeSpan.FromHours(14), TimeSpan.FromHours(48), Ct);
        store.Age = TimeSpan.FromHours(40);
        var inner = new ScriptedLists(new PlaylistInfoLookup.Unavailable(), new TrackListLookup.Unavailable());
        var lists = new CachedTrackListSource(inner, _recording, Options, store);

        var read = Assert.IsType<PlaylistInfoLookup.Found>(await lists.GetPlaylistInfoAsync(7, Ct));

        Assert.Equal(PlaylistInfo, read.Playlist);
        Assert.Equal(0, inner.InfoCalls);
        var entry = Assert.Single(_recording.Entries);
        Assert.Equal(TimeSpan.FromHours(8), entry.Ttl);
        Assert.Equal(TimeSpan.FromHours(8), entry.Sliding);
    }

    [Fact]
    public async Task Playlist_LigneIllisibleEnBase_EstUnAbsent_EtEstReecrite()
    {
        var store = new FakeStore();
        await store.SetAsync("deezer:playlist:7:info", "{pas du json", TimeSpan.FromHours(14), TimeSpan.FromHours(48), Ct);
        var inner = new ScriptedLists(new PlaylistInfoLookup.Found(PlaylistInfo), new TrackListLookup.Unavailable());

        await new CachedTrackListSource(inner, _recording, Options, store).GetPlaylistInfoAsync(7, Ct);

        Assert.Equal(1, inner.InfoCalls);
        Assert.Contains("Ma playlist", store.Rows["deezer:playlist:7:info"]);
    }

    private sealed class FakeStore : IPlaylistCacheStore
    {
        public Dictionary<string, string> Rows { get; } = [];

        public TimeSpan Age { get; set; }

        /// <summary>Les lignes ont dépassé leur plafond : la lecture ordinaire ne les rend plus, la lecture périmée oui.</summary>
        public bool Expired { get; set; }

        /// <summary>Les lectures ordinaires, celles qui peuvent réécrire la date de dernière lecture.</summary>
        public int Reads { get; private set; }

        public Task<StoredCacheEntry?> GetAsync(string key, TimeSpan sliding, TimeSpan max, CancellationToken ct = default)
        {
            Reads++;
            return Task.FromResult(!Expired && Rows.TryGetValue(key, out var json) ? new StoredCacheEntry(json, Age) : null);
        }

        public Task<StoredCacheEntry?> GetStaleAsync(string key, TimeSpan max, TimeSpan stale, CancellationToken ct = default) =>
            Task.FromResult(Rows.TryGetValue(key, out var json) ? new StoredCacheEntry(json, Age) : null);

        public Task SetAsync(string key, string json, TimeSpan sliding, TimeSpan max, TimeSpan stale, CancellationToken ct = default) =>
            SetAsync(key, json, sliding, max, ct);

        public Task SetAsync(string key, string json, TimeSpan sliding, TimeSpan max, CancellationToken ct = default)
        {
            Rows[key] = json;
            return Task.CompletedTask;
        }

        public Task ClearAsync(CancellationToken ct = default)
        {
            Rows.Clear();
            return Task.CompletedTask;
        }

        public Task RemoveByPrefixAsync(string keyPrefix, CancellationToken ct = default)
        {
            foreach (var key in Rows.Keys.Where(k => k.StartsWith(keyPrefix, StringComparison.Ordinal)).ToList())
                Rows.Remove(key);
            return Task.CompletedTask;
        }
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
