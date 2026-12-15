using InSeconds.Deezer;
using InSeconds.UnitTests.Support;

namespace InSeconds.UnitTests.Deezer;

/// <summary>
/// La mémoire des adresses d'extrait (piège 14) : une adresse n'est gardée que tant qu'il lui reste assez de validité d'après la date écrite
/// dans l'adresse elle-même, sans date lisible rien n'est gardé, et une seule demande part par morceau à la fois.
/// </summary>
public class PreviewUrlCacheTests
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private static string SignedUrl(DateTimeOffset expiry) =>
        $"https://cdnt-preview.dzcdn.net/api/1/1/6/a/2/0/6a2c.mp3?hdnea=exp={expiry.ToUnixTimeSeconds()}~acl=/api/1/1/6/a/2/0/*~data=user_id=0~hmac=abc";

    private static PreviewUrlCache Create(DeezerOptions? options = null) =>
        new(new DeezerCache(), new FixedOptionsMonitor<DeezerOptions>(options ?? new DeezerOptions()), TimeProvider.System);

    private sealed class Source(Func<PreviewLookup> next)
    {
        public int Calls;

        public Task<PreviewLookup> FetchAsync(CancellationToken ct)
        {
            Interlocked.Increment(ref Calls);
            return Task.FromResult(next());
        }
    }

    [Fact]
    public async Task Piege14_UneAdresseAvecAssezDeValidite_EstGardee_UneSeuleDemandeChezDeezer()
    {
        var url = SignedUrl(DateTimeOffset.UtcNow.AddMinutes(15));
        var source = new Source(() => new PreviewLookup.Found(url));
        var cache = Create();

        var first = await cache.GetAsync(1, source.FetchAsync, Ct);
        var second = await cache.GetAsync(1, source.FetchAsync, Ct);

        Assert.Equal(new PreviewLookup.Found(url), first);
        Assert.Equal(first, second);
        Assert.Equal(1, source.Calls);
    }

    [Fact]
    public async Task Piege14_UneAdresseSousLaMarge_NEstJamaisGardee_ChaqueDemandeRepartChezDeezer()
    {
        // 11 min restantes, marge de 12 : la servir laisserait moins que la marge au joueur qui la reçoit.
        var source = new Source(() => new PreviewLookup.Found(SignedUrl(DateTimeOffset.UtcNow.AddMinutes(11))));
        var cache = Create();

        await cache.GetAsync(1, source.FetchAsync, Ct);
        await cache.GetAsync(1, source.FetchAsync, Ct);

        Assert.Equal(2, source.Calls);
    }

    [Fact]
    public async Task Piege14_LaMargeEstUnReglage_LaMemeAdresseEstGardeeOuNon()
    {
        // 13 min restantes : assez pour la marge par défaut (12), pas pour une marge de 14.
        var url = SignedUrl(DateTimeOffset.UtcNow.AddMinutes(13));
        var byDefault = new Source(() => new PreviewLookup.Found(url));
        var wide = new Source(() => new PreviewLookup.Found(url));
        var defaultCache = Create();
        var wideCache = Create(new DeezerOptions { PreviewMinRemainingMinutes = 14 });

        await defaultCache.GetAsync(1, byDefault.FetchAsync, Ct);
        await defaultCache.GetAsync(1, byDefault.FetchAsync, Ct);
        await wideCache.GetAsync(1, wide.FetchAsync, Ct);
        await wideCache.GetAsync(1, wide.FetchAsync, Ct);

        Assert.Equal(1, byDefault.Calls);
        Assert.Equal(2, wide.Calls);
    }

    [Fact]
    public async Task Piege14_SansDateLisibleDansLAdresse_RienNEstGarde()
    {
        var source = new Source(() => new PreviewLookup.Found("https://cdn.example/a.mp3?hdnea=sans-date"));
        var cache = Create();

        await cache.GetAsync(1, source.FetchAsync, Ct);
        await cache.GetAsync(1, source.FetchAsync, Ct);

        Assert.Equal(2, source.Calls);
    }

    [Fact]
    public async Task Piege16_SansExtraitOuIndisponible_NEstJamaisGarde()
    {
        var missing = new Source(() => new PreviewLookup.Missing());
        var unavailable = new Source(() => new PreviewLookup.Unavailable());
        var cache = Create();

        await cache.GetAsync(1, missing.FetchAsync, Ct);
        await cache.GetAsync(1, missing.FetchAsync, Ct);
        await cache.GetAsync(2, unavailable.FetchAsync, Ct);
        await cache.GetAsync(2, unavailable.FetchAsync, Ct);

        Assert.Equal(2, missing.Calls);
        Assert.Equal(2, unavailable.Calls);
    }

    [Fact]
    public async Task LaMemoireCoupee_UneDemandeParAppel()
    {
        var source = new Source(() => new PreviewLookup.Found(SignedUrl(DateTimeOffset.UtcNow.AddMinutes(15))));
        var cache = Create(new DeezerOptions { PreviewCacheEnabled = false });

        await cache.GetAsync(1, source.FetchAsync, Ct);
        await cache.GetAsync(1, source.FetchAsync, Ct);

        Assert.Equal(2, source.Calls);
    }

    [Fact]
    public async Task DeuxMorceauxDifferents_ontChacunLeurEntree()
    {
        var source = new Source(() => new PreviewLookup.Found(SignedUrl(DateTimeOffset.UtcNow.AddMinutes(15))));
        var cache = Create();

        await cache.GetAsync(1, source.FetchAsync, Ct);
        await cache.GetAsync(2, source.FetchAsync, Ct);
        await cache.GetAsync(1, source.FetchAsync, Ct);
        await cache.GetAsync(2, source.FetchAsync, Ct);

        Assert.Equal(2, source.Calls);
    }

    [Fact]
    public async Task DemandesSimultanees_DuMemeMorceau_NEnFontQuUne()
    {
        var release = new TaskCompletionSource<PreviewLookup>(TaskCreationOptions.RunContinuationsAsynchronously);
        var calls = 0;
        var cache = Create();

        Task<PreviewLookup> Fetch(CancellationToken _)
        {
            Interlocked.Increment(ref calls);
            return release.Task;
        }

        var waiting = Enumerable.Range(0, 20).Select(_ => cache.GetAsync(7, Fetch, Ct)).ToList();
        var url = SignedUrl(DateTimeOffset.UtcNow.AddMinutes(15));
        release.SetResult(new PreviewLookup.Found(url));
        var results = await Task.WhenAll(waiting);

        Assert.Equal(1, calls);
        Assert.All(results, r => Assert.Equal(new PreviewLookup.Found(url), r));
    }

    [Fact]
    public async Task UnAppelantQuiAnnule_N_AnnulePasLaDemandePartagee()
    {
        var release = new TaskCompletionSource<PreviewLookup>(TaskCreationOptions.RunContinuationsAsynchronously);
        var cache = Create();
        using var cancel = new CancellationTokenSource();

        var impatient = cache.GetAsync(7, _ => release.Task, cancel.Token);
        var patient = cache.GetAsync(7, _ => release.Task, Ct);
        await cancel.CancelAsync();
        release.SetResult(new PreviewLookup.Found("https://cdn.example/a.mp3"));

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => impatient);
        Assert.Equal(new PreviewLookup.Found("https://cdn.example/a.mp3"), await patient);
    }

    [Fact]
    public void ExpiryOf_LitLaDateEcriteDansLAdresse_OuRienSiElleNYEstPas()
    {
        var expiry = DateTimeOffset.FromUnixTimeSeconds(1797325638);

        Assert.Equal(expiry, PreviewUrlCache.ExpiryOf(SignedUrl(expiry)));
        Assert.Null(PreviewUrlCache.ExpiryOf("https://cdn.example/a.mp3"));
        Assert.Null(PreviewUrlCache.ExpiryOf("https://cdn.example/a.mp3?hdnea=exp=abc"));
        Assert.Null(PreviewUrlCache.ExpiryOf("https://cdn.example/a.mp3?hdnea=exp=99999999999999999999"));
        Assert.Null(PreviewUrlCache.ExpiryOf(string.Empty));
    }

    [Fact]
    public void KeepUntil_JamaisPlusDeCinqMinutes_MemePourUneAdresseDeLongueDuree()
    {
        var cache = Create();
        var now = DateTimeOffset.UtcNow;

        var until = cache.KeepUntil(SignedUrl(now.AddDays(365)), new DeezerOptions());

        Assert.NotNull(until);
        Assert.True(until <= now.AddMinutes(PreviewUrlCache.MaxCacheMinutes).AddSeconds(2));
    }

    [Fact]
    public async Task LeDecorateurDuPort_PasseParLaMemoire()
    {
        var url = SignedUrl(DateTimeOffset.UtcNow.AddMinutes(15));
        var inner = new CountingProvider(new PreviewLookup.Found(url));
        var provider = new CachedPreviewProvider(inner, Create());

        await provider.GetPreviewAsync(5, Ct);
        await provider.GetPreviewAsync(5, Ct);

        Assert.Equal(1, inner.Calls);
    }

    private sealed class CountingProvider(PreviewLookup answer) : IPreviewProvider
    {
        public int Calls;

        public Task<PreviewLookup> GetPreviewAsync(long deezerTrackId, CancellationToken ct = default)
        {
            Interlocked.Increment(ref Calls);
            return Task.FromResult(answer);
        }
    }
}
