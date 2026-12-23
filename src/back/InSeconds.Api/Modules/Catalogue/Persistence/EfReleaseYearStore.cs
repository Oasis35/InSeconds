using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Catalogue.Domain;
using Microsoft.EntityFrameworkCore;

namespace InSeconds.Api.Modules.Catalogue.Persistence;

public sealed class EfReleaseYearStore(InSecondsDbContext db) : IReleaseYearStore
{
    public async Task<IReadOnlyList<TrackReleaseYear>> FindAsync(IReadOnlyCollection<long> deezerTrackIds, CancellationToken ct) =>
        await db.Set<TrackReleaseYear>().AsNoTracking().Where(y => deezerTrackIds.Contains(y.DeezerTrackId)).ToListAsync(ct);

    public async Task<IReadOnlyList<PoolReleaseYear>> FindInPoolAsync(IReadOnlyCollection<long> deezerTrackIds, CancellationToken ct) =>
        await db.Set<Track>().Where(t => deezerTrackIds.Contains(t.DeezerTrackId))
            .Select(t => new PoolReleaseYear(t.DeezerTrackId, t.ReleaseYear, t.MusicBrainzCheckedAt != null))
            .ToListAsync(ct);

    public Task AddAsync(TrackReleaseYear year, CancellationToken ct) => db.Database.ExecuteSqlAsync(
        $"""
         INSERT INTO catalogue.track_release_years (deezer_track_id, isrc, deezer_year, created_at)
         VALUES ({year.DeezerTrackId}, {year.Isrc}, {year.DeezerYear}, {year.CreatedAt})
         ON CONFLICT (deezer_track_id) DO NOTHING
         """, ct);

    public Task SaveMusicBrainzAsync(TrackReleaseYear year, CancellationToken ct)
    {
        var (musicBrainzYear, checkedAt) = (year.MusicBrainzYear, year.MusicBrainzCheckedAt);
        return db.Set<TrackReleaseYear>().Where(y => y.DeezerTrackId == year.DeezerTrackId).ExecuteUpdateAsync(s => s
            .SetProperty(y => y.MusicBrainzYear, musicBrainzYear)
            .SetProperty(y => y.MusicBrainzCheckedAt, checkedAt), ct);
    }
}
