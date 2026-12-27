namespace InSeconds.Api.Modules.Live.Domain;

/// <summary>Le meilleur trajet entier d'un joueur sur une période.</summary>
public sealed record BestTrip(Guid PlayerId, int Score, DateTimeOffset EndedAt);

/// <summary>Une place au classement ; deux totaux égaux la partagent.</summary>
public sealed record Standing(int Rank, Guid PlayerId, int Score);

/// <summary>Le classement montré à la fin d'un trajet : la meilleure partie de chacun, jamais une somme (jouer plus ne suffit pas à passer devant).</summary>
/// <param name="Top">Les premiers.</param>
/// <param name="Own">Sa propre place, s'il n'est pas parmi eux.</param>
/// <param name="Players">Combien de joueurs y sont, lui compris.</param>
public sealed record LiveStandings(IReadOnlyList<Standing> Top, Standing? Own, int Players)
{
    /// <summary>En dessous, le classement de tous ne dit rien : il passe aux derniers jours, ou ne se montre pas.</summary>
    public const int EnoughPlayers = 5;

    /// <summary>Combien de premiers se montrent, parmi tous les joueurs puis dans un groupe.</summary>
    public const int TopOfEveryone = 3;

    public const int TopOfGroup = 5;

    /// <summary>« La semaine » : aujourd'hui et les six jours d'avant, comme les classements du Défi du jour.</summary>
    public const int WeekDays = 7;

    /// <param name="trips">Un trajet par joueur au plus.</param>
    /// <param name="mine">Le trajet qu'il vient de finir : il compte tout de suite, écrit en base ou pas encore.</param>
    public static LiveStandings Of(IEnumerable<BestTrip> trips, BestTrip mine, int top)
    {
        ArgumentNullException.ThrowIfNull(mine);
        var best = trips.Append(mine)
            .GroupBy(t => t.PlayerId)
            .Select(g => g.OrderByDescending(t => t.Score).ThenBy(t => t.EndedAt).First())
            .OrderByDescending(t => t.Score).ThenBy(t => t.EndedAt).ThenBy(t => t.PlayerId)
            .ToList();
        var ranked = best.Select(t => new Standing(1 + best.Count(other => other.Score > t.Score), t.PlayerId, t.Score)).ToList();
        var first = ranked.Take(top).ToList();
        var own = ranked.Single(s => s.PlayerId == mine.PlayerId);
        return new LiveStandings(first, first.Contains(own) ? null : own, ranked.Count);
    }
}
