using InSeconds.Api.Modules.Gameplay.Contracts;

namespace InSeconds.Api.Modules.Daily.Domain;

/// <summary>Le résultat d'un tirage de morceaux.</summary>
/// <param name="TrackIds">Les morceaux tirés, dans l'ordre du défi ; vide si le pool est insuffisant.</param>
/// <param name="EligibleCount">Combien de morceaux pouvaient être tirés (jouables, hors cooldown).</param>
/// <param name="Requested">Combien le défi en demande.</param>
/// <param name="Relaxation">Les règles de diversité que le tirage a dû lâcher pour aboutir (<see cref="DiversityRelaxation.Strict"/> : toutes tenues).</param>
public sealed record TrackSelection(
    IReadOnlyList<int> TrackIds, int EligibleCount, int Requested, DiversityRelaxation Relaxation = DiversityRelaxation.Strict)
{
    public bool IsSufficient => EligibleCount >= Requested;
}

/// <summary>Choisit les morceaux d'un défi. Un mode de plus peut avoir sa propre règle.</summary>
public interface ITrackSelector
{
    /// <param name="candidates">Les morceaux jouables.</param>
    /// <param name="inCooldown">Ceux qu'un défi de ce jour ne peut pas tirer (utilisés trop récemment).</param>
    /// <param name="count">Le nombre de morceaux du défi.</param>
    /// <param name="seed">La graine du tirage : la même donne toujours le même défi.</param>
    TrackSelection Select(IEnumerable<int> candidates, IReadOnlySet<int> inCooldown, int count, int seed);

    /// <summary>
    /// Le même tirage avec les règles de diversité (<see cref="DiversityRules"/>) : un seul morceau par artiste, par genre et par décennie,
    /// y compris face à <paramref name="anchored"/> (morceaux déjà retenus du défi, qui ne sont pas tirés). Par défaut, sans règle.
    /// </summary>
    TrackSelection SelectDiverse(
        IEnumerable<int> candidates, IReadOnlySet<int> inCooldown, int count, int seed,
        IReadOnlyDictionary<int, TrackTraits> traits, IReadOnlyCollection<int> anchored) =>
        Select(candidates, inCooldown, count, seed);
}

/// <summary>
/// Le tirage du défi du jour : retire les morceaux en cooldown, puis un Fisher-Yates à graine (<see cref="ISeededShuffle"/>).
/// Les candidats sont d'abord triés par identifiant : **le défi ne dépend ni de l'ordre
/// dans lequel la base les rend, ni de leur éventuelle répétition**, seulement du pool et de la graine.
/// </summary>
public sealed class CooldownSeededSelector(ISeededShuffle shuffle) : ITrackSelector
{
    public TrackSelection Select(IEnumerable<int> candidates, IReadOnlySet<int> inCooldown, int count, int seed)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(count);

        var eligible = candidates.Where(id => !inCooldown.Contains(id)).Distinct().Order().ToList();
        if (eligible.Count < count)
            return new TrackSelection([], eligible.Count, count);

        return new TrackSelection([.. shuffle.Shuffle(eligible, seed).Take(count)], eligible.Count, count);
    }

    /// <summary>Nombre d'essais (mélanges de la graine) par niveau de règles avant d'en lâcher une.</summary>
    public const int AttemptsPerLevel = 50;

    public TrackSelection SelectDiverse(
        IEnumerable<int> candidates, IReadOnlySet<int> inCooldown, int count, int seed,
        IReadOnlyDictionary<int, TrackTraits> traits, IReadOnlyCollection<int> anchored)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(count);

        var eligible = candidates.Where(id => !inCooldown.Contains(id)).Distinct().Order().ToList();
        if (eligible.Count < count)
            return new TrackSelection([], eligible.Count, count);

        // Du plus strict au plus lâche : le genre se lâche d'abord, puis la décennie, l'artiste en dernier recours (NoRules, sans
        // aucune règle : un pool assez grand donne toujours un tirage, comme avant).
        foreach (var level in Enum.GetValues<DiversityRelaxation>())
        {
            var rules = DiversityRules.For(level);
            var attempts = level == DiversityRelaxation.NoRules ? 1 : AttemptsPerLevel;
            for (var attempt = 0; attempt < attempts; attempt++)
            {
                // L'essai 0 est le mélange de la graine : sans conflit, c'est exactement l'ancien tirage.
                var order = shuffle.Shuffle(eligible, unchecked(seed + (attempt * 100_003)));
                var picked = Pick(order, count, rules, traits, anchored);
                if (picked.Count == count)
                    return new TrackSelection(picked, eligible.Count, count, level);
            }
        }

        // Inatteignable (le niveau sans règle réussit toujours avec assez de candidats) : le mélange de la graine, sans règle.
        return new TrackSelection([.. shuffle.Shuffle(eligible, seed).Take(count)], eligible.Count, count, DiversityRelaxation.NoRules);
    }

    private static List<int> Pick(
        IReadOnlyList<int> order, int count, DiversityRules rules, IReadOnlyDictionary<int, TrackTraits> traits, IReadOnlyCollection<int> anchored)
    {
        var taken = new DiversityTaken();
        foreach (var id in anchored)
            if (traits.TryGetValue(id, out var t))
                taken.Add(t);

        List<int> picked = [with(capacity: count)];
        foreach (var id in order)
        {
            var fits = !traits.TryGetValue(id, out var t) || taken.Accepts(t, rules);
            if (!fits)
                continue;

            picked.Add(id);
            if (t is not null)
                taken.Add(t);
            if (picked.Count == count)
                break;
        }

        return picked;
    }
}
