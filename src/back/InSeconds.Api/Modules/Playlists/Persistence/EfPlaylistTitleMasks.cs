using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Playlists.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace InSeconds.Api.Modules.Playlists.Persistence;

internal sealed class PlaylistTitleMaskConfiguration : IEntityTypeConfiguration<PlaylistTitleMask>
{
    public void Configure(EntityTypeBuilder<PlaylistTitleMask> builder)
    {
        builder.ToTable("title_masks", DbSchemas.Playlists);
        builder.HasKey(m => m.PlaylistId);
        builder.Property(m => m.PlaylistId).ValueGeneratedNever();
    }
}

public sealed class EfPlaylistTitleMasks(InSecondsDbContext db) : IPlaylistTitleMasks
{
    public async Task<IReadOnlySet<long>> AmongAsync(IReadOnlyCollection<long> playlistIds, CancellationToken ct)
    {
        if (playlistIds.Count == 0)
            return new HashSet<long>();
        long[] ids = [.. playlistIds.Distinct()];
        return (await db.Set<PlaylistTitleMask>().AsNoTracking().Where(m => ids.Contains(m.PlaylistId)).Select(m => m.PlaylistId).ToListAsync(ct)).ToHashSet();
    }

    public Task MaskAsync(long playlistId, DateTimeOffset now, CancellationToken ct) =>
        db.Database.ExecuteSqlAsync($"INSERT INTO playlists.title_masks (playlist_id, masked_at) VALUES ({playlistId}, {now}) ON CONFLICT (playlist_id) DO NOTHING", ct);

    public Task UnmaskAsync(long playlistId, CancellationToken ct) =>
        db.Set<PlaylistTitleMask>().Where(m => m.PlaylistId == playlistId).ExecuteDeleteAsync(ct);

    public Task DeleteOrphansAsync(CancellationToken ct) =>
        db.Set<PlaylistTitleMask>()
            .Where(m => !db.Set<Challenge>().Any(c => c.PlaylistId == m.PlaylistId) && !db.Set<PlaylistSource>().Any(s => s.PlaylistId == m.PlaylistId))
            .ExecuteDeleteAsync(ct);
}
