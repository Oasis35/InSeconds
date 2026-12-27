using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Live.Domain;
using InSeconds.Api.Modules.Players.Contracts;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Npgsql;

namespace InSeconds.Api.Modules.Live.Persistence;

internal sealed class LiveAnswerConfiguration : IEntityTypeConfiguration<LiveAnswer>
{
    public void Configure(EntityTypeBuilder<LiveAnswer> builder)
    {
        builder.ToTable("answers", DbSchemas.Live);
        builder.HasKey(a => a.Id);
        builder.Property(a => a.ListenedSeconds).HasPrecision(4, 2);
        builder.HasIndex(a => new { a.PlayerId, a.PlayedAt });
        builder.HasIndex(a => a.PlayedAt);
        // En cascade : une réponse écrite pendant l'effacement de son joueur part avec lui, sans le faire échouer.
        builder.HasOne("InSeconds.Api.Modules.Players.Domain.Player", navigationName: null).WithMany()
            .HasForeignKey(nameof(LiveAnswer.PlayerId)).OnDelete(DeleteBehavior.Cascade);
        // Un morceau supprimé laisse la réponse sans nom : le trajet garde ses cinq morceaux.
        builder.HasOne("InSeconds.Api.Modules.Catalogue.Domain.Track", navigationName: null).WithMany()
            .HasForeignKey(nameof(LiveAnswer.TrackId)).OnDelete(DeleteBehavior.SetNull);
    }
}

internal sealed class LiveRecordConfiguration : IEntityTypeConfiguration<LiveRecord>
{
    public void Configure(EntityTypeBuilder<LiveRecord> builder)
    {
        builder.ToTable("records", DbSchemas.Live);
        builder.HasKey(r => r.PlayerId);
        builder.Property(r => r.PlayerId).ValueGeneratedNever();
        builder.HasOne("InSeconds.Api.Modules.Players.Domain.Player", navigationName: null).WithMany()
            .HasForeignKey(nameof(LiveRecord.PlayerId)).OnDelete(DeleteBehavior.Cascade);
    }
}

