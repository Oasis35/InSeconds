namespace InSeconds.Api.Modules.Catalogue.Domain;

/// <summary>Les propositions des contributeurs (historique). Séparé du sas : une proposition survit à l'ajout ou à l'écart de son candidat.</summary>
public interface ICandidateProposalStore
{
    ValueTask AddAsync(CandidateProposal proposal, CancellationToken ct);

    /// <summary>Les propositions de ces morceaux Deezer, suivies pour être modifiées (la décision de l'admin se note sur chacune).</summary>
    Task<IReadOnlyList<CandidateProposal>> FindByDeezerIdsAsync(IReadOnlyCollection<long> deezerTrackIds, CancellationToken ct);

    /// <summary>Ce joueur a-t-il déjà proposé ce morceau (une proposition par joueur et par morceau) ?</summary>
    Task<bool> HasProposedAsync(Guid playerId, long deezerTrackId, CancellationToken ct);
}
