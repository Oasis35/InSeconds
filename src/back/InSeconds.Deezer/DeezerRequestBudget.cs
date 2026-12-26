using System.Threading.RateLimiting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace InSeconds.Deezer;

/// <summary>
/// Le budget d'appels à l'API de Deezer, partagé par toute l'API : Deezer plafonne à 50 requêtes par 5 secondes et par IP (piège 16),
/// et prod et staging sortent par la même. Une fenêtre glissante garde les appels sous ce plafond, avec une courte file d'attente : au-delà,
/// l'appel échoue tout de suite (<see cref="DeezerBudgetExhaustedException"/>), le client Deezer en fait un « indisponible » qui ne
/// neutralise jamais un morceau. Relu à chaud : un changement des réglages remplace le limiteur.
/// </summary>
public sealed class DeezerRequestBudget : IDisposable
{
    /// <summary>Un limiteur remplacé à chaud vit encore ce temps : ses appels en file passent, aucun n'est refusé à tort.</summary>
    private static readonly TimeSpan RetireAfter = TimeSpan.FromSeconds(30);

    private const int BulkQueueLimit = 1000;

    private readonly Lock _gate = new();
    private readonly IDisposable? _subscription;
    private RateLimiter? _limiter;
    private RateLimiter? _bulk;
    private bool _disposed;
    private (bool Enabled, int Permits, int WindowSeconds, int Queue, int Bulk)? _applied;

    private readonly DeezerMetrics? _metrics;

    public DeezerRequestBudget(IOptionsMonitor<DeezerOptions> options, DeezerMetrics? metrics = null)
    {
        ArgumentNullException.ThrowIfNull(options);
        _metrics = metrics;
        Apply(options.CurrentValue);
        _subscription = options.OnChange(Apply);
    }

    private void Apply(DeezerOptions options)
    {
        var next = (options.RequestBudgetEnabled, options.EffectiveRequestsPerWindow, options.EffectiveRequestWindowSeconds, options.EffectiveMaxQueuedRequests, options.EffectiveBulkRequestsPerWindow);
        RateLimiter? previous;
        RateLimiter? previousBulk;
        lock (_gate)
        {
            if (_disposed || _applied == next)
                return;
            _applied = next;
            previous = _limiter;
            previousBulk = _bulk;
            _bulk = next.RequestBudgetEnabled
                ? new SlidingWindowRateLimiter(new SlidingWindowRateLimiterOptions
                {
                    PermitLimit = next.EffectiveBulkRequestsPerWindow,
                    Window = TimeSpan.FromSeconds(next.EffectiveRequestWindowSeconds),
                    SegmentsPerWindow = next.EffectiveRequestWindowSeconds,
                    // Une lecture en masse attend, elle n'est pas refusée : ses appelants sont déjà en petit nombre.
                    QueueLimit = BulkQueueLimit,
                    QueueProcessingOrder = QueueProcessingOrder.OldestFirst,
                    AutoReplenishment = true,
                })
                : null;
            _limiter = next.RequestBudgetEnabled
                ? new SlidingWindowRateLimiter(new SlidingWindowRateLimiterOptions
                {
                    PermitLimit = next.EffectiveRequestsPerWindow,
                    Window = TimeSpan.FromSeconds(next.EffectiveRequestWindowSeconds),
                    SegmentsPerWindow = next.EffectiveRequestWindowSeconds,
                    QueueLimit = next.EffectiveMaxQueuedRequests,
                    QueueProcessingOrder = QueueProcessingOrder.OldestFirst,
                    AutoReplenishment = true,
                })
                : null;
        }

        // Pas tout de suite : ses appels en file (au plus quelques secondes d'attente) doivent aboutir, pas être refusés parce qu'un réglage a changé.
        foreach (var retired in new[] { previous, previousBulk })
        {
            if (retired is not null)
                _ = Task.Delay(RetireAfter).ContinueWith(_ => retired.Dispose(), TaskScheduler.Default);
        }
    }

    /// <summary>
    /// Le tour d'un appel d'une lecture en masse, à prendre **avant** l'appel (hors du délai par tentative du client HTTP) : au plus
    /// <see cref="DeezerOptions.EffectiveBulkRequestsPerWindow"/> par fenêtre pour tout le processus. L'appel compte ensuite dans le budget commun
    /// (<see cref="TryAcquireAsync"/>) comme un autre. N'échoue jamais : seule l'annulation de l'appelant l'arrête.
    /// </summary>
    public async ValueTask WaitBulkTurnAsync(CancellationToken ct)
    {
        // Un limiteur remplacé à chaud pendant l'attente rend un refus : on reprend son tour sur le nouveau.
        for (var attempt = 0; attempt < 2; attempt++)
        {
            RateLimiter? bulk;
            lock (_gate)
                bulk = _bulk;
            if (bulk is null)
                return;

            try
            {
                using var lease = await bulk.AcquireAsync(1, ct);
                if (lease.IsAcquired)
                    return;
            }
            catch (ObjectDisposedException)
            {
                // remplacé à chaud : on retente avec le nouveau
            }
        }
    }

