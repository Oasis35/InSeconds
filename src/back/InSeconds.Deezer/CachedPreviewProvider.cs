using System.Collections.Concurrent;
using System.Globalization;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace InSeconds.Deezer;

/// <summary>
/// La mémoire des adresses d'extrait déjà demandées à Deezer (piège 14). Deezer signe chaque adresse pour 15 min et en écrit l'expiration
/// dans l'adresse elle-même (<c>hdnea=exp=&lt;secondes Unix&gt;</c>) : une adresse n'est gardée que tant qu'il lui reste au moins
/// <see cref="DeezerOptions.EffectivePreviewMinRemainingMinutes"/> minutes de validité (12 par défaut), pour qu'une partie qui la reçoit
/// puisse jouer ses cinq morceaux, et jamais plus de <see cref="MaxCacheMinutes"/> minutes. Sans date lisible, rien n'est gardé.
/// <para>
/// Le défi du jour a les mêmes morceaux pour tout le monde : sans cette mémoire, chaque joueur qui démarre coûte cinq appels, et mille
/// joueurs en dix minutes dépassent le quota de Deezer (50 requêtes par 5 s et par IP, piège 16). Les demandes simultanées du même morceau
/// n'en font qu'une. Mémoire seulement (jamais sur disque, jamais d'audio, piège 47), dans le cache dédié (piège 24) ; seules les adresses
/// trouvées sont gardées, jamais un « sans extrait » ni un échec.
/// </para>
/// </summary>
public sealed partial class PreviewUrlCache(
    DeezerCache cache, IOptionsMonitor<DeezerOptions> options, TimeProvider time, DeezerMetrics? metrics = null, ILogger<PreviewUrlCache>? logger = null)
{
    /// <summary>Plafond de la durée de garde, quelle que soit la date lue : une adresse d'une durée insolite ne reste pas des heures.</summary>
    public const int MaxCacheMinutes = 5;

    private const string KeyPrefix = "preview-url:";

    private readonly ConcurrentDictionary<long, Lazy<Task<PreviewLookup>>> _flights = new();
    private int _warnedWithoutExpiry;

    /// <summary>L'adresse du morceau : celle en mémoire si elle est encore assez valable, sinon <paramref name="fetch"/> (une seule demande à la fois par morceau).</summary>
    public async Task<PreviewLookup> GetAsync(long deezerTrackId, Func<CancellationToken, Task<PreviewLookup>> fetch, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(fetch);
        var current = options.CurrentValue;
        if (!current.PreviewCacheEnabled)
            return await fetch(ct);

        var key = KeyPrefix + deezerTrackId.ToString(CultureInfo.InvariantCulture);
        if (cache.Memory.TryGetValue(key, out PreviewLookup.Found? hit) && hit is not null)
        {
            metrics?.PreviewCache(DeezerMetrics.Hit);
            return hit;
        }

        // La demande partagée ne dépend pas de l'annulation du premier appelant : le délai du client HTTP la borne, chacun attend avec son propre jeton.
        var created = false;
        var flight = _flights.GetOrAdd(deezerTrackId, id =>
        {
            created = true;
            return new Lazy<Task<PreviewLookup>>(() => LoadAsync(id, key, fetch, current));
        });
        metrics?.PreviewCache(created ? DeezerMetrics.Miss : DeezerMetrics.Joined);
        return await flight.Value.WaitAsync(ct);
    }

    private async Task<PreviewLookup> LoadAsync(long deezerTrackId, string key, Func<CancellationToken, Task<PreviewLookup>> fetch, DeezerOptions current)
    {
        try
        {
            var lookup = await fetch(CancellationToken.None);
            // Une durée relative, pas une date : le cache la compte avec sa propre horloge, la même que celle qui a servi à la calculer.
            if (lookup is PreviewLookup.Found found)
            {
                if (KeepUntil(found.Url, current) is { } until && until - time.GetUtcNow() is { Ticks: > 0 } keep)
                {
                    cache.Memory.Set(key, found, new MemoryCacheEntryOptions { Size = 1, AbsoluteExpirationRelativeToNow = keep });
                    metrics?.PreviewCache(DeezerMetrics.Stored);
                }
                else
                {
                    metrics?.PreviewCache(DeezerMetrics.NotKept);
                    WarnOnceWithoutExpiry(found.Url);
                }
            }

            return lookup;
        }
        finally
        {
            _flights.TryRemove(deezerTrackId, out _);
        }
    }

    /// <summary>Un signal, une seule fois par démarrage : Deezer a peut-être changé le format de ses adresses, la mémoire ne garderait plus rien.</summary>
    private void WarnOnceWithoutExpiry(string url)
    {
        if (ExpiryOf(url) is null && logger is not null && Interlocked.Exchange(ref _warnedWithoutExpiry, 1) == 0)
            DeezerLog.PreviewWithoutExpiry(logger);
    }

    /// <summary>Jusqu'à quand garder cette adresse, ou <c>null</c> si elle n'a pas assez de validité (ou pas de date lisible).</summary>
    internal DateTimeOffset? KeepUntil(string url, DeezerOptions current)
    {
        if (ExpiryOf(url) is not { } expiry)
            return null;
        var now = time.GetUtcNow();
        var until = expiry - TimeSpan.FromMinutes(current.EffectivePreviewMinRemainingMinutes);
        var ceiling = now + TimeSpan.FromMinutes(MaxCacheMinutes);
        if (until > ceiling)
            until = ceiling;
        return until > now ? until : null;
    }

    /// <summary>L'expiration lue dans l'adresse signée (<c>hdnea=exp=…</c>), ou <c>null</c> si elle n'y est pas.</summary>
    internal static DateTimeOffset? ExpiryOf(string url)
    {
        if (string.IsNullOrEmpty(url) || ExpiryPattern().Match(url) is not { Success: true } match
            || !long.TryParse(match.Groups[1].Value, NumberStyles.None, CultureInfo.InvariantCulture, out var seconds))
        {
            return null;
        }

        try
        {
            return DateTimeOffset.FromUnixTimeSeconds(seconds);
        }
        catch (ArgumentOutOfRangeException)
        {
            return null;
        }
    }

    [GeneratedRegex(@"[?&~]hdnea=exp=(\d+)", RegexOptions.CultureInvariant)]
    private static partial Regex ExpiryPattern();
}

/// <summary>
/// <see cref="IPreviewProvider"/> avec la mémoire des adresses (<see cref="PreviewUrlCache"/>). C'est le port que tout le monde reçoit :
/// le client brut reste réservé à ce décorateur.
/// </summary>
public sealed class CachedPreviewProvider(IPreviewProvider inner, PreviewUrlCache cache) : IPreviewProvider
{
    public Task<PreviewLookup> GetPreviewAsync(long deezerTrackId, CancellationToken ct = default) =>
        cache.GetAsync(deezerTrackId, token => inner.GetPreviewAsync(deezerTrackId, token), ct);
}
