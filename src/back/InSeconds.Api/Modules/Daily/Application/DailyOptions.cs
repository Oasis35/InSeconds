using InSeconds.Api.Infrastructure.Settings;
using InSeconds.Api.Modules.Daily.Domain;
using InSeconds.Api.Modules.Gameplay.Contracts;

namespace InSeconds.Api.Modules.Daily.Application;

/// <summary>
/// Réglages du module, relus à chaud depuis <c>infra.settings</c>. Chaque réglage a sa valeur par défaut ici :
/// aucune ligne en base n'est nécessaire.
/// <para>
/// **Les listes et dictionnaires n'ont pas de valeur initiale** : le binder de configuration ajoute les éléments lus à ceux de la
/// valeur initiale au lieu de la remplacer (deux fois le palier 0,5 s). Les valeurs par défaut sont dans les propriétés
/// <c>Effective…</c>, qui seules sont lues par le code.
/// </para>
/// </summary>
public sealed class DailyOptions
{
    public const string Section = "Daily";

    /// <summary>Une copie superficielle (les listes et dictionnaires sont partagés, jamais modifiés) : de quoi essayer une valeur sans toucher aux réglages en vigueur.</summary>
    public DailyOptions Copy() => (DailyOptions)MemberwiseClone();

    /// <summary>Morceaux d'un nouveau défi. Un défi déjà généré garde les siens (la fin de partie compte les morceaux réels, piège 38).</summary>
    [HotSetting(Group = "daily", Min = 1, Max = 20, Effective = nameof(EffectiveTracksPerChallenge))]
    public int TracksPerChallenge { get; set; } = DefaultTracksPerChallenge;

    public const int DefaultTracksPerChallenge = 5;

    /// <summary>Le nombre de morceaux d'un nouveau défi : un réglage aberrant (0, négatif) retombe sur la valeur par défaut.</summary>
    public int EffectiveTracksPerChallenge => TracksPerChallenge >= 1 ? TracksPerChallenge : DefaultTracksPerChallenge;

    /// <summary>
    /// La part du pool jouable en cooldown, en pourcentage (#275) : le cooldown en jours s'en déduit à chaque tirage
    /// (<see cref="Domain.TrackCooldown.Days"/>), il suit donc la taille du pool. Modifiable en haut de l'onglet Morceaux de l'admin.
    /// </summary>
    [HotSetting(Group = "daily", Min = MinTrackCooldownPoolPercent, Max = MaxTrackCooldownPoolPercent, Effective = nameof(EffectiveTrackCooldownPoolPercent))]
    public int TrackCooldownPoolPercent { get; set; } = DefaultTrackCooldownPoolPercent;

    public const int DefaultTrackCooldownPoolPercent = 75;

    /// <summary>Bornes de la part du pool en cooldown : au-delà de 90 %, le tirage deviendrait trop étroit (et à 100 %, impossible).</summary>
    public const int MinTrackCooldownPoolPercent = 10;

    public const int MaxTrackCooldownPoolPercent = 90;

    public static bool IsValidTrackCooldownPoolPercent(int percent) => percent is >= MinTrackCooldownPoolPercent and <= MaxTrackCooldownPoolPercent;

    /// <summary>Une part hors bornes (une faute de saisie en base) retombe sur la valeur par défaut, comme pour le tirage.</summary>
    public int EffectiveTrackCooldownPoolPercent =>
        IsValidTrackCooldownPoolPercent(TrackCooldownPoolPercent) ? TrackCooldownPoolPercent : DefaultTrackCooldownPoolPercent;

    /// <summary>Les paliers d'écoute, en secondes.</summary>
    [NotHotSetting("les paliers vont avec le barème des points (DurationScores) : on règle les deux ensemble, en SQL")]
    public decimal[]? AllowedDurationsSeconds { get; set; }

    public static readonly decimal[] DefaultAllowedDurationsSeconds = [.. DurationScale.AllowedSeconds];

    /// <summary>
    /// Un palier que la base garde tel quel (colonnes <c>numeric(4,2)</c>) : positif, de moins de 100 s, avec au plus deux décimales. Sinon le
    /// palier relu (0,33) ne serait plus celui annoncé (0,333), et la réponse suivante serait refusée sous le plancher.
    /// </summary>
    public static bool IsStorableDuration(decimal seconds) => seconds is > 0 and < 100 && decimal.Round(seconds, 2) == seconds;

    /// <summary>
    /// Les paliers, triés : jamais vide. Un réglage vide, ou dont un palier ne tient pas dans la base, retombe sur les paliers par défaut
    /// (le contrôle du démarrage le refuse, mais un réglage changé à chaud n'y passe pas).
    /// </summary>
    public IReadOnlyList<decimal> EffectiveAllowedDurationsSeconds =>
        AllowedDurationsSeconds is { Length: > 0 } configured && configured.All(IsStorableDuration)
            ? configured.Distinct().Order().ToArray()
            : DefaultAllowedDurationsSeconds;

