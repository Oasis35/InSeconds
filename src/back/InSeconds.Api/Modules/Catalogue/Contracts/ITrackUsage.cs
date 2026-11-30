namespace InSeconds.Api.Modules.Catalogue.Contracts;

/// <summary>
/// Ce qu'un morceau doit à l'usage qu'en fait un mode de jeu : la dernière apparition dans un défi, le nombre
/// d'apparitions, le jour où il redevient tirable, et sa présence dans le défi en cours du mode.
/// </summary>
/// <param name="UnlockDate">Premier jour où il redevient tirable (<c>LastUsedDate</c> + cooldown + 1, le cooldown se déduisant de la taille du
/// pool), vide s'il n'a jamais servi.</param>
/// <param name="UsedByMode">Le mode le déclare utilisé **sans** que cet usage compte pour le cooldown ni pour les dates : un mode dont les
/// parties référencent le morceau (une clé étrangère) mais qui n'a pas de cooldown (Runs) répond ainsi, tout le reste à « aucun ».</param>
/// <param name="AnswerCount">Réponses données sur ce morceau dans ce mode (un « Passer » compte).</param>
/// <param name="FoundCount">Parmi elles, celles qui ont trouvé l'artiste ou le titre : l'admin en tire un taux, « les moins trouvés ».</param>
public sealed record TrackUsage(
    DateOnly? LastUsedDate, int UsageCount, DateOnly? UnlockDate, bool InCurrentChallenge, bool UsedByMode = false, int AnswerCount = 0, int FoundCount = 0)
{
    /// <summary>Jamais utilisé.</summary>
    public static readonly TrackUsage None = new(null, 0, null, false);

    /// <summary>Déjà dans un défi (de n'importe quel mode) : pas de suppression ; l'actualisation depuis Deezer garde ses noms.</summary>
    public bool IsUsed => UsageCount > 0 || UsedByMode;

    /// <summary>
    /// L'usage de deux modes réunis : la somme des apparitions et des réponses, dans un défi en cours si l'un des deux l'est, utilisé si l'un des deux
    /// le dit. Les dates ne se réunissent pas : le cooldown et le déblocage sont ceux de chaque mode (<see cref="ModeUsage"/>), le réuni les laisse vides.
    /// </summary>
    public TrackUsage CombinedWith(TrackUsage other)
    {
        ArgumentNullException.ThrowIfNull(other);
        return new TrackUsage(
            null, UsageCount + other.UsageCount, null,
            InCurrentChallenge || other.InCurrentChallenge, UsedByMode || other.UsedByMode, AnswerCount + other.AnswerCount, FoundCount + other.FoundCount);
    }
}

/// <summary>
/// L'usage des morceaux **par un mode** : chaque mode (Daily, plus tard Runs) en fournit une implémentation et l'**ajoute** au conteneur (jamais
/// de remplacement : <c>services.AddScoped&lt;ITrackUsage, …&gt;()</c>), Catalogue ne connaissant aucun mode. Les consommateurs de Catalogue ne
/// l'injectent pas directement (ils recevraient celui du dernier mode enregistré) : ils passent par <see cref="ITrackPoolUsage"/>, qui les réunit.
/// </summary>
public interface ITrackUsage
{
    /// <summary>Le nom du mode (<c>daily</c>), stable : l'admin en fait une pastille et un onglet.</summary>
    string Mode { get; }

    /// <summary>L'usage de ces morceaux ; un morceau absent du résultat n'a jamais servi (<see cref="TrackUsage.None"/>).</summary>
    Task<IReadOnlyDictionary<int, TrackUsage>> GetAsync(IReadOnlyCollection<int> trackIds, CancellationToken ct);
}

/// <summary>
/// L'usage des morceaux **tous modes confondus**, tel que Catalogue le lit pour le pool de l'admin et pour décider qu'un morceau ne peut plus être
/// supprimé (409 <c>catalogue.track_in_use</c>) et que son actualisation garde ses noms : il l'est dès qu'un seul mode l'a utilisé. Réunit les <see cref="ITrackUsage"/> de
/// chaque mode (<see cref="TrackUsage.CombinedWith"/>) ; sans aucun mode, rien n'a jamais servi. Les dates et le cooldown n'y figurent pas : ils sont propres à chaque mode (<see cref="ITrackPoolUsage.GetByModeAsync"/>).
/// </summary>
public interface ITrackPoolUsage
{
    Task<IReadOnlyDictionary<int, TrackUsage>> GetAsync(IReadOnlyCollection<int> trackIds, CancellationToken ct);

    /// <summary>L'usage de ces morceaux **mode par mode** (pour l'admin) : seuls les modes qui ont quelque chose à dire d'un morceau y figurent.</summary>
    Task<IReadOnlyDictionary<int, IReadOnlyList<ModeUsage>>> GetByModeAsync(IReadOnlyCollection<int> trackIds, CancellationToken ct);
}

/// <summary>Ce qu'un mode dit de l'usage d'un morceau.</summary>
public sealed record ModeUsage(string Mode, TrackUsage Usage);
