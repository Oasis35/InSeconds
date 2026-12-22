namespace InSeconds.Api.Modules.Catalogue.Domain;

/// <summary>Les remplacements d'extraits. Les écritures partent tout de suite (SQL direct) : la recherche appelle Deezer, jamais sous la transaction d'un handler.</summary>
public interface ISubstitutionStore
{
    /// <summary>Les remplacements actifs de ces originaux.</summary>
    Task<IReadOnlyList<DeezerSubstitution>> FindActiveAsync(IReadOnlyCollection<long> originalIds, CancellationToken ct);

    /// <summary>Les lignes refusées de ces originaux (toutes, un original peut en avoir eu plusieurs).</summary>
    Task<IReadOnlyList<DeezerSubstitution>> FindRejectedAsync(IReadOnlyCollection<long> originalIds, CancellationToken ct);

    /// <summary>Les originaux qui ont déjà une ligne, active ou refusée : ils ne sont pas cherchés de nouveau.</summary>
    Task<IReadOnlySet<long>> FindKnownOriginalsAsync(IReadOnlyCollection<long> originalIds, CancellationToken ct);

    /// <summary>Parmi ces identifiants, ceux qui sont déjà la version jouable d'un autre titre (remplacement actif) : on ne leur cherche pas de remplaçant, pour ne jamais former de chaîne A, B, C.</summary>
    Task<IReadOnlySet<long>> FindActiveReplacementsAsync(IReadOnlyCollection<long> ids, CancellationToken ct);

    /// <summary>
    /// Ajoute le remplacement, sauf si le couple existe déjà (refusé compris : jamais reproposé) ou si l'original a déjà un remplacement actif.
    /// Rend vrai s'il a été ajouté.
    /// </summary>
    Task<bool> AddIfAbsentAsync(DeezerSubstitution substitution, CancellationToken ct);

    /// <summary>Note la lecture de ces originaux, au plus une fois par jour et par ligne.</summary>
    Task TouchReadAsync(IReadOnlyCollection<long> originalIds, DateTimeOffset now, CancellationToken ct);

    /// <summary>Refuse le remplacement actif de cet original (la ligne reste). Rend faux s'il n'y en avait pas.</summary>
    Task<bool> RejectAsync(long originalId, DateTimeOffset now, CancellationToken ct);

    /// <summary>Supprime les remplacements actifs pas lus depuis <paramref name="cutoff"/> ; un couple refusé est toujours gardé, et une ligne relue ou choisie par l'admin aussi (piège 61).</summary>
    Task<int> PurgeDormantAsync(DateTimeOffset cutoff, CancellationToken ct);
}
