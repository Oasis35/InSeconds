using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Live.Application;
using InSeconds.Api.Modules.Live.Domain;
using InSeconds.Api.Modules.Players.Contracts;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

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

public sealed class EfLiveResultStore(InSecondsDbContext db) : ILiveResultStore, ILiveStandingsQueries, ITrackDifficulty
{
    /// <summary>Bien plus que la durée d'un trajet, absences comprises.</summary>
    private static readonly TimeSpan TripMargin = TimeSpan.FromHours(3);

    /// <summary>Une seule instruction : tout est gardé, ou rien. Un joueur ou un morceau supprimé depuis qu'il a été joué est écarté à la lecture, sans erreur SQL.</summary>
    public async Task SaveAsync(PlayedTrack played, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(played);
        var result = played.Result;
        var found = played.Found ? 1 : 0;
        var record = played.RecordCandidate;
        await db.Database.ExecuteSqlAsync(
            $"""
             WITH track AS (SELECT id FROM catalogue.tracks WHERE id = {played.TrackId}),
             player AS (SELECT id FROM players.players WHERE id = {played.PlayerId}),
             tally AS (
                INSERT INTO live.track_tallies (track_id, answers, found, listened_seconds)
                SELECT id, 1, {found}, {result.ListenedSeconds} FROM track WHERE {played.CountsForDifficulty}
                ON CONFLICT (track_id) DO UPDATE SET
                    answers = track_tallies.answers + 1, found = track_tallies.found + excluded.found,
                    listened_seconds = track_tallies.listened_seconds + excluded.listened_seconds),
             record AS (
                INSERT INTO live.records (player_id, score, set_at)
                SELECT id, {record ?? 0}, {played.PlayedAt} FROM player WHERE {record is not null}
                ON CONFLICT (player_id) DO UPDATE SET score = excluded.score, set_at = excluded.set_at WHERE records.score < excluded.score)
             INSERT INTO live.answers (player_id, trip_id, track_id, artist_correct, title_correct, score, listened_seconds, answered, played_at)
             SELECT id, {played.TripId}, (SELECT id FROM track), {result.ArtistCorrect}, {result.TitleCorrect}, {result.Score}, {result.ListenedSeconds},
                    {result.Answered}, {played.PlayedAt}
             FROM player
             """, ct);
    }

    public async Task<IReadOnlyDictionary<int, TrackTotals>> ListTotalsAsync(CancellationToken ct) =>
        await db.Set<TrackTally>().AsNoTracking().ToDictionaryAsync(t => t.TrackId, t => new TrackTotals(t.Answers, t.Found, t.ListenedSeconds), ct);

    public Task<int?> FindRecordAsync(Guid playerId, CancellationToken ct) =>
        db.Set<LiveRecord>().Where(r => r.PlayerId == playerId).Select(r => (int?)r.Score).FirstOrDefaultAsync(ct);

    public async Task<IReadOnlyList<BestTrip>> ListBestTripsAsync(DateTimeOffset since, IReadOnlyCollection<Guid>? players, CancellationToken ct)
    {
        var everyone = players is null;
        Guid[] ids = players is null ? [] : [.. players];
        // Un trajet à cheval sur le début de la période compte par sa fin : ses premiers morceaux se cherchent un peu avant.
        var from = since - TripMargin;
        return await db.Database.SqlQuery<BestTrip>(
            $"""
             SELECT DISTINCT ON (t.player_id) t.player_id, t.score, t.ended_at
             FROM (
                SELECT player_id, sum(score)::int AS score, max(played_at) AS ended_at
                FROM live.answers
                WHERE played_at >= {from} AND ({everyone} OR player_id = ANY({ids}))
                GROUP BY player_id, trip_id
                HAVING count(*) = {LiveTrain.StopsPerTrip} AND max(played_at) >= {since}) t
             ORDER BY t.player_id, t.score DESC, t.ended_at
             """).ToListAsync(ct);
    }

    public async Task<double?> FindFoundRateAsync(int trackId, int atLeast, CancellationToken ct) =>
        await db.Set<TrackTally>().Where(t => t.TrackId == trackId && t.Answers >= atLeast).Select(t => (double?)t.Found / t.Answers).FirstOrDefaultAsync(ct);

    public Task<int> DeleteAnswersBeforeAsync(DateTimeOffset before, CancellationToken ct) =>
        db.Set<LiveAnswer>().Where(a => a.PlayedAt < before).ExecuteDeleteAsync(ct);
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
