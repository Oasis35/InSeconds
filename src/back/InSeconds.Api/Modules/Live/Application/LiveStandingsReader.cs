using InSeconds.Api.Infrastructure.Time;
using InSeconds.Api.Modules.Live.Domain;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Api.Modules.Social.Contracts;

namespace InSeconds.Api.Modules.Live.Application;

/// <summary>Une ligne de classement ; <paramref name="You"/> : le joueur lui-même, <paramref name="Friend"/> : il partage un groupe avec lui.</summary>
public sealed record LiveStandingResponse(int Rank, string Pseudo, bool You, bool Friend, int Score);

/// <summary>Son groupe cette semaine.</summary>
/// <param name="Rows">Les premiers.</param>
/// <param name="Own">Sa ligne, s'il n'est pas parmi eux.</param>
/// <param name="Waiting">Les membres qui peuvent jouer au live et ne l'ont pas fait cette semaine, par ordre alphabétique.</param>
public sealed record LiveGroupStandingsResponse(string Name, IReadOnlyList<LiveStandingResponse> Rows, LiveStandingResponse? Own, IReadOnlyList<string> Waiting);

/// <summary>Tous les joueurs du live.</summary>
/// <param name="Today">Vrai : depuis minuit UTC ; faux : les sept derniers jours, faute de joueurs aujourd'hui.</param>
public sealed record LiveEveryoneStandingsResponse(bool Today, int Players, IReadOnlyList<LiveStandingResponse> Rows, LiveStandingResponse? Own);

/// <summary>Ce qui se montre à la fin d'une partie ; les deux vides hors de ce moment, ou faute de joueurs.</summary>
public sealed record LiveStandingsResponse(LiveGroupStandingsResponse? Group, LiveEveryoneStandingsResponse? Everyone);

