using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Modules.Catalogue.Domain;
using Microsoft.EntityFrameworkCore;

namespace InSeconds.Api.Modules.Catalogue.Persistence;

/// <summary>
/// <see cref="ISuggestionIndex"/> dans <c>catalogue.answer_suggestions</c>. Chaque appel prend son propre contexte (une portée à lui) et n'écrit que par
/// du SQL direct : jamais la transaction d'une route, jamais de <c>SaveChanges</c>. L'horloge est le <see cref="TimeProvider"/> de l'API. Une panne de lecture
/// ou d'écriture est journalisée (sans texte saisi) et ignorée ; seule la purge laisse remonter l'erreur, pour que la tâche se retente.
/// </summary>
public sealed class PostgresSuggestionIndex(IServiceScopeFactory scopes, TimeProvider time, ILogger<PostgresSuggestionIndex> logger) : ISuggestionIndex
{
    /// <summary>Une ligne déjà connue n'est rafraîchie (rang, date) qu'une fois par jour : une recherche répétée ne coûte pas une écriture.</summary>
    private static readonly TimeSpan RefreshEvery = TimeSpan.FromDays(1);

    /// <summary>Valeur d'un rang absent dans le tableau envoyé à la base (un rang Deezer n'est jamais négatif).</summary>
    private const int NoRank = -1;

    public async Task<IReadOnlyList<SuggestionEntry>> SearchAsync(string query, int limit, CancellationToken ct)
    {
        var tokens = SuggestionText.Tokens(query);
        if (tokens.Length == 0)
            return [];

        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<InSecondsDbContext>();

            // Chaque mot saisi commence un mot de « artiste titre » (les mots normalisés ne contiennent ni % ni _ : aucun motif LIKE à échapper).
            var rows = await db.Database.SqlQuery<SuggestionRow>($"""
                SELECT s.artist, s.title, s.rank
                FROM catalogue.answer_suggestions s
                WHERE NOT EXISTS (
                    SELECT 1 FROM unnest({tokens}::text[]) AS t(tok)
                    WHERE (' ' || s.search_text) NOT LIKE '% ' || t.tok || '%')
                ORDER BY s.rank DESC NULLS LAST, s.last_seen_at DESC, s.key
                LIMIT {limit}
                """).ToListAsync(ct);
            return rows.Select(row => new SuggestionEntry(row.Artist, row.Title, row.Rank)).ToList();
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            CatalogueLog.SuggestionIndexUnavailable(logger, "read", ex.GetType().Name);
            return [];
        }
    }

    public async Task RememberAsync(IReadOnlyList<SuggestionEntry> entries, CancellationToken ct)
    {
        // Un morceau n'a qu'une ligne : deux variantes du même couple dans le même lot feraient échouer l'écriture (on garde le meilleur rang).
        var rows = entries
            .Select(entry => (Entry: entry, Artist: Truncate(entry.Artist), Title: Truncate(entry.Title)))
            .Select(x => (x.Entry, x.Artist, x.Title, Key: SuggestionText.Normalize(x.Artist) + "|" + SuggestionText.Normalize(x.Title)))
            .Where(x => x.Key.Length > 1 && x.Artist.Length > 0 && x.Title.Length > 0)
            .GroupBy(x => x.Key)
            .Select(group => group.OrderByDescending(x => x.Entry.Rank ?? NoRank).First())
            // Toujours dans le même ordre : deux recherches simultanées qui se recoupent ne prennent pas les verrous de ligne en sens inverse.
            .OrderBy(x => x.Key, StringComparer.Ordinal)
            .ToList();
        if (rows.Count == 0)
            return;

        var keys = rows.Select(x => x.Key).ToArray();
        var artists = rows.Select(x => x.Artist).ToArray();
        var titles = rows.Select(x => x.Title).ToArray();
        var searchTexts = rows.Select(x => SuggestionText.Normalize(x.Artist + " " + x.Title)).ToArray();
        var ranks = rows.Select(x => x.Entry.Rank ?? NoRank).ToArray();
        var now = time.GetUtcNow();
        var staleBefore = now - RefreshEvery;

        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<InSecondsDbContext>();
            await db.Database.ExecuteSqlAsync($"""
                INSERT INTO catalogue.answer_suggestions AS s (key, artist, title, search_text, rank, last_seen_at)
                SELECT k, a, t, st, NULLIF(r, {NoRank}), {now}
                FROM unnest({keys}::text[], {artists}::text[], {titles}::text[], {searchTexts}::text[], {ranks}::int[]) AS u(k, a, t, st, r)
                ON CONFLICT (key) DO UPDATE
                    SET artist = EXCLUDED.artist, title = EXCLUDED.title, search_text = EXCLUDED.search_text,
                        rank = COALESCE(EXCLUDED.rank, s.rank), last_seen_at = EXCLUDED.last_seen_at
                    WHERE s.last_seen_at < {staleBefore}
                """, ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            CatalogueLog.SuggestionIndexUnavailable(logger, "write", ex.GetType().Name);
        }
    }

    public async Task<SuggestionPurgeResult> PurgeAsync(int keepDays, int maxEntries, CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<InSecondsDbContext>();
        var cutoff = time.GetUtcNow().AddDays(-keepDays);

        var expired = await db.Database.ExecuteSqlAsync($"DELETE FROM catalogue.answer_suggestions WHERE last_seen_at < {cutoff}", ct);
        // Au-delà du plafond : on garde les plus récemment revues, à égalité les plus populaires.
        var overflow = await db.Database.ExecuteSqlAsync($"""
            DELETE FROM catalogue.answer_suggestions
            WHERE key IN (
                SELECT key FROM catalogue.answer_suggestions
                ORDER BY last_seen_at DESC, rank DESC NULLS LAST, key
                OFFSET {maxEntries})
            """, ct);
        return new SuggestionPurgeResult(expired, overflow);
    }

    private static string Truncate(string text)
    {
        var trimmed = text.Trim();
        return trimmed.Length > AnswerSuggestion.MaxTextLength ? trimmed[..AnswerSuggestion.MaxTextLength] : trimmed;
    }

    /// <summary>Les colonnes portent les noms en snake_case de la convention de nommage d'EF (<c>artist</c>, <c>title</c>, <c>rank</c>).</summary>
    private sealed record SuggestionRow(string Artist, string Title, int? Rank);
}
