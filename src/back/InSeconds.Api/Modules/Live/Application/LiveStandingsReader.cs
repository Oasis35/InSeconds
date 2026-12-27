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
/// Les classements de fin de partie : le groupe du joueur sur la semaine et, sans groupe qui joue, tous les joueurs du jour. Seulement pour qui a une partie
/// finie à l'écran : il n'y a pas de classement public à consulter en dehors du jeu.
/// </summary>
public sealed class LiveStandingsReader(
    LiveRules rules, ICurrentPlayer current, IGroupMemberships groups, IPlayerDirectory players, IPlayerPermissions permissions, ILiveResultStore results, IGameCalendar calendar, LiveStation station)
{
    public async Task<LiveStandingsResponse> ReadAsync(CancellationToken ct)
    {
        var playerId = current.PlayerId!.Value;
        if (Finished(playerId) is not { } mine)
            return new LiveStandingsResponse(null, null);

        var memberships = (await groups.ListOfAsync(playerId, ct)).Where(g => g.MemberIds.Count > 1).ToList();
        var friends = memberships.SelectMany(g => g.MemberIds).Where(id => id != playerId).ToHashSet();
        var played = friends.Count == 0 ? [] : await results.ListBestTripsAsync(calendar.StartOf(FirstDayOfWeek), friends, ct);
        var group = memberships.Count == 0 ? null : await GroupAsync(memberships, played, mine, ct);
        var everyone = played.Count > 0 ? null : await EveryoneAsync(mine, friends, ct);
        return new LiveStandingsResponse(group, everyone);
    }

    private DateOnly FirstDayOfWeek => calendar.Today.AddDays(1 - LiveStandings.WeekDays);

    /// <summary>La partie qu'il vient de finir, telle qu'il la voit : un résultat encore retenu pour tout le monde n'en fait pas partie.</summary>
    private BestTrip? Finished(Guid playerId) => station.Look((train, now, _) =>
        train.Find(playerId)?.TripShown(train.WithheldStop(rules.RevealTogether)) is { Completed: true } trip ? new BestTrip(playerId, trip.TotalScore, now) : null);

    /// <summary>Dans plusieurs groupes : celui où le plus de membres ont joué cette semaine, le plus ancien à égalité.</summary>
    private async Task<LiveGroupStandingsResponse> GroupAsync(IReadOnlyList<MemberGroup> memberships, IReadOnlyList<BestTrip> played, BestTrip mine, CancellationToken ct)
    {
        var active = played.Select(t => t.PlayerId).ToHashSet();
        var group = memberships.MaxBy(g => g.MemberIds.Count(active.Contains))!;
        var standings = LiveStandings.Of(played.Where(t => group.MemberIds.Contains(t.PlayerId)), mine, LiveStandings.TopOfGroup);
        var waiting = new List<Guid>();
        foreach (var id in group.MemberIds.Where(id => id != mine.PlayerId && !active.Contains(id)))
            // Le live est en test : dire qu'un ami « n'a pas encore joué » n'a de sens que s'il le peut.
            if (await permissions.HasAsync(id, PlayerPermissionKeys.Tester, ct))
                waiting.Add(id);

        var pseudos = await players.GetPseudosAsync(group.MemberIds, ct);
        var (rows, own) = Show(standings, mine.PlayerId, group.MemberIds.ToHashSet(), pseudos);
        return new LiveGroupStandingsResponse(group.Name, rows, own, [.. waiting.Select(pseudos.GetValueOrDefault).OfType<string>().Order(StringComparer.CurrentCultureIgnoreCase)]);
    }

    private async Task<LiveEveryoneStandingsResponse?> EveryoneAsync(BestTrip mine, IReadOnlySet<Guid> friends, CancellationToken ct)
    {
        foreach (var from in new[] { calendar.Today, FirstDayOfWeek })
        {
            var standings = LiveStandings.Of(await results.ListBestTripsAsync(calendar.StartOf(from), players: null, ct), mine, LiveStandings.TopOfEveryone);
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
