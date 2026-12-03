using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Catalogue.Domain;
using Microsoft.EntityFrameworkCore;

namespace InSeconds.Api.Modules.Catalogue.Persistence;

public sealed class EfCandidateVoteStore(InSecondsDbContext db) : ICandidateVoteStore
{
    // Espace de noms du verrou consultatif des votes (quatre lettres ASCII, comme ceux des autres modules).
    private const int VoteLockNamespace = 0x43_56_4F_54; // « CVOT »

    public async Task LockPlayerAsync(Guid playerId, CancellationToken ct) =>
        await db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock({VoteLockNamespace}, hashtext({playerId.ToString()}))", ct);

    public Task<CandidateVote?> FindVoteAsync(int candidateId, Guid playerId, CancellationToken ct) =>
        db.Set<CandidateVote>().FirstOrDefaultAsync(v => v.CandidateId == candidateId && v.PlayerId == playerId, ct);

    public async ValueTask AddVoteAsync(CandidateVote vote, CancellationToken ct) => await db.AddAsync(vote, ct);

    public Task<CandidateVoteHistory?> FindHistoryAsync(Guid playerId, long deezerTrackId, CancellationToken ct) =>
        db.Set<CandidateVoteHistory>().FirstOrDefaultAsync(h => h.PlayerId == playerId && h.DeezerTrackId == deezerTrackId, ct);

    public async ValueTask AddHistoryAsync(CandidateVoteHistory history, CancellationToken ct) => await db.AddAsync(history, ct);

    public async Task<IReadOnlyList<CandidateVoteHistory>> FindHistoryByDeezerIdsAsync(IReadOnlyCollection<long> deezerTrackIds, CancellationToken ct) =>
        await db.Set<CandidateVoteHistory>().Where(h => deezerTrackIds.Contains(h.DeezerTrackId)).ToListAsync(ct);
}
