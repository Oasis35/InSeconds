namespace InSeconds.Api.Modules.Catalogue.Domain;

/// <summary>Les voix des contributeurs sur les candidats du sas, et leur historique durable.</summary>
public interface ICandidateVoteStore
{
    /// <summary>
    /// Réserve les votes de ce joueur jusqu'à la fin de la transaction (verrou consultatif) : deux votes simultanés du même compte (double clic,
    /// deux onglets) passent l'un après l'autre, le second remplace le premier au lieu d'échouer sur la clé.
    /// </summary>
    Task LockPlayerAsync(Guid playerId, CancellationToken ct);

    /// <summary>La voix de ce joueur sur ce candidat, suivie pour être modifiée.</summary>
    Task<CandidateVote?> FindVoteAsync(int candidateId, Guid playerId, CancellationToken ct);

    ValueTask AddVoteAsync(CandidateVote vote, CancellationToken ct);

    /// <summary>L'historique de ce joueur pour ce morceau, suivi pour être modifié.</summary>
    Task<CandidateVoteHistory?> FindHistoryAsync(Guid playerId, long deezerTrackId, CancellationToken ct);

    ValueTask AddHistoryAsync(CandidateVoteHistory history, CancellationToken ct);

    /// <summary>L'historique des votes de ces morceaux Deezer, suivi pour être modifié (la décision de l'admin se note sur chaque ligne).</summary>
    Task<IReadOnlyList<CandidateVoteHistory>> FindHistoryByDeezerIdsAsync(IReadOnlyCollection<long> deezerTrackIds, CancellationToken ct);
}
