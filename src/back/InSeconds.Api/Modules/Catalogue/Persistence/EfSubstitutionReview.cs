using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Catalogue.Domain;
using Microsoft.EntityFrameworkCore;

namespace InSeconds.Api.Modules.Catalogue.Persistence;

public sealed class EfSubstitutionReview(InSecondsDbContext db) : ISubstitutionReview
{
    /// <summary>Un écart au-delà duquel une ligne compte parmi les plus risquées d'un échantillon.</summary>
    private const int RiskyGapSeconds = 10;

    public async Task<SubstitutionReviewPage> ListAsync(SubstitutionReviewQuery query, CancellationToken ct)
    {
        var all = db.Set<DeezerSubstitution>().AsNoTracking();
        // Les titres d'une playlist : les compteurs, l'échantillon et la liste ne parlent plus que d'eux.
        if (query.OriginalIds is { } scope)
        {
            var originals = scope.ToArray();
            all = all.Where(s => originals.Contains(s.OriginalDeezerTrackId));
        }

        var counts = new SubstitutionReviewCounts(
            await all.CountAsync(s => s.Status == SubstitutionStatus.Active && s.Decision == SubstitutionDecision.Unreviewed, ct),
            await all.CountAsync(s => s.Status == SubstitutionStatus.Active && s.Decision == SubstitutionDecision.Confirmed, ct),
            await all.CountAsync(s => s.Status == SubstitutionStatus.Rejected, ct),
            await all.CountAsync(s => s.Status == SubstitutionStatus.Active && s.Decision == SubstitutionDecision.Chosen, ct),
            await all.CountAsync(s => s.Status == SubstitutionStatus.Active && s.Kind == Contracts.SubstitutionKind.CloseVersion, ct));

        if (query.SampleSize is { } size)
        {
            var toReview = all.Where(s => s.Status == SubstitutionStatus.Active && s.Decision == SubstitutionDecision.Unreviewed);
            var risky = await toReview
                .Where(s => s.Kind == Contracts.SubstitutionKind.CloseVersion || (s.OriginalDurationSeconds != null && s.ReplacementDurationSeconds != null && Math.Abs(s.ReplacementDurationSeconds.Value - s.OriginalDurationSeconds.Value) > RiskyGapSeconds))
                .OrderByDescending(s => s.Kind).ThenByDescending(GapOrder).Take(size).ToListAsync(ct);
            var rows = risky;
            if (risky.Count < size)
            {
                var ids = risky.Select(r => r.Id).ToList();
                rows = [.. risky, .. await toReview.Where(s => !ids.Contains(s.Id)).OrderBy(_ => EF.Functions.Random()).Take(size - risky.Count).ToListAsync(ct)];
            }

            return new SubstitutionReviewPage(rows, rows.Count, counts);
        }

        var filtered = Filter(all, query);
        var total = await filtered.CountAsync(ct);
        var ordered = query.Sort == SubstitutionReviewSort.Recent
            ? filtered.OrderByDescending(s => s.CreatedAt).ThenBy(s => s.Id)
            : filtered.OrderByDescending(s => s.Kind).ThenByDescending(GapOrder).ThenByDescending(s => s.CreatedAt).ThenBy(s => s.Id);
        var page = await ordered.Skip((query.Page - 1) * query.PageSize).Take(query.PageSize).ToListAsync(ct);
        return new SubstitutionReviewPage(page, total, counts);
    }

    private static IQueryable<DeezerSubstitution> Filter(IQueryable<DeezerSubstitution> source, SubstitutionReviewQuery q)
    {
        source = q.View switch
        {
            SubstitutionReviewView.ToReview => source.Where(s => s.Status == SubstitutionStatus.Active && s.Decision == SubstitutionDecision.Unreviewed),
            SubstitutionReviewView.Reviewed => source.Where(s => s.Status == SubstitutionStatus.Active && s.Decision == SubstitutionDecision.Confirmed),
            SubstitutionReviewView.Rejected => source.Where(s => s.Status == SubstitutionStatus.Rejected),
            SubstitutionReviewView.Chosen => source.Where(s => s.Status == SubstitutionStatus.Active && s.Decision == SubstitutionDecision.Chosen),
            _ => source,
        };
        if (q.Kind is { } kind)
            source = source.Where(s => (int)s.Kind == kind);
        if (q.Origin is { } origin)
            source = source.Where(s => (int)s.Origin == origin);
        if (q.MinGapSeconds is { } gap)
            source = source.Where(s => s.OriginalDurationSeconds != null && s.ReplacementDurationSeconds != null && Math.Abs(s.ReplacementDurationSeconds.Value - s.OriginalDurationSeconds.Value) >= gap);
        if (!string.IsNullOrWhiteSpace(q.Text))
        {
            // Piège 28 : « Artiste Titre » doit trouver, pas seulement l'artiste ou le titre.
            var pattern = $"%{q.Text.Trim().Replace("\\", "\\\\", StringComparison.Ordinal).Replace("%", "\\%", StringComparison.Ordinal).Replace("_", "\\_", StringComparison.Ordinal)}%";
            source = source.Where(s =>
                EF.Functions.ILike(s.OriginalArtist + " " + s.OriginalTitle, pattern) || EF.Functions.ILike(s.ReplacementArtist + " " + s.ReplacementTitle, pattern));
        }

        return source;
    }

