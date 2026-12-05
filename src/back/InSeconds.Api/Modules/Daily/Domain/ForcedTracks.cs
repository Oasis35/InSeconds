namespace InSeconds.Api.Modules.Daily.Domain;

/// <summary>
/// Un morceau que l'admin impose au défi d'un jour (<c>daily.forced_tracks</c>). C'est une **intention**, relue à la génération : un morceau
/// devenu inéligible entre-temps (cooldown, désactivé, extrait perdu) est remplacé par le tirage, jamais l'inverse. Sans ordre : la place
/// des morceaux dans le défi est tirée.
/// </summary>
public sealed class ForcedTrack
{
    private ForcedTrack()
    {
    }

    public ForcedTrack(DateOnly day, int trackId)
    {
        Day = day;
        TrackId = trackId;
    }

    public DateOnly Day { get; private set; }

    public int TrackId { get; private set; }
}

/// <summary>Le tirage d'un défi quand l'admin a imposé des morceaux : les imposés encore éligibles d'abord, le reste tiré par le sélecteur.</summary>
public static class ForcedTrackSelection
{
    /// <summary>
    /// Sans imposé valable, c'est exactement le tirage du sélecteur. Sinon les imposés encore jouables et hors cooldown sont gardés (au plus
    /// <paramref name="count"/>), le sélecteur complète parmi les autres, puis l'ensemble est mélangé (graine + 1) pour que les imposés n'aient pas
    /// toujours les mêmes places. Le pool est insuffisant dans les mêmes cas qu'un tirage sans imposé.
    /// </summary>
    public static TrackSelection Select(
        ITrackSelector selector, IReadOnlyList<int> playable, IReadOnlySet<int> inCooldown, IReadOnlyCollection<int> forced, int count, int seed)
    {
        var playableSet = playable.ToHashSet();
        var kept = forced.Distinct().Where(id => playableSet.Contains(id) && !inCooldown.Contains(id)).Order().Take(count).ToList();
        if (kept.Count == 0)
            return selector.Select(playable, inCooldown, count, seed);

        var eligibleCount = playableSet.Count(id => !inCooldown.Contains(id));
        if (eligibleCount < count)
            return new TrackSelection([], eligibleCount, count);

        var drawn = Array.Empty<int>() as IReadOnlyList<int>;
        if (kept.Count < count)
        {
            var blocked = new HashSet<int>(inCooldown);
            blocked.UnionWith(kept);
            drawn = selector.Select(playable, blocked, count - kept.Count, seed).TrackIds;
        }

        var all = kept.Concat(drawn).ToList();
        var ordered = selector.Select(all, new HashSet<int>(), all.Count, seed + 1).TrackIds;
        return new TrackSelection(ordered, eligibleCount, count);
    }
}
