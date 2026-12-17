using InSeconds.Api.Infrastructure.Settings;

namespace InSeconds.Api.Modules.Catalogue.Application;

// Réglages de l'index local des suggestions de réponse (piège 57). Voir `.claude/rules/back/catalogue-deezer.md`.

/// <summary>Réglages de l'index local des suggestions, relus à chaud (<c>Catalogue:SuggestionIndex:*</c>). Une valeur hors bornes retombe sur le défaut.</summary>
public sealed class SuggestionIndexOptions
{
    public const string Section = "Catalogue:SuggestionIndex";

    public const int DefaultMinLocalResults = 10;
    public const int DefaultRetentionDays = 90;
    public const int DefaultMaxEntries = 200_000;

    /// <summary>Interrupteur : fermé, la recherche passe toujours par Deezer et l'index ne reçoit ni ne rend rien (la purge continue).</summary>
    [HotSetting(Group = "suggestionIndex")]
    public bool Enabled { get; set; } = true;

    /// <summary>
    /// Nombre de suggestions trouvées dans l'index à partir duquel on répond sans appeler Deezer (de 1 à 10, le nombre de suggestions rendues).
    /// Moins, Deezer répond (et enrichit l'index) ; si Deezer ne répond pas, ce que l'index a trouvé est rendu.
    /// </summary>
    [HotSetting(Group = "suggestionIndex", Min = 1, Max = SearchTracksEndpoint.ResultLimit, Effective = nameof(EffectiveMinLocalResults))]
    public int MinLocalResults { get; set; } = DefaultMinLocalResults;

    /// <summary>Une ligne que Deezer n'a pas renvoyée depuis ce nombre de jours est supprimée par la tâche nocturne (de 7 à 730).</summary>
    [HotSetting(Group = "suggestionIndex", Min = 7, Max = 730, Effective = nameof(EffectiveRetentionDays))]
    public int RetentionDays { get; set; } = DefaultRetentionDays;

    /// <summary>Au-delà de ce nombre de lignes, la tâche nocturne supprime les moins récemment revues (de 1 000 à 2 000 000 : le disque du VPS est le plafond réel).</summary>
    [HotSetting(Group = "suggestionIndex", Min = 1000, Max = 2000000, Effective = nameof(EffectiveMaxEntries))]
    public int MaxEntries { get; set; } = DefaultMaxEntries;

    public int EffectiveMinLocalResults => MinLocalResults is >= 1 and <= SearchTracksEndpoint.ResultLimit ? MinLocalResults : DefaultMinLocalResults;

    public int EffectiveRetentionDays => RetentionDays is >= 7 and <= 730 ? RetentionDays : DefaultRetentionDays;

    public int EffectiveMaxEntries => MaxEntries is >= 1_000 and <= 2_000_000 ? MaxEntries : DefaultMaxEntries;
}
