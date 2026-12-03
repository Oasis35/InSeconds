using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Catalogue.Domain;
using Microsoft.EntityFrameworkCore;

namespace InSeconds.Api.Modules.Catalogue.Persistence;

public sealed class EfCandidateProposalStore(InSecondsDbContext db) : ICandidateProposalStore
{
    public async ValueTask AddAsync(CandidateProposal proposal, CancellationToken ct) => await db.AddAsync(proposal, ct);

    public async Task<IReadOnlyList<CandidateProposal>> FindByDeezerIdsAsync(IReadOnlyCollection<long> deezerTrackIds, CancellationToken ct) =>
        await db.Set<CandidateProposal>().Where(p => deezerTrackIds.Contains(p.DeezerTrackId)).ToListAsync(ct);

    public Task<bool> HasProposedAsync(Guid playerId, long deezerTrackId, CancellationToken ct) =>
        db.Set<CandidateProposal>().AnyAsync(p => p.PlayerId == playerId && p.DeezerTrackId == deezerTrackId, ct);
}