/// <summary>
/// Les classements de fin de partie : le groupe du joueur sur la semaine et, si aucun ami n'y a joué, tous les joueurs du jour. Seulement pour qui a une
/// partie finie à l'écran : il n'y a pas de classement public à consulter en dehors du jeu.
/// </summary>
public sealed class LiveStandingsReader(
    LiveRules rules, ICurrentPlayer current, IGroupMemberships groups, IPlayerDirectory players, IPlayerPermissions permissions, ILiveStandingsQueries queries, IGameCalendar calendar, LiveStation station)
{
    public async Task<LiveStandingsResponse> ReadAsync(CancellationToken ct)
    {
        var playerId = current.PlayerId!.Value;
        var memberships = (await groups.ListOfAsync(playerId, ct)).Where(g => g.MemberIds.Count > 1).ToList();
        var friends = memberships.SelectMany(g => g.MemberIds).Where(id => id != playerId).ToHashSet();
        var (mine, finished, playing) = Aboard(playerId, friends);
        if (mine is null)
            return new LiveStandingsResponse(null, null);

        // Les siennes aussi : sa meilleure partie de la semaine n'est pas forcément celle qu'il vient de finir. Celles des amis à bord s'ajoutent, pas toujours écrites encore.
        IReadOnlyList<BestTrip> week = friends.Count == 0 ? [] : [.. await queries.ListBestTripsAsync(calendar.StartOf(FirstDayOfWeek), [.. friends, playerId], ct), .. finished];
        var active = week.Select(t => t.PlayerId).Concat(playing).Where(friends.Contains).ToHashSet();
        return new LiveStandingsResponse(
            memberships.Count == 0 ? null : await GroupAsync(memberships, week, active, mine, ct),
            active.Count > 0 ? null : await EveryoneAsync(mine, friends, ct));
    }

    private DateOnly FirstDayOfWeek => calendar.Today.AddDays(1 - ScorePeriods.WeekDays);

    /// <summary>La partie qu'il vient de finir, telle qu'il la voit, celles que ses amis à bord ont finies, et ceux qui sont en train d'en jouer une.</summary>
    private (BestTrip? Mine, IReadOnlyList<BestTrip> Finished, IReadOnlyList<Guid> Playing) Aboard(Guid playerId, IReadOnlySet<Guid> friends) => station.Look((train, _, _) =>
    {
        var together = rules.RevealTogether;
        var finished = friends.Select(id => train.FinishedTrip(id, together)).OfType<BestTrip>().ToList();
        var playing = friends.Where(id => train.Find(id) is { HasStartedTrip: true }).ToList();
        return (train.FinishedTrip(playerId, together), (IReadOnlyList<BestTrip>)finished, (IReadOnlyList<Guid>)playing);
    });

    /// <summary>
    /// Dans plusieurs groupes : celui où le plus de membres ont joué cette semaine, le plus ancien à égalité. Vide si personne n'y a joué et que personne ne
    /// le pourrait : un classement où l'on est seul ne dit rien.
    /// </summary>
    private async Task<LiveGroupStandingsResponse?> GroupAsync(IReadOnlyList<MemberGroup> memberships, IReadOnlyList<BestTrip> week, IReadOnlySet<Guid> active, BestTrip mine, CancellationToken ct)
    {
        var group = memberships.MaxBy(g => g.MemberIds.Count(active.Contains))!;
        // Le live est en test : dire qu'un ami « n'a pas encore joué » n'a de sens que s'il le peut.
        var testers = await permissions.ListPlayersWithAsync(PlayerPermissionKeys.Tester, ct);
        var waiting = group.MemberIds.Where(id => id != mine.PlayerId && !active.Contains(id) && testers.Contains(id)).ToList();
        if (waiting.Count == 0 && !group.MemberIds.Any(active.Contains))
            return null;

        var standings = LiveStandings.Of(week.Where(t => group.MemberIds.Contains(t.PlayerId)), mine, LiveStandings.TopOfGroup);
        var pseudos = await players.GetPseudosAsync(group.MemberIds, ct);
        var (rows, own) = Show(standings, mine.PlayerId, group.MemberIds.ToHashSet(), pseudos);
        return new LiveGroupStandingsResponse(group.Name, rows, own, [.. waiting.Select(pseudos.GetValueOrDefault).OfType<string>().Order(StringComparer.CurrentCultureIgnoreCase)]);
    }

    private async Task<LiveEveryoneStandingsResponse?> EveryoneAsync(BestTrip mine, IReadOnlySet<Guid> friends, CancellationToken ct)
    {
        foreach (var from in new[] { calendar.Today, FirstDayOfWeek })
        {
            var standings = LiveStandings.Of(await queries.ListBestTripsAsync(calendar.StartOf(from), players: null, ct), mine, LiveStandings.TopOfEveryone);
            if (standings.Players < LiveStandings.EnoughPlayers)
                continue;
            var pseudos = await players.GetPseudosAsync([.. standings.Top.Select(s => s.PlayerId), mine.PlayerId], ct);
            var (rows, own) = Show(standings, mine.PlayerId, friends, pseudos);
            return new LiveEveryoneStandingsResponse(from == calendar.Today, standings.Players, rows, own);
        }

        return null;
    }

    private static (IReadOnlyList<LiveStandingResponse> Rows, LiveStandingResponse? Own) Show(
        LiveStandings standings, Guid playerId, IReadOnlySet<Guid> friends, IReadOnlyDictionary<Guid, string> pseudos)
    {
        return ([.. standings.Top.Select(Row).OfType<LiveStandingResponse>()], standings.Own is { } own ? Row(own) : null);

        // Sans pseudo : un compte supprimé à l'instant, sa ligne ne se montre pas.
        LiveStandingResponse? Row(Standing s) => pseudos.GetValueOrDefault(s.PlayerId) is { } pseudo
            ? new LiveStandingResponse(s.Rank, pseudo, s.PlayerId == playerId, s.PlayerId != playerId && friends.Contains(s.PlayerId), s.Score)
            : null;
    }
}
