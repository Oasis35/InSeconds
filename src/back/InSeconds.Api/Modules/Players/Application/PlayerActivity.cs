using InSeconds.Api.Infrastructure.Time;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Api.Modules.Players.Domain;

namespace InSeconds.Api.Modules.Players.Application;

/// <summary>Réunit les jours joués de tous les modes (<see cref="IPlayerActivitySource"/>) : un joueur compte une fois par jour, même s'il a joué dans plusieurs modes.</summary>
public sealed class PlayerActivity(IEnumerable<IPlayerActivitySource> sources)
{
    /// <summary>Le premier jour de n'importe quel mode ; vide si personne n'a pu jouer.</summary>
    public Task<DateOnly?> FindFirstDayAsync(CancellationToken ct) => FirstDayAsync(sources, ct);

    /// <summary>Les jours joués, tous modes, entre <paramref name="first"/> et <paramref name="last"/> compris.</summary>
    public Task<IReadOnlySet<PlayerActiveDay>> ListActiveDaysAsync(DateOnly first, DateOnly last, CancellationToken ct) => ActiveDaysAsync(sources, first, last, ct);

    /// <summary>Le nom de chaque mode.</summary>
    public IReadOnlyCollection<string> Modes => [.. sources.Select(s => s.Mode)];

    /// <summary>De quoi suivre l'audience du <paramref name="first"/> au <paramref name="last"/> compris : d'un seul mode, ou de tous (<paramref name="mode"/> vide), un joueur comptant alors une fois par jour.</summary>
    public async Task<AudiencePlays> ReadPlaysAsync(string? mode, DateOnly first, DateOnly last, CancellationToken ct)
    {
        var read = sources.Where(s => mode is null || s.Mode == mode).ToList();
        var days = await ActiveDaysAsync(read, first, last, ct);
        var firstDays = days.GroupBy(d => d.PlayerId).ToDictionary(g => g.Key, g => g.Min(d => d.Day));
        var known = new HashSet<Guid>();
        foreach (var source in read)
            known.UnionWith(await source.ListPlayersBeforeAsync(firstDays.Keys, first, ct));

        return new AudiencePlays(
            await FirstDayAsync(read, ct), read.Min(s => s.KeptDays), read.Exists(s => s.CountsEveryArrival),
            days.Select(d => new PlayedDay(d.PlayerId, d.Day, !known.Contains(d.PlayerId) && firstDays[d.PlayerId] == d.Day)).ToList());
    }

    private static async Task<DateOnly?> FirstDayAsync(IEnumerable<IPlayerActivitySource> sources, CancellationToken ct)
    {
        DateOnly? first = null;
        foreach (var source in sources)
            if (await source.FindFirstDayAsync(ct) is { } day && (first is null || day < first))
                first = day;
        return first;
    }

    private static async Task<IReadOnlySet<PlayerActiveDay>> ActiveDaysAsync(
        IEnumerable<IPlayerActivitySource> sources, DateOnly first, DateOnly last, CancellationToken ct)
    {
        var days = new HashSet<PlayerActiveDay>();
        foreach (var source in sources)
            days.UnionWith(await source.ListActiveDaysAsync(first, last, ct));
        return days;
    }

    /// <summary>
    /// Les joueurs différents d'un jour, puis ceux de chaque mode : qui a joué à deux modes compte dans les deux, une seule fois dans le total. Un jour que la nuit a
    /// compté garde son chiffre.
    /// </summary>
    public async Task<DayPlayersResponse> CountDayAsync(DateOnly day, IDayActivityStore store, CancellationToken ct)
    {
        var modes = new List<ModePlayersResponse>();
        foreach (var source in sources)
            modes.Add(new ModePlayersResponse(source.Mode, await source.CountPlayersAsync(day, ct)));
        return new DayPlayersResponse(await store.FindPlayersAsync(day, ct) ?? (await ListActiveDaysAsync(day, day, ct)).Count, modes);
    }
}

/// <summary>Compte les joueurs différents de chaque jour passé qui ne l'est pas encore (<see cref="DayActivity"/>) ; rend le nombre de jours.</summary>
public sealed record CountActivePlayers;

public static class CountActivePlayersHandler
{
    public static async Task<int> Handle(CountActivePlayers command, IDayActivityStore store, PlayerActivity activity, IGameCalendar calendar, CancellationToken ct)
    {
        var yesterday = calendar.Today.AddDays(-1);
        var first = await store.FindLastDayAsync(ct) is { } last ? last.AddDays(1) : await activity.FindFirstDayAsync(ct);
        if (first is null || first > yesterday)
            return 0;

        var players = (await activity.ListActiveDaysAsync(first.Value, yesterday, ct)).CountBy(d => d.Day).ToDictionary();
        // Un jour sans personne s'écrit à zéro : la courbe n'a pas de trou.
        var days = Enumerable.Range(0, yesterday.DayNumber - first.Value.DayNumber + 1)
            .Select(i => first.Value.AddDays(i))
            .Select(day => new DayActivity(day, players.GetValueOrDefault(day)))
            .ToList();
        store.Add(days);
        return days.Count;
    }
}
