using InSeconds.Api.Infrastructure.Time;
using InSeconds.Api.Modules.Daily.Domain;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Api.Modules.Social.Contracts;

namespace InSeconds.Api.Modules.Daily.Application;

/// <summary>Le résultat d'un groupe de la semaine passée, vu par un joueur.</summary>
/// <param name="Winners">Les pseudos des premiers, sans le sien, par ordre alphabétique.</param>
/// <param name="Tied">Il est premier avec d'autres.</param>
/// <param name="Rank">Son rang (1 : il gagne ; les ex æquo partagent un rang).</param>
public sealed record GroupWeekLine(string Group, IReadOnlyList<string> Winners, bool Tied, int Rank);

/// <summary>
/// Les résultats des groupes sur la semaine d'avant (lundi au dimanche, par date du défi : piège 18), pour la notification du lundi et la
/// cloche. Calculés à la lecture, rien de stocké ; les scores ne sortent pas, seulement les rangs, et seuls les membres d'un groupe voient
/// ses pseudos.
/// </summary>
public sealed class GroupWeekResults(IDailyQueries queries, IGameCalendar calendar, IGroupMemberships groups, IPlayerDirectory players)
{
    /// <summary>
    /// Par joueur, une ligne par groupe où il a joué avec au moins un autre membre, le plus ancien d'abord. Un joueur sans ligne est absent.
    /// </summary>
    public async Task<IReadOnlyDictionary<Guid, IReadOnlyList<GroupWeekLine>>> GetAsync(IReadOnlyCollection<Guid> playerIds, CancellationToken ct)
    {
        var memberships = new Dictionary<Guid, IReadOnlyList<MemberGroup>>();
        foreach (var playerId in playerIds)
            memberships[playerId] = await groups.ListOfAsync(playerId, ct);

        var results = new Dictionary<Guid, IReadOnlyList<GroupWeekLine>>();
        var members = memberships.Values.SelectMany(g => g).SelectMany(g => g.MemberIds).Distinct().ToList();
        if (members.Count == 0)
            return results;

        var weekStart = WeekReview.StartOfLastWeek(calendar.Today);
        var games = await queries.ListFinishedGamesAsync(members, weekStart, weekStart.AddDays(WeekReview.DaysInWeek - 1), ct);
        var pseudos = await players.GetPseudosAsync(members, ct);
        foreach (var (playerId, own) in memberships)
        {
            var lines = new List<GroupWeekLine>();
            foreach (var group in own)
            {
                if (GroupWeekResult.Of(playerId, group.MemberIds, games) is not { } result)
                    continue;
                var winners = result.Winners.Where(id => id != playerId).Select(id => pseudos.GetValueOrDefault(id, "?"))
                    .Order(StringComparer.OrdinalIgnoreCase).ToList();
                lines.Add(new GroupWeekLine(group.Name, winners, result.Rank == 1 && result.Winners.Count > 1, result.Rank));
            }

            if (lines.Count > 0)
                results[playerId] = lines;
        }

        return results;
    }
}
