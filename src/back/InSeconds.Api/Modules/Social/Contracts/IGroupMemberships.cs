namespace InSeconds.Api.Modules.Social.Contracts;

/// <summary>Un groupe tel qu'un de ses membres le voit : son nom et ses membres (identifiants seulement, les pseudos viennent de Players).</summary>
public sealed record MemberGroup(int GroupId, string Name, IReadOnlyList<Guid> MemberIds);

/// <summary>
/// Ce qu'un mode a le droit de savoir des groupes, pour y proposer un défi ou reconnaître les amis d'un joueur. **Toujours du point de vue d'un membre** : un groupe reste privé pour qui
/// n'en est pas membre, donc rien n'est rendu (ni « inconnu », ni « existe ») à un joueur hors du groupe. Implémenté par Social, utilisé par les modes.
/// </summary>
public interface IGroupMemberships
{
    /// <summary>Le groupe, **seulement** si ce joueur en est membre ; rien pour un groupe inconnu comme pour un groupe dont il n'est pas membre.</summary>
    Task<MemberGroup?> FindForMemberAsync(int groupId, Guid playerId, CancellationToken ct);

    /// <summary>Les groupes de ce joueur, le plus ancien d'abord.</summary>
    Task<IReadOnlyList<MemberGroup>> ListOfAsync(Guid playerId, CancellationToken ct);

    /// <summary>Comme <see cref="ListOfAsync"/> pour plusieurs joueurs en une lecture ; un joueur sans groupe est absent.</summary>
    Task<IReadOnlyDictionary<Guid, IReadOnlyList<MemberGroup>>> ListOfManyAsync(IReadOnlyCollection<Guid> playerIds, CancellationToken ct);
}