    /// <summary>Les points de chaque palier (une liste d'objets : le binder .NET ne lit pas un dictionnaire à clé décimale).</summary>
    [NotHotSetting("liste d'objets (palier, points) : réglée en SQL avec les paliers")]
    public List<DurationScore>? DurationScores { get; set; }

    public static readonly DurationScore[] DefaultDurationScores = [.. DurationScale.Scores];

    public IReadOnlyList<DurationScore> EffectiveDurationScores =>
        DurationScores is { Count: > 0 } configured ? configured : DefaultDurationScores;

    /// <summary>
    /// Le score d'une réponse donnée à la **seconde tentative**, en pourcentage de celui de la première : 70 vaut 70 % (le palier du dernier
    /// écouté, puis la moitié si un seul des deux est trouvé). 0 : pas de seconde tentative.
    /// </summary>
    [HotSetting(Group = "daily", Min = 0, Max = 100, Effective = nameof(EffectiveRetryScorePercent))]
    public int RetryScorePercent { get; set; } = DefaultRetryScorePercent;

    public const int DefaultRetryScorePercent = 70;

    public static bool IsValidRetryScorePercent(int percent) => percent is >= 0 and <= 100;

    /// <summary>Ce qui s'applique : une valeur hors de 0 à 100 retombe sur le défaut (c'est ce que l'écran Réglages montre).</summary>
    public int EffectiveRetryScorePercent => IsValidRetryScorePercent(RetryScorePercent) ? RetryScorePercent : DefaultRetryScorePercent;

    /// <summary>
    /// Les indices accordés au joueur pour **tout le défi** (pas par morceau), à placer où il veut : 0 en désactive. Au plus
    /// <see cref="MaxHintsPerChallenge"/>, pour que la rangée d'ampoules reste lisible.
    /// </summary>
    [HotSetting(Group = "hints", Min = 0, Max = MaxHintsPerChallenge, Effective = nameof(EffectiveHintsPerChallenge))]
    public int HintsPerChallenge { get; set; } = DefaultHintsPerChallenge;

    public const int DefaultHintsPerChallenge = 2;

    public const int MaxHintsPerChallenge = 5;

    public static bool IsValidHintsPerChallenge(int count) => count is >= 0 and <= MaxHintsPerChallenge;

    /// <summary>Ce qui s'applique : une valeur hors de 0 à <see cref="MaxHintsPerChallenge"/> retombe sur le défaut.</summary>
    public int EffectiveHintsPerChallenge => IsValidHintsPerChallenge(HintsPerChallenge) ? HintsPerChallenge : DefaultHintsPerChallenge;

    /// <summary>
    /// Les durées d'écoute qui ouvrent chaque niveau d'indice : le niveau <c>n</c> s'ouvre quand le serveur a vu écouter au moins
    /// <c>HintUnlockDurationsSeconds[n - 1]</c>. De 1 à <see cref="TrackHints.LevelCount"/> valeurs, positives et strictement croissantes.
    /// </summary>
    [HotSetting(Group = "hints", Min = 0.01, Max = 99.99, Effective = nameof(EffectiveHintUnlockDurationsSeconds))]
    public decimal[]? HintUnlockDurationsSeconds { get; set; }

    public static readonly decimal[] DefaultHintUnlockDurationsSeconds = [1m, 3m, 5m, 10m];

    /// <summary>Des seuils valides : de 1 à quatre, tenant dans la base, positifs et strictement croissants.</summary>
    public static bool IsValidHintUnlockDurations(IReadOnlyList<decimal> seconds)
    {
        if (seconds.Count is < 1 or > TrackHints.LevelCount || !seconds.All(IsStorableDuration))
            return false;
        for (var i = 1; i < seconds.Count; i++)
        {
            if (seconds[i] <= seconds[i - 1])
                return false;
        }

        return true;
    }

    /// <summary>Les seuils en vigueur : un réglage absent ou incohérent retombe sur les seuils par défaut (le contrôle du démarrage le refuse).</summary>
    public IReadOnlyList<decimal> EffectiveHintUnlockDurationsSeconds =>
        HintUnlockDurationsSeconds is { Length: > 0 } configured && IsValidHintUnlockDurations(configured)
            ? configured
            : DefaultHintUnlockDurationsSeconds;

    /// <summary>+1 gel à chaque multiple de ce nombre de jours de série (0 : aucun gel gagné).</summary>
    [HotSetting(Group = "streaks", Min = 0, Max = 365)]
    public int StreakFreezeEveryDays { get; set; } = DefaultStreakFreezeEveryDays;

    public const int DefaultStreakFreezeEveryDays = 7;

    [HotSetting(Group = "streaks", Min = 0, Max = 10)]
    public int StreakFreezeMax { get; set; } = DefaultStreakFreezeMax;

    public const int DefaultStreakFreezeMax = 2;

    [HotSetting(Group = "streaks", Min = 0, Max = 365)]
    public int StreakLostNudgeMinDays { get; set; } = DefaultStreakLostNudgeMinDays;

    public const int DefaultStreakLostNudgeMinDays = 2;

    public StreakRules StreakRules => new(StreakFreezeEveryDays, StreakFreezeMax, StreakLostNudgeMinDays);
}
