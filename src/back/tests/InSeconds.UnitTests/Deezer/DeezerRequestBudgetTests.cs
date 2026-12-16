using System.Net;
using InSeconds.Deezer;
using InSeconds.UnitTests.Support;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace InSeconds.UnitTests.Deezer;

/// <summary>
/// Le budget d'appels à l'API de Deezer (piège 16 : 50 requêtes par 5 s et par IP) : au-delà, l'appel échoue tout de suite, et le client en fait
/// un « indisponible » qui ne neutralise jamais un morceau. Les téléchargements du CDN n'en font pas partie. Relu à chaud.
/// </summary>
public class DeezerRequestBudgetTests
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private static DeezerOptions Options(int permits, int queue = 0, int windowSeconds = 5, bool enabled = true) =>
        new() { RequestBudgetEnabled = enabled, RequestsPerWindow = permits, MaxQueuedRequests = queue, RequestWindowSeconds = windowSeconds };

    [Fact]
    public async Task Piege16_AuDelaDuBudget_LAppelEstRefuseToutDeSuite()
    {
        using var budget = new DeezerRequestBudget(new FixedOptionsMonitor<DeezerOptions>(Options(3)));

        var results = new List<bool>();
        for (var i = 0; i < 5; i++)
            results.Add(await budget.TryAcquireAsync(Ct));

        Assert.Equal([true, true, true, false, false], results);
    }

    [Fact]
    public async Task UnAppelEnFile_PasseQuandLaFenetreSeLibere_UnSuivantEnTropEstRefuse()
    {
        using var budget = new DeezerRequestBudget(new FixedOptionsMonitor<DeezerOptions>(Options(permits: 1, queue: 1, windowSeconds: 1)));

        Assert.True(await budget.TryAcquireAsync(Ct));
        var queued = budget.TryAcquireAsync(Ct).AsTask();
        var overflow = await budget.TryAcquireAsync(Ct);

        Assert.False(overflow);
        Assert.True(await queued.WaitAsync(TimeSpan.FromSeconds(5), Ct));
    }

    [Fact]
    public async Task BudgetCoupe_RienNEstLimite()
    {
        using var budget = new DeezerRequestBudget(new FixedOptionsMonitor<DeezerOptions>(Options(permits: 1, enabled: false)));

        for (var i = 0; i < 50; i++)
            Assert.True(await budget.TryAcquireAsync(Ct));
    }

    [Fact]
    public void UneValeurHorsBornes_RetombeSurLeDefaut()
    {
        var options = new DeezerOptions { RequestsPerWindow = 0, RequestWindowSeconds = 9999, MaxQueuedRequests = -3, PreviewMinRemainingMinutes = 99 };

        Assert.Equal(
            (DeezerOptions.DefaultRequestsPerWindow, DeezerOptions.DefaultRequestWindowSeconds, DeezerOptions.DefaultMaxQueuedRequests, DeezerOptions.DefaultPreviewMinRemainingMinutes),
            (options.EffectiveRequestsPerWindow, options.EffectiveRequestWindowSeconds, options.EffectiveMaxQueuedRequests, options.EffectivePreviewMinRemainingMinutes));
    }

    [Fact]
    public async Task UnReglageChangeAChaud_RemplaceLeLimiteur()
    {
        var monitor = new ChangingMonitor(Options(1));
        using var budget = new DeezerRequestBudget(monitor);

        Assert.True(await budget.TryAcquireAsync(Ct));
        Assert.False(await budget.TryAcquireAsync(Ct));

        monitor.Change(Options(5));

        Assert.True(await budget.TryAcquireAsync(Ct));

        monitor.Change(Options(5, enabled: false));

        for (var i = 0; i < 20; i++)
            Assert.True(await budget.TryAcquireAsync(Ct));
    }

    [Fact]
    public async Task LeMaillon_CompteLesAppelsALAPI_PasLesTelechargementsDuCdn()
    {
        using var budget = new DeezerRequestBudget(new FixedOptionsMonitor<DeezerOptions>(Options(1)));
        using var invoker = Invoker(budget, new StubHttpHandler((_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK))));

        using var first = await invoker.SendAsync(new HttpRequestMessage(HttpMethod.Get, "https://api.deezer.com/track/1"), Ct);
        await Assert.ThrowsAsync<DeezerBudgetExhaustedException>(
            () => invoker.SendAsync(new HttpRequestMessage(HttpMethod.Get, "https://api.deezer.com/track/2"), Ct));

        // Le CDN des extraits est un autre hôte, un autre quota : jamais refusé par ce budget.
        for (var i = 0; i < 5; i++)
        {
            using var cdn = await invoker.SendAsync(new HttpRequestMessage(HttpMethod.Get, "https://cdnt-preview.dzcdn.net/a.mp3"), Ct);
            Assert.Equal(HttpStatusCode.OK, cdn.StatusCode);
        }
    }

    [Fact]
    public async Task Piege16_ClientDeezer_BudgetEpuise_EstIndisponible_PasUneException_NiUnSansExtrait()
    {
        using var budget = new DeezerRequestBudget(new FixedOptionsMonitor<DeezerOptions>(Options(1)));
        var ok = StubHttpHandler.Returning(HttpStatusCode.OK, """{"id":1,"preview":"https://cdn.example/a.mp3"}""");
        using var invoker = Invoker(budget, ok);
        using var http = new HttpClient(new HandlerChain(invoker)) { BaseAddress = new Uri("https://api.deezer.com") };
        var logger = new CapturingLogger<DeezerClient>();
        var client = new DeezerClient(http, logger);

        var first = await client.GetPreviewAsync(1, Ct);
        var second = await client.GetPreviewAsync(2, Ct);

        Assert.IsType<PreviewLookup.Found>(first);
        Assert.IsType<PreviewLookup.Unavailable>(second);
        // Un budget épuisé refuse des centaines d'appels : aucun journal avec pile par appel refusé (le 1228 le dit, une fois toutes les 10 s).
        Assert.Empty(logger.Entries);
    }

    [Fact]
    public async Task Piege16_ChaquePort_BudgetEpuise_RendIndisponible_SansJournalNiException()
    {
        using var budget = new DeezerRequestBudget(new FixedOptionsMonitor<DeezerOptions>(Options(1)));
        using var invoker = Invoker(budget, StubHttpHandler.Returning(HttpStatusCode.OK, "{}"));
        using var http = new HttpClient(new HandlerChain(invoker)) { BaseAddress = new Uri("https://api.deezer.com") };
        var logger = new CapturingLogger<DeezerClient>();
        var client = new DeezerClient(http, logger);
        Assert.True(await budget.TryAcquireAsync(Ct));

        Assert.IsType<SearchLookup.Unavailable>(await client.SearchAsync("daft punk", 10, Ct));
        Assert.IsType<AlbumLookup.Unavailable>(await client.GetAlbumAsync(1, Ct));
        Assert.IsType<ArtistLookup.Unavailable>(await client.GetArtistAsync(1, Ct));
        Assert.IsType<TrackMetadataLookup.Unavailable>(await client.GetTrackAsync(1, Ct));
        Assert.IsType<PreviewLookup.Unavailable>(await client.GetPreviewAsync(1, Ct));
        Assert.IsType<TrackListLookup.Unavailable>(await client.GetPlaylistTracksAsync(1, 10, Ct));

        Assert.Empty(logger.Entries);
    }

    private static HttpMessageInvoker Invoker(DeezerRequestBudget budget, HttpMessageHandler inner) =>
        new(new DeezerRequestBudgetHandler(
            budget, new FixedOptionsMonitor<DeezerOptions>(new DeezerOptions()), NullLogger<DeezerRequestBudgetHandler>.Instance)
        { InnerHandler = inner });

    /// <summary>Un transport qui passe par un invocateur déjà monté.</summary>
    private sealed class HandlerChain(HttpMessageInvoker invoker) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            invoker.SendAsync(request, cancellationToken);
    }

    private sealed class ChangingMonitor(DeezerOptions value) : IOptionsMonitor<DeezerOptions>
    {
        private readonly List<Action<DeezerOptions, string?>> _listeners = [];

        public DeezerOptions CurrentValue { get; private set; } = value;

        public DeezerOptions Get(string? name) => CurrentValue;

        public IDisposable? OnChange(Action<DeezerOptions, string?> listener)
        {
            _listeners.Add(listener);
            return null;
        }

        public void Change(DeezerOptions next)
        {
            CurrentValue = next;
            foreach (var listener in _listeners)
                listener(next, null);
        }
    }
}
