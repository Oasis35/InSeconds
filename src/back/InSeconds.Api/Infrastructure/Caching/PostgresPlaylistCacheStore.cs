using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Deezer;
using Microsoft.EntityFrameworkCore;

namespace InSeconds.Api.Infrastructure.Caching;

/// <summary>
/// <see cref="IPlaylistCacheStore"/> dans <c>infra.deezer_cache</c>. Chaque appel prend son propre contexte (une portée à lui) : une écriture du cache ne
/// partage jamais la transaction d'un handler, ni ne la fait échouer. Les instants sont ceux de la base (<c>now()</c>), pas de l'horloge de l'API : ce sont
/// des durées relatives entre deux instants de la même base. Une panne est journalisée et ignorée : le cache n'est qu'un raccourci.
/// </summary>
public sealed class PostgresPlaylistCacheStore(IServiceScopeFactory scopes, ILogger<PostgresPlaylistCacheStore> logger) : IPlaylistCacheStore
{
    /// <summary>Intervalle minimal entre deux mises à jour de la date de dernière lecture d'une même entrée.</summary>
    private static readonly TimeSpan TouchEvery = TimeSpan.FromHours(1);

    public async Task<StoredCacheEntry?> GetAsync(string key, TimeSpan sliding, TimeSpan max, CancellationToken ct = default)
    {
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<InSecondsDbContext>();
            var slidingSeconds = sliding.TotalSeconds;
            var maxSeconds = max.TotalSeconds;
            var touchSeconds = TouchEvery.TotalSeconds;

            var row = await db.Database
                .SqlQuery<CacheRow>($"""
                    SELECT value::text AS json, extract(epoch FROM now() - written_at)::float8 AS age_seconds,
                           (last_read_at < now() - make_interval(secs => {touchSeconds})) AS stale
                    FROM infra.deezer_cache
                    WHERE key = {key}
                      AND last_read_at > now() - make_interval(secs => {slidingSeconds})
                      AND written_at > now() - make_interval(secs => {maxSeconds})
                    """)
                .FirstOrDefaultAsync(ct);
            if (row is null)
                return null;

            if (row.Stale)
                await db.Database.ExecuteSqlAsync($"UPDATE infra.deezer_cache SET last_read_at = now() WHERE key = {key}", ct);

            return new StoredCacheEntry(row.Json, TimeSpan.FromSeconds(row.AgeSeconds));
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            CachingLog.StoreFailed(logger, ex, "read");
            return null;
        }
    }

    public Task SetAsync(string key, string json, TimeSpan sliding, TimeSpan max, CancellationToken ct = default) =>
        SetAsync(key, json, sliding, max, TimeSpan.Zero, ct);

    public async Task<StoredCacheEntry?> GetStaleAsync(string key, TimeSpan max, TimeSpan stale, CancellationToken ct = default)
    {
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<InSecondsDbContext>();
            var keepSeconds = (max + stale).TotalSeconds;

            // Sans la fenêtre glissante : une liste périmée que personne n'a relue depuis longtemps vaut quand même mieux qu'une attente (jusqu'à la conservation).
            var row = await db.Database
                .SqlQuery<CacheRow>($"""
                    SELECT value::text AS json, extract(epoch FROM now() - written_at)::float8 AS age_seconds, false AS stale
                    FROM infra.deezer_cache
                    WHERE key = {key} AND written_at > now() - make_interval(secs => {keepSeconds})
                    """)
                .FirstOrDefaultAsync(ct);
            return row is null ? null : new StoredCacheEntry(row.Json, TimeSpan.FromSeconds(row.AgeSeconds));
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            CachingLog.StoreFailed(logger, ex, "read-stale");
            return null;
        }
    }

    public async Task SetAsync(string key, string json, TimeSpan sliding, TimeSpan max, TimeSpan stale, CancellationToken ct = default)
    {
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<InSecondsDbContext>();
            var slidingSeconds = sliding.TotalSeconds;
            var maxSeconds = max.TotalSeconds;
            var keepSeconds = (max + stale).TotalSeconds;
            var keepStale = stale > TimeSpan.Zero;

            await db.Database.ExecuteSqlAsync($"""
                INSERT INTO infra.deezer_cache (key, value, written_at, last_read_at)
                VALUES ({key}, {json}::jsonb, now(), now())
                ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, written_at = now(), last_read_at = now()
                """, ct);

            // La purge : à chaque écriture (rare : un échec de cache), sans tâche planifiée. Sans conservation, la table ne garde que les playlists lues récemment ;
            // avec, une ligne reste jusqu'à son plafond plus la conservation (pour être servie périmée), puis s'en va.
            await db.Database.ExecuteSqlAsync($"""
                DELETE FROM infra.deezer_cache
                WHERE written_at < now() - make_interval(secs => {keepSeconds})
                   OR (NOT {keepStale} AND last_read_at < now() - make_interval(secs => {slidingSeconds}))
                """, ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            CachingLog.StoreFailed(logger, ex, "write");
        }
    }

    public async Task ClearAsync(CancellationToken ct = default)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<InSecondsDbContext>();
        await db.Database.ExecuteSqlAsync($"DELETE FROM infra.deezer_cache", ct);
    }

    public async Task RemoveByPrefixAsync(string keyPrefix, CancellationToken ct = default)
    {
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<InSecondsDbContext>();
            // starts_with : le préfixe est une clé, jamais un motif LIKE.
            await db.Database.ExecuteSqlAsync($"DELETE FROM infra.deezer_cache WHERE starts_with(key, {keyPrefix})", ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            CachingLog.StoreFailed(logger, ex, "remove");
        }
    }

    /// <summary>Les colonnes portent les noms en snake_case de la convention de nommage d'EF (<c>json</c>, <c>age_seconds</c>, <c>stale</c>).</summary>
    private sealed record CacheRow(string Json, double AgeSeconds, bool Stale);
}

internal static partial class CachingLog
{
    [LoggerMessage(EventId = 1320, Level = LogLevel.Warning, Message = "Cache Deezer en base indisponible ({Operation}), la lecture continue sans lui")]
    public static partial void StoreFailed(ILogger logger, Exception exception, string operation);
}
