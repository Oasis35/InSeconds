namespace InSeconds.Api.Modules.Playlists.Domain;

/// <summary>
/// La fraîcheur adaptative d'une playlist : une playlist qui ne change pas est vérifiée de moins en moins souvent (45 s, 2 min, 10 min, puis 1 h), un changement ou une longue
/// absence la remet à la cadence de départ. Pure : le calcul ne lit ni horloge ni base, le handler lui donne les valeurs en vigueur.
/// </summary>
public static class RefreshCadence
{
    /// <summary>Les marches après la cadence de départ ; la dernière est le plafond réglé (<c>Playlists:RefreshMaxIntervalSeconds</c>).</summary>
    private static readonly TimeSpan[] Ladder = [TimeSpan.FromMinutes(2), TimeSpan.FromMinutes(10)];

    /// <summary>Au-delà de ce temps sans vérification, on repart de la cadence de départ (la playlist a pu bouger sans qu'on la regarde).</summary>
    public static readonly TimeSpan Absence = TimeSpan.FromHours(24);

    /// <summary>Le nombre de vérifications inchangées de suite après lequel la cadence ne ralentit plus.</summary>
    public const int MaxStreak = 3;

    /// <summary>
    /// Le nombre de vérifications inchangées de suite après celle-ci : zéro si la playlist a changé ou si la précédente vérification date de plus de <see cref="Absence"/>.
    /// </summary>
    public static int NextStreak(int previousStreak, bool changed, TimeSpan sincePreviousCheck) =>
        changed || sincePreviousCheck > Absence ? 0 : Math.Min(previousStreak + 1, MaxStreak);

    /// <summary>L'attente avant la vérification suivante : <paramref name="start"/> (45 s) à la marche 0, puis 2 min, 10 min et <paramref name="cap"/>, sans jamais descendre sous <paramref name="start"/> ni dépasser <paramref name="cap"/>.</summary>
    public static TimeSpan Interval(int streak, TimeSpan start, TimeSpan cap)
    {
        var step = Math.Clamp(streak, 0, MaxStreak);
        var wanted = step == 0 ? start : step <= Ladder.Length ? Ladder[step - 1] : cap;
        return TimeSpan.FromTicks(Math.Min(Math.Max(wanted.Ticks, start.Ticks), Math.Max(cap.Ticks, start.Ticks)));
    }
}
