using InSeconds.Api.Modules.Social.Contracts;

namespace InSeconds.Api.Modules.Social.Application;

/// <summary>Le contrat <see cref="IGroupMemberships"/> : la lecture des groupes d'un membre, par le port de lecture du module.</summary>
public sealed class GroupMemberships(ISocialQueries queries) : IGroupMemberships
{
    public async Task<MemberGroup?> FindForMemberAsync(int groupId, Guid playerId, CancellationToken ct) =>
        await queries.FindGroupForMemberAsync(groupId, playerId, ct) is { } group ? Of(group) : null;

    public async Task<IReadOnlyList<MemberGroup>> ListOfAsync(Guid playerId, CancellationToken ct) =>
        [.. (await queries.ListGroupsOfAsync(playerId, ct)).Select(Of)];

    public async Task<IReadOnlyDictionary<Guid, IReadOnlyList<MemberGroup>>> ListOfManyAsync(
        IReadOnlyCollection<Guid> playerIds, CancellationToken ct) =>
        (await queries.ListGroupsOfManyAsync(playerIds, ct))
            .ToDictionary(p => p.Key, p => (IReadOnlyList<MemberGroup>)[.. p.Value.Select(Of)]);

    private static MemberGroup Of(GroupView group) => new(group.Id, group.Name, [.. group.Members.Select(m => m.PlayerId)]);
}
