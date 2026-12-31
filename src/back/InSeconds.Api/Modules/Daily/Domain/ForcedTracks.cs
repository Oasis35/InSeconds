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

/// <summary>
/// Un admin ne joue pas le défi d'un jour qui compte au moins un morceau imposé : en les choisissant, l'équipe d'administration les connaît. Cela
/// vaut pour tout compte admin, quel que soit celui qui a imposé. Rien de plus n'est stocké : on croise les imposés restants avec les morceaux du
/// défi, donc un imposé retiré, ou remplacé (par le tirage à minuit, ou par une réparation), ne bloque pas.
/// </summary>
public static class AdminForcedTrackLock
{
    public static bool Applies(IReadOnlyCollection<int> forced, IEnumerable<int> challengeTracks) => challengeTracks.Any(forced.Contains);

    public static async Task<bool> AppliesAsync(IDailyStore store, DailyChallenge challenge, CancellationToken ct) =>
        Applies(await store.GetForcedTrackIdsAsync(challenge.Date, ct), challenge.Tracks.Select(t => t.TrackId));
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
        ITrackSelector selector, IReadOnlyList<int> playable, IReadOnlySet<int> inCooldown, IReadOnlyCollection<int> forced, int count, int seed,
        IReadOnlyDictionary<int, TrackTraits>? traits = null)
    {
        traits ??= new Dictionary<int, TrackTraits>();
        var playableSet = playable.ToHashSet();
        var kept = forced.Distinct().Where(id => playableSet.Contains(id) && !inCooldown.Contains(id)).Order().Take(count).ToList();
        if (kept.Count == 0)
            return selector.SelectDiverse(playable, inCooldown, count, seed, traits, []);

        var eligibleCount = playableSet.Count(id => !inCooldown.Contains(id));
        if (eligibleCount < count)
            return new TrackSelection([], eligibleCount, count);

        var drawn = Array.Empty<int>() as IReadOnlyList<int>;
        var relaxation = DiversityRelaxation.Strict;
        if (kept.Count < count)
        {
            var blocked = new HashSet<int>(inCooldown);
            blocked.UnionWith(kept);
            // Les imposés comptent pour les règles de diversité, sans jamais être refusés : le tirage s'adapte à eux.
            var completion = selector.SelectDiverse(playable, blocked, count - kept.Count, seed, traits, kept);
            drawn = completion.TrackIds;
            relaxation = completion.Relaxation;
        }

        var all = kept.Concat(drawn).ToList();
        var ordered = selector.Select(all, new HashSet<int>(), all.Count, seed + 1).TrackIds;
        return new TrackSelection(ordered, eligibleCount, count, relaxation);
    }
}
