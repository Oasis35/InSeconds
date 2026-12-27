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

public sealed class EfLiveVoteStore(InSecondsDbContext db) : ILiveVoteStore, ITrackFeedback
{
    public async Task<IReadOnlyDictionary<int, TrackFeedback>> ListAsync(CancellationToken ct) =>
        await db.Set<TrackVotes>().AsNoTracking().Where(v => v.More > 0 || v.Less > 0).ToDictionaryAsync(v => v.TrackId, v => new TrackFeedback(Math.Max(0, v.More), Math.Max(0, v.Less)), ct);

    public async Task<IReadOnlyDictionary<int, TrackTotals>> ListTotalsAsync(CancellationToken ct) =>
        await db.Set<TrackTally>().AsNoTracking().ToDictionaryAsync(t => t.TrackId, t => new TrackTotals(t.Answers, t.Found, t.ListenedSeconds), ct);

    public async Task ApplyAsync(VoteChange change, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(change);
        // Les écarts tels quels, même sous zéro : deux votes qui se croisent se compensent quel que soit leur ordre. La lecture, elle, part de zéro.
        await db.Database.ExecuteSqlAsync(
            $"""
             INSERT INTO live.track_votes (track_id, more, less)
             VALUES ({change.TrackId}, {change.MoreDelta}, {change.LessDelta})
             ON CONFLICT (track_id) DO UPDATE SET
                more = track_votes.more + {change.MoreDelta}, less = track_votes.less + {change.LessDelta}
             """, ct);
    }
}
