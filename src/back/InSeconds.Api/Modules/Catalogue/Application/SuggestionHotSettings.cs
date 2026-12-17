using InSeconds.Api.Infrastructure.Settings;

namespace InSeconds.Api.Modules.Catalogue.Application;

/// <summary>
/// La répartition visée par tranche d'années doit avoir une valeur par tranche, jamais négative, et faire 100 : sinon la jauge de « Sources » retomberait
/// en silence sur la répartition par défaut. Vide (aucune valeur écrite), elle est valide : c'est le défaut.
/// </summary>
public sealed class SuggestionHotSettingsCheck : IHotSettingsCheck<SuggestionOptions>
{
    public IReadOnlyList<string> Problems(SuggestionOptions options) =>
        options.YearTargetPercents is { Count: > 0 } targets
        && (targets.Count != PoolBalance.DefaultTargets.Count || targets.Any(p => p < 0) || targets.Sum() != 100)
            ? [$"{SuggestionOptions.Section}:YearTargetPercents : {PoolBalance.DefaultTargets.Count} valeurs, jamais négatives, qui font 100 au total."]
            : [];
}
