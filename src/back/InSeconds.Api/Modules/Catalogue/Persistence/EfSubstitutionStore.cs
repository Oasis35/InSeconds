using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Catalogue.Domain;
using Microsoft.EntityFrameworkCore;

namespace InSeconds.Api.Modules.Catalogue.Persistence;

public sealed class EfSubstitutionStore(InSecondsDbContext db) : ISubstitutionStore
{
    public async Task<IReadOnlyList<DeezerSubstitution>> FindActiveAsync(IReadOnlyCollection<long> originalIds, CancellationToken ct) =>
        originalIds.Count == 0
            ? []
            : await db.Set<DeezerSubstitution>().AsNoTracking()
                .Where(s => s.Status == SubstitutionStatus.Active && originalIds.Contains(s.OriginalDeezerTrackId)).ToListAsync(ct);

    public async Task<IReadOnlyList<DeezerSubstitution>> FindRejectedAsync(IReadOnlyCollection<long> originalIds, CancellationToken ct) =>
        originalIds.Count == 0
            ? []
            : await db.Set<DeezerSubstitution>().AsNoTracking()
                .Where(s => s.Status == SubstitutionStatus.Rejected && originalIds.Contains(s.OriginalDeezerTrackId)).ToListAsync(ct);

    public async Task<IReadOnlySet<long>> FindKnownOriginalsAsync(IReadOnlyCollection<long> originalIds, CancellationToken ct) =>
        originalIds.Count == 0
            ? new HashSet<long>()
            : (await db.Set<DeezerSubstitution>().AsNoTracking().Where(s => originalIds.Contains(s.OriginalDeezerTrackId))
                .Select(s => s.OriginalDeezerTrackId).Distinct().ToListAsync(ct)).ToHashSet();

    public async Task<IReadOnlySet<long>> FindActiveReplacementsAsync(IReadOnlyCollection<long> ids, CancellationToken ct) =>
        ids.Count == 0
            ? new HashSet<long>()
            : (await db.Set<DeezerSubstitution>().AsNoTracking().Where(s => s.Status == SubstitutionStatus.Active && ids.Contains(s.ReplacementDeezerTrackId))
                .Select(s => s.ReplacementDeezerTrackId).Distinct().ToListAsync(ct)).ToHashSet();

    // Insertion directe, sans SaveChanges : un conflit (couple déjà connu, refusé compris, ou original déjà remplacé) n'est pas une erreur.
    public async Task<bool> AddIfAbsentAsync(DeezerSubstitution s, CancellationToken ct) =>
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO catalogue.deezer_substitutions
                (original_deezer_track_id, original_artist, original_title, original_duration_seconds,
                 replacement_deezer_track_id, replacement_artist, replacement_title, replacement_album_id, replacement_duration_seconds,
                 isrc, kind, origin, status, found_by, match_reasons, created_at, last_read_at)
            VALUES
                ({s.OriginalDeezerTrackId}, {s.OriginalArtist}, {s.OriginalTitle}, {s.OriginalDurationSeconds},
                 {s.ReplacementDeezerTrackId}, {s.ReplacementArtist}, {s.ReplacementTitle}, {s.ReplacementAlbumId}, {s.ReplacementDurationSeconds},
                 {s.Isrc}, {(short)s.Kind}, {(short)s.Origin}, {(short)s.Status}, {s.FoundBy}, {s.MatchReasons}, {s.CreatedAt}, {s.LastReadAt})
            ON CONFLICT DO NOTHING
            """, ct) > 0;

    public async Task TouchReadAsync(IReadOnlyCollection<long> originalIds, DateTimeOffset now, CancellationToken ct)
    {
        if (originalIds.Count == 0)
            return;

        var stale = now.AddDays(-1);
        await db.Set<DeezerSubstitution>()
            .Where(s => s.Status == SubstitutionStatus.Active && originalIds.Contains(s.OriginalDeezerTrackId) && s.LastReadAt < stale)
            .ExecuteUpdateAsync(u => u.SetProperty(s => s.LastReadAt, now), ct);
    }

    // Les transitions (actif vers refusé, date de lecture) vivent ici, en SQL direct : elles n'appellent rien d'externe mais restent hors de la transaction d'un handler, comme l'insertion.
    public async Task<bool> RejectAsync(long originalId, DateTimeOffset now, CancellationToken ct) =>
        await db.Set<DeezerSubstitution>().Where(s => s.Status == SubstitutionStatus.Active && s.OriginalDeezerTrackId == originalId)
            .ExecuteUpdateAsync(u => u.SetProperty(s => s.Status, SubstitutionStatus.Rejected).SetProperty(s => s.RejectedAt, now).SetProperty(s => s.DecidedAt, now), ct) > 0;

    public Task<int> PurgeDormantAsync(DateTimeOffset cutoff, CancellationToken ct) =>
        db.Set<DeezerSubstitution>().Where(s => s.Status == SubstitutionStatus.Active && s.Decision == SubstitutionDecision.Unreviewed && s.LastReadAt < cutoff).ExecuteDeleteAsync(ct);
}
