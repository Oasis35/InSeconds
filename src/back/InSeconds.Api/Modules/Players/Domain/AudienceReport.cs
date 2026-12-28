using InSeconds.Api.Modules.Players.Contracts;

namespace InSeconds.Api.Modules.Players.Domain;

/// <summary>Un jour joué : le joueur, le jour, et si c'est son tout premier (dans le mode lu, ou tous modes).</summary>
public sealed record PlayedDay(Guid PlayerId, DateOnly Date, bool First);

/// <summary>Ce qui a été joué dans un mode, ou dans tous.</summary>
/// <param name="Launch">Le premier jour du mode : aucun jour d'avant ne compte dans une moyenne ; vide si personne n'a pu y jouer.</param>
/// <param name="KeptDays">Depuis combien de jours toutes les parties sont encore en base ; vide si elles le sont toutes.</param>
/// <param name="EveryArrival">Toutes les arrivées comptent, sinon seulement celles de qui a joué le jour même.</param>
/// <param name="Days">Chaque joueur, une fois par jour joué.</param>
public sealed record AudiencePlays(DateOnly? Launch, int? KeptDays, bool EveryArrival, IReadOnlyList<PlayedDay> Days);

/// <summary>Les nouveaux restés : parmi ceux dont le septième jour tombe dans la période (<c>Eligible</c>), ceux qui ont joué ce jour-là.</summary>
public sealed record StayedCount(int Returned, int Eligible);

/// <summary>Les trois chiffres d'une période.</summary>
public sealed record AudienceFigures(double PlayersPerDay, int Regulars, StayedCount Stayed);

/// <summary>Les joueurs différents de sept jours, chacun compté une fois : habitué d'abord (le même compte que <see cref="AudienceFigures"/>), sinon nouveau s'il y joue sa première partie, sinon autre.</summary>
public sealed record AudienceWeek(DateOnly Start, int Regulars, int Others, int Newcomers);

/// <param name="Current">Les chiffres de la période.</param>
/// <param name="Previous">Ceux de la période d'avant, de même durée ; vide si le jeu n'existait pas encore à son début, ou si ses parties sont déjà purgées.</param>
/// <param name="Weeks">Des semaines pleines de sept jours, la dernière finie hier, de la plus ancienne à la plus récente.</param>
/// <param name="Sources">Les arrivés de la période par groupe de sources (<see cref="ArrivalSources"/>), le plus nombreux d'abord, le reste à la fin.</param>
public sealed record AudienceReport(AudienceFigures Current, AudienceFigures? Previous, IReadOnlyList<AudienceWeek> Weeks, IReadOnlyList<CohortRow> Sources)
{
    /// <summary>Un habitué a joué au moins tant de jours sur sept.</summary>
    public const int RegularDays = 4;

    /// <summary>Le graphique montre au moins tant de semaines, même sur sept jours : une barre seule ne dit pas si ça monte.</summary>
    public const int MinWeeks = 4;

    private const int WeekDays = 7;

    /// <summary>Le premier jour à lire (parties et arrivées) pour une période de <paramref name="days"/> jours.</summary>
    public static DateOnly ReadFrom(int days, DateOnly today) =>
        today.AddDays(-Math.Max(2 * days + WeekDays, MinWeeks * WeekDays));

    /// <summary>
    /// Le rapport des <paramref name="days"/> derniers jours **terminés** : aujourd'hui, encore en cours, ferait baisser les chiffres.
    /// </summary>
    public static AudienceReport Build(int days, DateOnly today, AudiencePlays read, IReadOnlyCollection<PlayerArrival> arrivals)
    {
        ArgumentNullException.ThrowIfNull(read);
        ArgumentNullException.ThrowIfNull(arrivals);

        var plays = read.Days;
        if (!read.EveryArrival)
        {
            var playedDays = plays.Select(p => (p.PlayerId, p.Date)).ToHashSet();
            arrivals = arrivals.Where(a => playedDays.Contains((a.PlayerId, a.Day))).ToList();
        }

        var last = today.AddDays(-1);
        var first = today.AddDays(-days);
        var start = read.Launch ?? today;
        var played = plays.GroupBy(p => p.PlayerId)
            .ToDictionary(g => g.Key, g => (IReadOnlyList<DateOnly>)g.Select(p => p.Date).ToList());

        AudienceFigures Figures(DateOnly from, DateOnly to) =>
            new(PlayersPerDay(plays, from < start ? start : from, to), Regulars(plays, to), Stayed(arrivals, played, from, to));

        // Les nouveaux restés d'une période sont arrivés jusqu'à sept jours avant elle.
        var previousKept = read.KeptDays is null || 2 * days + WeekDays <= read.KeptDays;
        var previousFirst = first.AddDays(-days);
        var recent = arrivals.Where(a => a.Day >= first && a.Day <= last).ToList();
        return new AudienceReport(
            Figures(first, last),
            start <= previousFirst && previousKept ? Figures(previousFirst, first.AddDays(-1)) : null,
            WeeksOf(plays, Math.Max(MinWeeks, days / WeekDays), last, start),
            ReturnCohorts.By(recent, played, today, a => ArrivalSources.GroupOf(a.Source)).OrderBy(r => ArrivalSources.Rank(r.Key)).ToList());
    }

    private static double PlayersPerDay(IEnumerable<PlayedDay> plays, DateOnly from, DateOnly to)
    {
        var days = to.DayNumber - from.DayNumber + 1;
        return days <= 0 ? 0 : Math.Round((double)plays.Count(p => p.Date >= from && p.Date <= to) / days, 1, MidpointRounding.AwayFromZero);
    }

    private static int Regulars(IEnumerable<PlayedDay> plays, DateOnly to) =>
        InWeek(plays, to.AddDays(1 - WeekDays)).GroupBy(p => p.PlayerId).Count(g => g.Count() >= RegularDays);

    private static StayedCount Stayed(
        IEnumerable<PlayerArrival> arrivals, Dictionary<Guid, IReadOnlyList<DateOnly>> played, DateOnly from, DateOnly to)
    {
        var eligible = arrivals.Where(a => a.Day.AddDays(WeekDays) >= from && a.Day.AddDays(WeekDays) <= to).ToList();
        return new StayedCount(
            eligible.Count(a => played.TryGetValue(a.PlayerId, out var dates) && dates.Contains(a.Day.AddDays(WeekDays))), eligible.Count);
    }

    private static List<AudienceWeek> WeeksOf(IReadOnlyCollection<PlayedDay> plays, int count, DateOnly last, DateOnly launch) =>
        Enumerable.Range(1, count)
            .Select(back => last.AddDays(1 - back * WeekDays))
            .Where(start => start.AddDays(WeekDays - 1) >= launch)
            .Reverse()
            .Select(start =>
            {
                var players = InWeek(plays, start).GroupBy(p => p.PlayerId).ToList();
                var regulars = players.Count(g => g.Count() >= RegularDays);
                var newcomers = players.Count(g => g.Count() < RegularDays && g.Any(p => p.First));
                return new AudienceWeek(start, regulars, players.Count - newcomers - regulars, newcomers);
            })
            .ToList();

    private static IEnumerable<PlayedDay> InWeek(IEnumerable<PlayedDay> plays, DateOnly start) =>
        plays.Where(p => p.Date >= start && p.Date < start.AddDays(WeekDays));
}