internal sealed class TrackTallyConfiguration : IEntityTypeConfiguration<TrackTally>
{
    public void Configure(EntityTypeBuilder<TrackTally> builder)
    {
        builder.ToTable("track_tallies", DbSchemas.Live);
        builder.HasKey(t => t.TrackId);
        builder.Property(t => t.TrackId).ValueGeneratedNever();
        builder.Property(t => t.ListenedSeconds).HasPrecision(12, 2);
        builder.HasOne("InSeconds.Api.Modules.Catalogue.Domain.Track", navigationName: null).WithMany()
            .HasForeignKey(nameof(TrackTally.TrackId)).OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class EfLiveResultStore(InSecondsDbContext db) : ILiveResultStore
{
    public async Task SaveAsync(PlayedTrack played, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(played);
        var result = played.Result;
        // Qui n'a rien écouté (téléphone en veille, page quittée) ne dit rien de la difficulté du morceau.
        if (result.ListenedSeconds > 0)
        {
            var found = result.ArtistCorrect || result.TitleCorrect ? 1 : 0;
            await UnlessGoneAsync(
                $"""
                 INSERT INTO live.track_tallies (track_id, answers, found, listened_seconds)
                 VALUES ({played.TrackId}, 1, {found}, {result.ListenedSeconds})
                 ON CONFLICT (track_id) DO UPDATE SET
                    answers = track_tallies.answers + 1, found = track_tallies.found + {found},
                    listened_seconds = track_tallies.listened_seconds + {result.ListenedSeconds}
                 """, ct);
        }

        if (played.TripScore is > 0 and var score)
        {
            await UnlessGoneAsync(
                $"""
                 INSERT INTO live.records (player_id, score, set_at) VALUES ({played.PlayerId}, {score}, {played.PlayedAt})
                 ON CONFLICT (player_id) DO UPDATE SET score = {score}, set_at = {played.PlayedAt} WHERE records.score < {score}
                 """, ct);
        }

        await UnlessGoneAsync(
            $"""
             INSERT INTO live.answers (player_id, trip_id, track_id, artist_correct, title_correct, score, listened_seconds, answered, played_at)
             VALUES ({played.PlayerId}, {played.TripId}, {played.TrackId}, {result.ArtistCorrect}, {result.TitleCorrect}, {result.Score}, {result.ListenedSeconds},
                     {result.Answered}, {played.PlayedAt})
             """, ct);
    }

    public Task<int?> FindRecordAsync(Guid playerId, CancellationToken ct) =>
        db.Set<LiveRecord>().Where(r => r.PlayerId == playerId).Select(r => (int?)r.Score).FirstOrDefaultAsync(ct);

    public Task<int> DeleteAnswersBeforeAsync(DateTimeOffset before, CancellationToken ct) =>
        db.Set<LiveAnswer>().Where(a => a.PlayedAt < before).ExecuteDeleteAsync(ct);

    /// <summary>Le joueur ou le morceau supprimé depuis qu'il a été joué : il n'y a plus rien à garder.</summary>
    private async Task UnlessGoneAsync(FormattableString sql, CancellationToken ct)
    {
        try
        {
            await db.Database.ExecuteSqlAsync(sql, ct);
        }
        catch (PostgresException exception) when (exception.SqlState == PostgresErrorCodes.ForeignKeyViolation)
        {
            // Voulu : rien à écrire.
        }
    }
}

/// <summary>Un morceau joué au live, dans la copie des données ; sans artiste ni titre s'il a été supprimé depuis.</summary>
public sealed record LiveAnswerExport(
    DateTimeOffset PlayedAt, Guid TripId, string? Artist, string? Title, bool Answered, bool ArtistFound, bool TitleFound, int Score, decimal ListenedSeconds);

public sealed record LiveRecordExport(int Score, DateTimeOffset SetAt);

public sealed record LiveDataExport(LiveRecordExport? Record, IReadOnlyList<LiveAnswerExport> Answers);

/// <summary>Le record et les réponses d'un joueur : leur copie et leur effacement (RGPD). Les totaux par morceau ne le connaissent pas, ils restent.</summary>
public sealed class LivePlayerData(InSecondsDbContext db, ITrackDirectory tracks) : IPlayerDataContributor
{
    public const string ModuleName = "live";

    public string Module => ModuleName;

    public async Task<object> ExportAsync(Guid playerId, CancellationToken ct)
    {
        var record = await db.Set<LiveRecord>().AsNoTracking().Where(r => r.PlayerId == playerId).Select(r => new LiveRecordExport(r.Score, r.SetAt)).FirstOrDefaultAsync(ct);
        var answers = await db.Set<LiveAnswer>().AsNoTracking().Where(a => a.PlayerId == playerId).OrderBy(a => a.PlayedAt).ThenBy(a => a.Id).ToListAsync(ct);
        var trackIds = answers.Where(a => a.TrackId is not null).Select(a => a.TrackId!.Value).Distinct().ToList();
        var names = trackIds.Count == 0 ? new Dictionary<int, TrackInfo>() : await tracks.GetAsync(trackIds, ct);
        return new LiveDataExport(record, [.. answers.Select(a =>
        {
            var track = a.TrackId is { } id ? names.GetValueOrDefault(id) : null;
            return new LiveAnswerExport(a.PlayedAt, a.TripId, track?.Artist, track?.DisplayTitle, a.Answered, a.ArtistCorrect, a.TitleCorrect, a.Score, a.ListenedSeconds);
        })]);
    }

    public async Task<int> DeleteAsync(Guid playerId, CancellationToken ct)
    {
        var trips = await db.Set<LiveAnswer>().Where(a => a.PlayerId == playerId).Select(a => a.TripId).Distinct().CountAsync(ct);
        await db.Set<LiveAnswer>().Where(a => a.PlayerId == playerId).ExecuteDeleteAsync(ct);
        await db.Set<LiveRecord>().Where(r => r.PlayerId == playerId).ExecuteDeleteAsync(ct);
        return trips;
    }
}
