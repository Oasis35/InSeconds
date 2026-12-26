using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Live.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace InSeconds.Api.Modules.Live.Persistence;

internal sealed class TrackVotesConfiguration : IEntityTypeConfiguration<TrackVotes>
{
    public void Configure(EntityTypeBuilder<TrackVotes> builder)
    {
        builder.ToTable("track_votes", DbSchemas.Live);
        builder.HasKey(v => v.TrackId);
        builder.Property(v => v.TrackId).ValueGeneratedNever();
        // Catalogue déclaré par le nom du type (aucune navigation entre modules) : un morceau supprimé emporte ses votes.
        builder.HasOne("InSeconds.Api.Modules.Catalogue.Domain.Track", navigationName: null).WithMany()
            .HasForeignKey(nameof(TrackVotes.TrackId)).OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class EfLiveVoteStore(InSecondsDbContext db) : ILiveVoteStore
{
    public async Task<IReadOnlyDictionary<int, TrackFeedback>> ListAsync(CancellationToken ct) =>
        await db.Set<TrackVotes>().AsNoTracking().Where(v => v.More > 0 || v.Less > 0).ToDictionaryAsync(v => v.TrackId, v => new TrackFeedback(v.More, v.Less), ct);

    public async Task ApplyAsync(VoteChange change, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(change);
        await db.Database.ExecuteSqlAsync(
            $"""
             INSERT INTO live.track_votes (track_id, more, less)
             VALUES ({change.TrackId}, GREATEST({change.MoreDelta}, 0), GREATEST({change.LessDelta}, 0))
             ON CONFLICT (track_id) DO UPDATE SET
                more = GREATEST(track_votes.more + {change.MoreDelta}, 0), less = GREATEST(track_votes.less + {change.LessDelta}, 0)
             """, ct);
    }
}