    /// <summary>Un appel de plus : <c>true</c> quand il passe (éventuellement après un court délai), <c>false</c> quand le budget est épuisé et la file pleine.</summary>
    public async ValueTask<bool> TryAcquireAsync(CancellationToken ct)
    {
        // Un limiteur remplacé à chaud entre la lecture et l'appel : on relit une fois.
        for (var attempt = 0; attempt < 2; attempt++)
        {
            RateLimiter? limiter;
            lock (_gate)
                limiter = _limiter;
            if (limiter is null)
                return true;

            try
            {
                // D'abord sans file : un appel qui passe tout de suite ne coûte rien (c'est ce qui distingue « passé » de « mis en file » dans les
                // métriques). Sinon il attend son tour, ou il est refusé. L'ordre d'arrivée dans la file n'est pas garanti au quart de seconde près.
                using (var immediate = limiter.AttemptAcquire(1))
                {
                    if (immediate.IsAcquired)
                    {
                        _metrics?.Request(DeezerMetrics.Passed);
                        return true;
                    }
                }

                var started = System.Diagnostics.Stopwatch.GetTimestamp();
                using var lease = await limiter.AcquireAsync(1, ct);
                if (lease.IsAcquired)
                {
                    _metrics?.Request(DeezerMetrics.Queued);
                    _metrics?.BudgetWait(System.Diagnostics.Stopwatch.GetElapsedTime(started));
                }
                else
                {
                    _metrics?.Request(DeezerMetrics.Refused);
                }

                return lease.IsAcquired;
            }
            catch (ObjectDisposedException)
            {
                // remplacé à chaud : on retente avec le nouveau
            }
        }

        // Deux remplacements à chaud en quelques millisecondes : l'appel passe sans être compté plutôt que d'être refusé à tort.
        return true;
    }

    public void Dispose()
    {
        _subscription?.Dispose();
        lock (_gate)
        {
            _disposed = true;
            _limiter?.Dispose();
            _limiter = null;
            _bulk?.Dispose();
            _bulk = null;
        }
    }
}

/// <summary>Le budget d'appels à Deezer est épuisé : l'appel n'est pas parti. Jamais réessayé (la résilience ne la traite pas).</summary>
public sealed class DeezerBudgetExhaustedException : Exception
{
    public DeezerBudgetExhaustedException()
        : base("Budget d'appels à l'API Deezer épuisé.")
    {
    }
}

/// <summary>
/// Compte chaque appel à l'API de Deezer (<see cref="DeezerOptions.BaseUrl"/>) dans le budget. Les téléchargements d'extraits sur le CDN
/// n'en font pas partie : autre hôte, autre quota. Posé après la résilience : un nouvel essai compte aussi.
/// </summary>
internal sealed class DeezerRequestBudgetHandler(
    DeezerRequestBudget budget, IOptionsMonitor<DeezerOptions> options, ILogger<DeezerRequestBudgetHandler> logger) : DelegatingHandler
{
    private static readonly long LogEveryTicks = TimeSpan.FromSeconds(10).Ticks;
    private long _lastLogTicks;

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        if (IsApiCall(request.RequestUri, options.CurrentValue.BaseUrl) && !await budget.TryAcquireAsync(cancellationToken))
        {
            LogThrottled();
            throw new DeezerBudgetExhaustedException();
        }

        return await base.SendAsync(request, cancellationToken);
    }

    internal static bool IsApiCall(Uri? requestUri, string baseUrl) =>
        requestUri is { IsAbsoluteUri: true }
        && Uri.TryCreate(baseUrl, UriKind.Absolute, out var api)
        && string.Equals(requestUri.Host, api.Host, StringComparison.OrdinalIgnoreCase);

    /// <summary>Un journal toutes les 10 s au plus : un budget épuisé refuse des centaines d'appels, un seul message dit assez.</summary>
    private void LogThrottled()
    {
        var now = Environment.TickCount64 * TimeSpan.TicksPerMillisecond;
        var last = Interlocked.Read(ref _lastLogTicks);
        if (now - last >= LogEveryTicks && Interlocked.CompareExchange(ref _lastLogTicks, now, last) == last)
            DeezerLog.BudgetExhausted(logger, options.CurrentValue.EffectiveRequestsPerWindow, options.CurrentValue.EffectiveRequestWindowSeconds);
    }
}
