namespace InSeconds.Api.Modules.Catalogue.Domain;

/// <summary>Les propositions des contributeurs (historique). Séparé du sas : une proposition survit à l'ajout ou à l'écart de son candidat.</summary>
public interface ICandidateProposalStore
{
    ValueTask AddAsync(CandidateProposal proposal, CancellationToken ct);

    /// <summary>Les propositions de ces morceaux Deezer, suivies pour être modifiées (la décision de l'admin se note sur chacune).</summary>
    Task<IReadOnlyList<CandidateProposal>> FindByDeezerIdsAsync(IReadOnlyCollection<long> deezerTrackIds, CancellationToken ct);

    /// <summary>La ligne de ce joueur pour ce morceau, annulée ou non, suivie pour être modifiée (une ligne par joueur et par morceau).</summary>
    Task<CandidateProposal?> FindAsync(Guid playerId, long deezerTrackId, CancellationToken ct);

    /// <summary>Ses envois actifs (non annulés), les plus récents d'abord, au plus <paramref name="limit"/>.</summary>
    Task<IReadOnlyList<CandidateProposal>> ListActiveAsync(Guid playerId, int limit, CancellationToken ct);

    /// <summary>Combien d'envois non annulés ce joueur a faits (lignes « sans suite » comprises : le plafond ne dépend pas du pool).</summary>
    Task<int> CountActiveAsync(Guid playerId, CancellationToken ct);

    /// <summary>Parmi ces morceaux Deezer, ceux que ce joueur a déjà envoyés (envois actifs, « sans suite » et écartés exclus : il peut les reproposer).</summary>
    Task<IReadOnlySet<long>> ActiveAmongAsync(Guid playerId, IReadOnlyCollection<long> deezerTrackIds, CancellationToken ct);
}
