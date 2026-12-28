namespace InSeconds.Api.Modules.Players.Domain;

/// <summary>
/// Les joueurs différents d'un jour (UTC), tous modes réunis : chacun compte une fois, même s'il a joué partout. Un nombre, aucun identifiant. Écrit une fois, la nuit suivante, avant
/// les purges ; un jour compté ne se recompte jamais.
/// Les jours d'avant la première nuit de ce compteur ne réunissent que ce qui restait en base : le Défi, qui garde ses parties, et le Live et les playlists des 90 derniers jours.
/// </summary>
public sealed class DayActivity
{
    private DayActivity()
    {
    }

    public DayActivity(DateOnly date, int players)
    {
        Date = date;
        Players = players;
    }

    public DateOnly Date { get; private set; }

    public int Players { get; private set; }
}

/// <summary>Le nombre de joueurs différents de chaque jour passé.</summary>
public interface IDayActivityStore
{
    /// <summary>Le dernier jour compté ; vide si aucun ne l'est.</summary>
    Task<DateOnly?> FindLastDayAsync(CancellationToken ct);

    /// <summary>Les joueurs différents de ce jour ; vide si la nuit ne l'a pas encore compté.</summary>
    Task<int?> FindPlayersAsync(DateOnly day, CancellationToken ct);

    /// <summary>Ajoute ces jours, écrits à la fin de la transaction de l'appelant.</summary>
    void Add(IReadOnlyCollection<DayActivity> days);
}
