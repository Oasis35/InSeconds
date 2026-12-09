using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Catalogue.Domain;
using Microsoft.EntityFrameworkCore;

namespace InSeconds.Api.Modules.Catalogue.Persistence;

public sealed class EfCandidateProposalStore(InSecondsDbContext db) : ICandidateProposalStore
{
    public async ValueTask AddAsync(CandidateProposal proposal, CancellationToken ct) => await db.AddAsync(proposal, ct);

    public async Task<IReadOnlyList<CandidateProposal>> FindByDeezerIdsAsync(IReadOnlyCollection<long> deezerTrackIds, CancellationToken ct) =>
        await db.Set<CandidateProposal>().Where(p => deezerTrackIds.Contains(p.DeezerTrackId)).ToListAsync(ct);

    public Task<CandidateProposal?> FindAsync(Guid playerId, long deezerTrackId, CancellationToken ct) =>
        db.Set<CandidateProposal>().FirstOrDefaultAsync(p => p.PlayerId == playerId && p.DeezerTrackId == deezerTrackId, ct);

    public async Task<IReadOnlyList<CandidateProposal>> ListActiveAsync(Guid playerId, int limit, CancellationToken ct) =>
        await db.Set<CandidateProposal>().AsNoTracking().Where(p => p.PlayerId == playerId && p.WithdrawnAt == null)
            .OrderByDescending(p => p.ProposedAt).ThenByDescending(p => p.Id).Take(limit).ToListAsync(ct);

    public Task<int> CountActiveAsync(Guid playerId, CancellationToken ct) =>
        db.Set<CandidateProposal>().CountAsync(p => p.PlayerId == playerId && p.WithdrawnAt == null, ct);

    public async Task<IReadOnlySet<long>> ActiveAmongAsync(Guid playerId, IReadOnlyCollection<long> deezerTrackIds, CancellationToken ct) =>
        (await db.Set<CandidateProposal>().AsNoTracking()
            .Where(p => p.PlayerId == playerId && p.WithdrawnAt == null && p.Outcome != ProposalOutcome.NoAction && p.Outcome != ProposalOutcome.Dismissed && deezerTrackIds.Contains(p.DeezerTrackId))
            .Select(p => p.DeezerTrackId).ToListAsync(ct)).ToHashSet();
}