    /// <summary>L'écart de durée, 0 quand l'une des deux durées est inconnue.</summary>
    private static readonly System.Linq.Expressions.Expression<Func<DeezerSubstitution, int>> GapOrder = s =>
        s.OriginalDurationSeconds != null && s.ReplacementDurationSeconds != null ? Math.Abs(s.ReplacementDurationSeconds.Value - s.OriginalDurationSeconds.Value) : 0;

    public Task<DeezerSubstitution?> FindAsync(long id, CancellationToken ct) => db.Set<DeezerSubstitution>().AsNoTracking().FirstOrDefaultAsync(s => s.Id == id, ct);

    public async Task<bool> ConfirmAsync(long id, DateTimeOffset now, CancellationToken ct) =>
        await db.Set<DeezerSubstitution>().Where(s => s.Id == id && s.Status == SubstitutionStatus.Active)
            .ExecuteUpdateAsync(u => u.SetProperty(s => s.Decision, s => s.Decision == SubstitutionDecision.Chosen ? SubstitutionDecision.Chosen : SubstitutionDecision.Confirmed).SetProperty(s => s.DecidedAt, now), ct) > 0;

    public async Task<bool> RejectAsync(long id, DateTimeOffset now, CancellationToken ct) =>
        await db.Set<DeezerSubstitution>().Where(s => s.Id == id && s.Status == SubstitutionStatus.Active)
            .ExecuteUpdateAsync(u => u.SetProperty(s => s.Status, SubstitutionStatus.Rejected).SetProperty(s => s.RejectedAt, now).SetProperty(s => s.DecidedAt, now), ct) > 0;

    public async Task<bool> ChooseAsync(DeezerSubstitution current, DeezerSubstitution chosen, DateTimeOffset now, CancellationToken ct)
    {
        // Le même couple que celui d'aujourd'hui : rien à refuser, seule la décision change.
        if (current.Status == SubstitutionStatus.Active && current.ReplacementDeezerTrackId == chosen.ReplacementDeezerTrackId)
        {
            return await db.Set<DeezerSubstitution>().Where(s => s.Id == current.Id && s.Status == SubstitutionStatus.Active)
                .ExecuteUpdateAsync(u => u.SetProperty(s => s.Decision, SubstitutionDecision.Chosen).SetProperty(s => s.DecidedAt, now), ct) > 0;
        }

        // Une ligne active qu'un autre admin vient de décider : rien n'est changé (comme confirmer ou refuser).
        if (current.Status == SubstitutionStatus.Active && !await RejectAsync(current.Id, now, ct))
            return false;

        // Un couple déjà connu (refusé auparavant) est rétabli, jamais doublé : l'admin le choisit lui-même. Le refus et l'insertion partent dans la transaction de la route.
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO catalogue.deezer_substitutions
                (original_deezer_track_id, original_artist, original_title, original_duration_seconds,
                 replacement_deezer_track_id, replacement_artist, replacement_title, replacement_album_id, replacement_duration_seconds,
                 isrc, kind, origin, status, decision, decided_at, found_by, match_reasons, created_at, last_read_at)
            VALUES
                ({chosen.OriginalDeezerTrackId}, {chosen.OriginalArtist}, {chosen.OriginalTitle}, {chosen.OriginalDurationSeconds},
                 {chosen.ReplacementDeezerTrackId}, {chosen.ReplacementArtist}, {chosen.ReplacementTitle}, {chosen.ReplacementAlbumId}, {chosen.ReplacementDurationSeconds},
                 {chosen.Isrc}, {(short)chosen.Kind}, {(short)chosen.Origin}, {(short)SubstitutionStatus.Active}, {(short)SubstitutionDecision.Chosen}, {now}, {(short?)null}, {chosen.MatchReasons}, {now}, {now})
            ON CONFLICT (original_deezer_track_id, replacement_deezer_track_id) DO UPDATE SET
                status = 0, rejected_at = NULL, decision = 2, decided_at = EXCLUDED.decided_at, last_read_at = EXCLUDED.last_read_at,
                kind = EXCLUDED.kind, isrc = EXCLUDED.isrc, match_reasons = EXCLUDED.match_reasons, found_by = NULL
            """, ct);
        return true;
    }

    // La garde « aucun autre remplacement actif pour cet original » est dans l'UPDATE même : l'index unique partiel refuserait de toute façon, mais une erreur de base n'est pas une réponse.
    public async Task<bool> RestoreAsync(long id, DateTimeOffset now, CancellationToken ct) =>
        await db.Set<DeezerSubstitution>()
            .Where(s => s.Id == id && s.Status == SubstitutionStatus.Rejected
                && !db.Set<DeezerSubstitution>().Any(o => o.OriginalDeezerTrackId == s.OriginalDeezerTrackId && o.Status == SubstitutionStatus.Active))
            .ExecuteUpdateAsync(u => u.SetProperty(s => s.Status, SubstitutionStatus.Active).SetProperty(s => s.RejectedAt, (DateTimeOffset?)null)
                .SetProperty(s => s.Decision, SubstitutionDecision.Unreviewed).SetProperty(s => s.DecidedAt, now).SetProperty(s => s.LastReadAt, now), ct) > 0;
}
