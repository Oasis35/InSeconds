using InSeconds.Api.Infrastructure.Settings;
using InSeconds.Api.Modules.Catalogue.Contracts;
using Microsoft.Extensions.Options;

namespace InSeconds.Api.Modules.Daily.Application;

/// <summary>Les règles de cohérence du contrôle de démarrage, appliquées par l'écran Réglages à une valeur essayée avant de l'écrire.</summary>
public sealed class DailyHotSettingsCheck : IHotSettingsCheck<DailyOptions>
{
    public IReadOnlyList<string> Problems(DailyOptions options) => DailyOptionsChecks.Problems(options);
}

/// <summary>
/// Un défi de <c>TracksPerChallenge</c> morceaux doit pouvoir se tirer hors cooldown : sinon la tâche de minuit réessaierait en boucle. Le contrôle
/// a besoin du nombre de morceaux jouables, donc de la base : c'est ce que les bornes seules ne disent pas.
/// </summary>
public sealed class TracksPerChallengeGuard(ITrackDirectory tracks, IOptionsMonitor<DailyOptions> options) : IHotSettingGuard
{
    public string Key => $"{DailyOptions.Section}:{nameof(DailyOptions.TracksPerChallenge)}";

    public async Task<string?> CheckAsync(object value, CancellationToken cancellationToken) =>
        GameSettingDefinitions.PoolProblem(
            (int)value, (await tracks.ListPlayableIdsAsync(cancellationToken)).Count, options.CurrentValue.EffectiveTrackCooldownPoolPercent);
}

/// <summary>
/// Le sens inverse du garde du pool : une part de cooldown plus haute peut rendre le pool insuffisant pour le nombre de morceaux d'un défi en
/// vigueur (30 morceaux jouables, 5 par défi : 75 % laisse 7 tirables, 90 % n'en laisse que 3).
/// </summary>
public sealed class TrackCooldownPoolPercentGuard(ITrackDirectory tracks, IOptionsMonitor<DailyOptions> options) : IHotSettingGuard
{
    public string Key => $"{DailyOptions.Section}:{nameof(DailyOptions.TrackCooldownPoolPercent)}";

    public async Task<string?> CheckAsync(object value, CancellationToken cancellationToken) =>
        GameSettingDefinitions.PoolProblem(
            options.CurrentValue.EffectiveTracksPerChallenge, (await tracks.ListPlayableIdsAsync(cancellationToken)).Count, (int)value);
}
