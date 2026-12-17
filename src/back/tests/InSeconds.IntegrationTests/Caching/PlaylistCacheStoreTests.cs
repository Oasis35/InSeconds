using InSeconds.Deezer;
using Microsoft.Extensions.DependencyInjection;

namespace InSeconds.IntegrationTests.Caching;

/// <summary>
/// Le second niveau du cache des playlists (<c>infra.deezer_cache</c>) : une entrée vit tant qu'elle est lue et au plus jusqu'au plafond,
/// la purge se fait à l'écriture, et une ligne n'est jamais réécrite à chaque lecture.
/// </summary>
public class PlaylistCacheStoreTests(PostgresFixture postgres) : IAsyncLifetime
{
    private static readonly TimeSpan Sliding = TimeSpan.FromHours(14);
    private static readonly TimeSpan Max = TimeSpan.FromHours(48);

    private ApiFactory _api = null!;

    public async ValueTask InitializeAsync() => _api = new ApiFactory(await postgres.CreateDatabaseAsync());

    public ValueTask DisposeAsync() => _api.DisposeAsync();

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private IPlaylistCacheStore Store => _api.Services.GetRequiredService<IPlaylistCacheStore>();

    [Fact]
    public async Task EntreeEcrite_EstRelue_AvecSonAge()
    {
        await Store.SetAsync("deezer:playlist:1:info", """{"PlaylistId":1,"Title":"Ma playlist","TrackCount":3}""", Sliding, Max, Ct);
        await _api.ExecuteAsync("UPDATE infra.deezer_cache SET written_at = now() - interval '5 hours'");

        var read = await Store.GetAsync("deezer:playlist:1:info", Sliding, Max, Ct);

        Assert.NotNull(read);
        Assert.Contains("Ma playlist", read.Json);
        Assert.InRange(read.Age.TotalHours, 4.9, 5.1);
        Assert.Null(await Store.GetAsync("deezer:playlist:2:info", Sliding, Max, Ct));
    }

    [Fact]
    public async Task OublierParPrefixe_RetireLaPlaylist_MaisPasUneAutreDontLIdentifiantCommenceDePareil()
    {
        await Store.SetAsync("deezer:playlist:12:info", "{}", Sliding, Max, Ct);
        await Store.SetAsync("deezer:playlist:12:tracks:1200", "{}", Sliding, Max, Ct);
        await Store.SetAsync("deezer:playlist:123:info", "{}", Sliding, Max, Ct);

        await Store.RemoveByPrefixAsync("deezer:playlist:12:", Ct);

        Assert.Null(await Store.GetAsync("deezer:playlist:12:info", Sliding, Max, Ct));
        Assert.Null(await Store.GetAsync("deezer:playlist:12:tracks:1200", Sliding, Max, Ct));
        Assert.NotNull(await Store.GetAsync("deezer:playlist:123:info", Sliding, Max, Ct));
    }

    [Fact]
    public async Task SansLecture_ApresLaDureeGlissante_EntreeExpiree()
    {
        await Store.SetAsync("k", "{}", Sliding, Max, Ct);
        await _api.ExecuteAsync("UPDATE infra.deezer_cache SET last_read_at = now() - interval '15 hours'");

        Assert.Null(await Store.GetAsync("k", Sliding, Max, Ct));
    }

    [Fact]
    public async Task MemeLueSouvent_AuDelaDuPlafond_EntreeExpiree()
    {
        await Store.SetAsync("k", "{}", Sliding, Max, Ct);
        await _api.ExecuteAsync("UPDATE infra.deezer_cache SET written_at = now() - interval '49 hours'");

        Assert.Null(await Store.GetAsync("k", Sliding, Max, Ct));
    }

    [Fact]
    public async Task UneLecture_NeReecritLaDateDeLectureQueSiElleDateDePlusDUneHeure()
    {
        await Store.SetAsync("k", "{}", Sliding, Max, Ct);
        await _api.ExecuteAsync("UPDATE infra.deezer_cache SET last_read_at = now() - interval '30 minutes'");
        var before = await _api.ScalarAsync<DateTime>("SELECT last_read_at FROM infra.deezer_cache");

        await Store.GetAsync("k", Sliding, Max, Ct);
        Assert.Equal(before, await _api.ScalarAsync<DateTime>("SELECT last_read_at FROM infra.deezer_cache"));

        await _api.ExecuteAsync("UPDATE infra.deezer_cache SET last_read_at = now() - interval '10 hours'");
        await Store.GetAsync("k", Sliding, Max, Ct);
        Assert.True(await _api.ScalarAsync<bool>("SELECT last_read_at > now() - interval '1 minute' FROM infra.deezer_cache"));
    }

