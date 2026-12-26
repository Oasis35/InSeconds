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

    /// <summary>Le plus petit budget que le jeu applique (<see cref="DeezerOptions.MinRequestsPerWindow"/>) : les tests de refus consomment d'abord ce qui précède le dernier appel.</summary>
    private const int Permits = DeezerOptions.MinRequestsPerWindow;

    private static async Task UseUpAllButOneAsync(DeezerRequestBudget budget)
    {
        for (var i = 0; i < Permits - 1; i++)
            Assert.True(await budget.TryAcquireAsync(Ct));
    }

    /// <summary>
    /// Remplit la file d'attente du plus petit budget : les appels suivants sont alors refusés tout de suite. Les appels en file attendent la fenêtre
    /// (60 s dans ces tests) : ils ne se libèrent pas avant la fin du test.
    /// </summary>
    private static void FillQueue(DeezerRequestBudget budget)
    {
        for (var i = 0; i < DeezerOptions.MinMaxQueuedRequests; i++)
            _ = budget.TryAcquireAsync(Ct).AsTask();
    }

    private static DeezerOptions Options(int permits, int queue = DeezerOptions.MinMaxQueuedRequests, int windowSeconds = 60, bool enabled = true) =>
        new() { RequestBudgetEnabled = enabled, RequestsPerWindow = permits, MaxQueuedRequests = queue, RequestWindowSeconds = windowSeconds };

    [Fact]
    public async Task Piege16_AuDelaDuBudget_LAppelEstRefuseToutDeSuite()
    {
        using var budget = new DeezerRequestBudget(new FixedOptionsMonitor<DeezerOptions>(Options(Permits)));

        var results = new List<bool>();
        for (var i = 0; i < Permits; i++)
            results.Add(await budget.TryAcquireAsync(Ct));
        FillQueue(budget);
        for (var i = 0; i < 2; i++)
            results.Add(await budget.TryAcquireAsync(Ct));

        Assert.Equal([.. Enumerable.Repeat(true, Permits), false, false], results);
    }

    [Fact]
    public async Task UnAppelEnFile_PasseQuandLaFenetreSeLibere_UnSuivantEnTropEstRefuse()
    {
        using var budget = new DeezerRequestBudget(new FixedOptionsMonitor<DeezerOptions>(Options(Permits, queue: DeezerOptions.MinMaxQueuedRequests, windowSeconds: 2)));

        await UseUpAllButOneAsync(budget);
        Assert.True(await budget.TryAcquireAsync(Ct));
        var queued = Enumerable.Range(0, DeezerOptions.MinMaxQueuedRequests).Select(_ => budget.TryAcquireAsync(Ct).AsTask()).ToList();
        var overflow = await budget.TryAcquireAsync(Ct);

        Assert.False(overflow);
        Assert.All(await Task.WhenAll(queued).WaitAsync(TimeSpan.FromSeconds(10), Ct), Assert.True);
    }

    [Fact]
    public async Task Piege16_UneLectureEnMasse_AttendSonTour_EtLaisseSaPartAuJeu()
    {
        using var budget = new DeezerRequestBudget(new FixedOptionsMonitor<DeezerOptions>(
            new DeezerOptions { RequestsPerWindow = 20, BulkRequestsPerWindow = Permits, RequestWindowSeconds = 60 }));
        using var cancel = CancellationTokenSource.CreateLinkedTokenSource(Ct);
        for (var i = 0; i < Permits; i++)
        {
            await budget.WaitBulkTurnAsync(Ct);
            Assert.True(await budget.TryAcquireAsync(Ct));
        }

        var next = budget.WaitBulkTurnAsync(cancel.Token).AsTask();

        // La part est prise : le suivant attend la fenêtre, sans refus, alors que le jeu passe encore tout de suite.
        Assert.False(next.IsCompleted);
        Assert.True(await budget.TryAcquireAsync(Ct));
        await cancel.CancelAsync();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => next);
    }

    [Theory]
    [InlineData(35, 15, 15)]
    [InlineData(35, 100, 24)]
    [InlineData(10, 15, 7)]
    [InlineData(5, 15, 5)]
    [InlineData(35, 0, 15)]
    public void LaPartDesLecturesEnMasse_NeDepasseJamaisLesSeptDixiemesDuBudget(int total, int configured, int expected) =>
        Assert.Equal(expected, new DeezerOptions { RequestsPerWindow = total, BulkRequestsPerWindow = configured }.EffectiveBulkRequestsPerWindow);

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
    public void SousLePlancher_UnBudgetOuUneFileTropPetitsRetombentSurLeDefaut_LePlancherLuiEstApplique()
    {
        var below = new DeezerOptions { RequestsPerWindow = DeezerOptions.MinRequestsPerWindow - 1, MaxQueuedRequests = DeezerOptions.MinMaxQueuedRequests - 1 };
        var floor = new DeezerOptions { RequestsPerWindow = DeezerOptions.MinRequestsPerWindow, MaxQueuedRequests = DeezerOptions.MinMaxQueuedRequests };

        Assert.Equal((DeezerOptions.DefaultRequestsPerWindow, DeezerOptions.DefaultMaxQueuedRequests), (below.EffectiveRequestsPerWindow, below.EffectiveMaxQueuedRequests));
        Assert.Equal((DeezerOptions.MinRequestsPerWindow, DeezerOptions.MinMaxQueuedRequests), (floor.EffectiveRequestsPerWindow, floor.EffectiveMaxQueuedRequests));
    }

    [Fact]
    public async Task UnReglageChangeAChaud_RemplaceLeLimiteur()
    {
        var monitor = new ChangingMonitor(Options(Permits));
        using var budget = new DeezerRequestBudget(monitor);

        await UseUpAllButOneAsync(budget);
        Assert.True(await budget.TryAcquireAsync(Ct));
        FillQueue(budget);
        Assert.False(await budget.TryAcquireAsync(Ct));

        monitor.Change(Options(Permits * 2));

        Assert.True(await budget.TryAcquireAsync(Ct));

        monitor.Change(Options(Permits * 2, enabled: false));

        for (var i = 0; i < 20; i++)
            Assert.True(await budget.TryAcquireAsync(Ct));
    }

    [Fact]
    public async Task LeMaillon_CompteLesAppelsALAPI_PasLesTelechargementsDuCdn()
    {
        using var budget = new DeezerRequestBudget(new FixedOptionsMonitor<DeezerOptions>(Options(Permits)));
        using var invoker = Invoker(budget, new StubHttpHandler((_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK))));

        await UseUpAllButOneAsync(budget);
        using var first = await invoker.SendAsync(new HttpRequestMessage(HttpMethod.Get, "https://api.deezer.com/track/1"), Ct);
        FillQueue(budget);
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
        using var budget = new DeezerRequestBudget(new FixedOptionsMonitor<DeezerOptions>(Options(Permits)));
        await UseUpAllButOneAsync(budget);
        var ok = StubHttpHandler.Returning(HttpStatusCode.OK, """{"id":1,"preview":"https://cdn.example/a.mp3"}""");
        using var invoker = Invoker(budget, ok);
        using var http = new HttpClient(new HandlerChain(invoker)) { BaseAddress = new Uri("https://api.deezer.com") };
        var logger = new CapturingLogger<DeezerClient>();
        var client = new DeezerClient(http, logger);

        var first = await client.GetPreviewAsync(1, Ct);
        FillQueue(budget);
        var second = await client.GetPreviewAsync(2, Ct);

        Assert.IsType<PreviewLookup.Found>(first);
        Assert.IsType<PreviewLookup.Unavailable>(second);
        // Un budget épuisé refuse des centaines d'appels : aucun journal avec pile par appel refusé (le 1228 le dit, une fois toutes les 10 s).
        Assert.Empty(logger.Entries);
    }

    [Fact]
    public async Task Piege16_ChaquePort_BudgetEpuise_RendIndisponible_SansJournalNiException()
    {
        using var budget = new DeezerRequestBudget(new FixedOptionsMonitor<DeezerOptions>(Options(Permits)));
        using var invoker = Invoker(budget, StubHttpHandler.Returning(HttpStatusCode.OK, "{}"));
        using var http = new HttpClient(new HandlerChain(invoker)) { BaseAddress = new Uri("https://api.deezer.com") };
        var logger = new CapturingLogger<DeezerClient>();
        var client = new DeezerClient(http, logger);
        await UseUpAllButOneAsync(budget);
        Assert.True(await budget.TryAcquireAsync(Ct));
        FillQueue(budget);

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
