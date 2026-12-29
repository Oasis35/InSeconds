namespace InSeconds.Api.Modules.Daily.Domain;

/// <summary>Le résultat d'un groupe sur une semaine, vu par un de ses membres.</summary>
/// <param name="Winners">Les premiers (plusieurs en cas d'égalité).</param>
/// <param name="Rank">Le rang du membre : 1 + le nombre de membres qui ont fait mieux (les ex æquo partagent un rang).</param>
public sealed record GroupWeekResult(IReadOnlyList<Guid> Winners, int Rank)
{
    /// <summary>
    /// Le classement des membres sur la somme de leurs scores des parties données. Rien si ce membre n'a pas joué, ou s'il a joué seul
    /// (pas de classement à annoncer).
    /// </summary>
    public static GroupWeekResult? Of(Guid playerId, IReadOnlyCollection<Guid> memberIds, IReadOnlyCollection<FinishedGame> games)
    {
        var members = memberIds.ToHashSet();
        var totals = games.Where(g => members.Contains(g.PlayerId))
            .GroupBy(g => g.PlayerId)
            .ToDictionary(g => g.Key, g => g.Sum(x => x.Score));
        if (totals.Count < 2 || !totals.TryGetValue(playerId, out var own))
            return null;

        var best = totals.Values.Max();
        return new GroupWeekResult([.. totals.Where(t => t.Value == best).Select(t => t.Key)], 1 + totals.Values.Count(v => v > own));
    }
}