    [Fact]
    public async Task UneEcriture_PurgeLesEntreesExpirees_EtRemplaceLaMemeCle()
    {
        await Store.SetAsync("vieille", "{}", Sliding, Max, Ct);
        await Store.SetAsync("oubliee", "{}", Sliding, Max, Ct);
        await _api.ExecuteAsync("""
            UPDATE infra.deezer_cache SET written_at = now() - interval '60 hours' WHERE key = 'vieille';
            UPDATE infra.deezer_cache SET last_read_at = now() - interval '20 hours' WHERE key = 'oubliee';
            """);

        await Store.SetAsync("neuve", """{"v":1}""", Sliding, Max, Ct);
        await Store.SetAsync("neuve", """{"v":2}""", Sliding, Max, Ct);

        Assert.Equal(1, await _api.ScalarAsync<long>("SELECT count(*) FROM infra.deezer_cache"));
        Assert.Equal("""{"v": 2}""", await _api.ScalarAsync<string>("SELECT value::text FROM infra.deezer_cache WHERE key = 'neuve'"));
    }

    [Fact]
    public async Task Conservation_UneEntreePerimee_ResteServableEnDernierRecours_MaisJamaisPourUneLectureOrdinaire()
    {
        var keep = TimeSpan.FromDays(30);
        await Store.SetAsync("k", """{"v":1}""", Sliding, Max, keep, Ct);
        await _api.ExecuteAsync("UPDATE infra.deezer_cache SET written_at = now() - interval '5 days', last_read_at = now() - interval '5 days'");

        // Après son plafond (48 h) et sa fenêtre glissante : périmée pour la lecture ordinaire, servable périmée.
        Assert.Null(await Store.GetAsync("k", Sliding, Max, Ct));
        var stale = await Store.GetStaleAsync("k", Max, keep, Ct);

        Assert.NotNull(stale);
        Assert.Contains("\"v\"", stale.Json);
        Assert.InRange(stale.Age.TotalDays, 4.9, 5.1);
    }

    [Fact]
    public async Task Conservation_UneEcriture_GardeLesPerimeesConservees_EtPurgeLesPlusVieillesQueLaConservation()
    {
        var keep = TimeSpan.FromDays(30);
        await Store.SetAsync("recente", "{}", Sliding, Max, keep, Ct);
        await Store.SetAsync("trop-vieille", "{}", Sliding, Max, keep, Ct);
        await _api.ExecuteAsync("""
            UPDATE infra.deezer_cache SET written_at = now() - interval '10 days', last_read_at = now() - interval '10 days' WHERE key = 'recente';
            UPDATE infra.deezer_cache SET written_at = now() - interval '40 days', last_read_at = now() - interval '40 days' WHERE key = 'trop-vieille';
            """);

        await Store.SetAsync("neuve", "{}", Sliding, Max, keep, Ct);

        Assert.NotNull(await Store.GetStaleAsync("recente", Max, keep, Ct));
        Assert.Null(await Store.GetStaleAsync("trop-vieille", Max, keep, Ct));
        Assert.Equal(2, await _api.ScalarAsync<long>("SELECT count(*) FROM infra.deezer_cache"));
    }

    [Fact]
    public async Task SansConservation_UneEntreePerimee_NEstJamaisServie()
    {
        await Store.SetAsync("k", "{}", Sliding, Max, TimeSpan.Zero, Ct);
        await _api.ExecuteAsync("UPDATE infra.deezer_cache SET written_at = now() - interval '5 days'");

        Assert.Null(await Store.GetStaleAsync("k", Max, TimeSpan.Zero, Ct));
    }

    [Fact]
    public async Task Clear_VideLaTable()
    {
        await Store.SetAsync("k", "{}", Sliding, Max, Ct);

        await Store.ClearAsync(Ct);

        Assert.Equal(0, await _api.ScalarAsync<long>("SELECT count(*) FROM infra.deezer_cache"));
    }
}
