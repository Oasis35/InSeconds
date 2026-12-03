using FluentValidation;
using InSeconds.Api.Infrastructure.Settings;
using InSeconds.Api.Modules.Players.Contracts;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using Wolverine;
using Wolverine.Attributes;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Daily.Application;

/// <summary>
/// Un réglage du jeu que l'admin peut modifier : sa clé complète, son défaut et ses bornes. **Liste courte et fermée** : seuls les entiers
/// utiles au pilotage y figent, jamais une clé, un secret, un hôte ni une adresse. Les bornes sont celles de <see cref="DailyOptionsChecks"/>
/// quand il en a, sinon un plafond raisonnable pour l'écran.
/// </summary>
public sealed record GameSettingDefinition(
    string Name, int Default, int Min, int Max, Func<DailyOptions, int> Read, Action<DailyOptions, int> Write)
{
    public string Key => $"{DailyOptions.Section}:{Name}";
}

public static class GameSettingDefinitions
{
    public static readonly IReadOnlyList<GameSettingDefinition> All =
    [
        new(nameof(DailyOptions.TracksPerChallenge), DailyOptions.DefaultTracksPerChallenge, 1, 20,
            o => o.EffectiveTracksPerChallenge, (o, v) => o.TracksPerChallenge = v),
        new(nameof(DailyOptions.TrackCooldownPoolPercent), DailyOptions.DefaultTrackCooldownPoolPercent,
            DailyOptions.MinTrackCooldownPoolPercent, DailyOptions.MaxTrackCooldownPoolPercent,
            o => o.EffectiveTrackCooldownPoolPercent, (o, v) => o.TrackCooldownPoolPercent = v),
        new(nameof(DailyOptions.RetryScorePercent), DailyOptions.DefaultRetryScorePercent, 0, 100,
            o => DailyOptions.IsValidRetryScorePercent(o.RetryScorePercent) ? o.RetryScorePercent : DailyOptions.DefaultRetryScorePercent,
            (o, v) => o.RetryScorePercent = v),
        new(nameof(DailyOptions.StreakFreezeEveryDays), DailyOptions.DefaultStreakFreezeEveryDays, 0, 365,
            o => o.StreakFreezeEveryDays, (o, v) => o.StreakFreezeEveryDays = v),
        new(nameof(DailyOptions.StreakFreezeMax), DailyOptions.DefaultStreakFreezeMax, 0, 10,
            o => o.StreakFreezeMax, (o, v) => o.StreakFreezeMax = v),
    ];

    public static GameSettingDefinition? Find(string name) => All.FirstOrDefault(d => d.Name == name);

    /// <summary>
    /// Pourquoi cette valeur ne peut pas être écrite (vide : elle peut). Les mêmes règles que le contrôle du démarrage : la valeur est posée sur
    /// des réglages par défaut (valides), donc seuls les problèmes de **cette** valeur remontent.
    /// </summary>
    public static string? Problem(GameSettingDefinition definition, int value)
    {
        if (value < definition.Min || value > definition.Max)
            return $"{definition.Key} : de {definition.Min} à {definition.Max}.";
        var candidate = new DailyOptions();
        definition.Write(candidate, value);
        return DailyOptionsChecks.Problems(candidate).FirstOrDefault();
    }
}

/// <param name="Key">Le chemin de configuration complet, aussi la clé de la route.</param>
/// <param name="Value">Ce qui s'applique maintenant (une valeur aberrante en base retombe sur le défaut, comme pour le jeu).</param>
public sealed record GameSettingResponse(string Key, int Value, int Default, int Min, int Max)
{
    public static GameSettingResponse From(GameSettingDefinition d, DailyOptions options) =>
        new(d.Key, d.Read(options), d.Default, d.Min, d.Max);
}

public sealed record GameSettingsResponse(IReadOnlyList<GameSettingResponse> Settings);

public static class GetAdminGameSettingsEndpoint
{
    /// <summary><c>GET /api/admin/daily/game-settings</c> : les réglages modifiables, avec leur valeur en vigueur, leur défaut et leurs bornes.</summary>
    [WolverineGet("/api/admin/daily/game-settings", OperationId = "getAdminGameSettings")]
    public static GameSettingsResponse Get(IOptionsMonitor<DailyOptions> options) =>
        new(GameSettingDefinitions.All.Select(d => GameSettingResponse.From(d, options.CurrentValue)).ToList());
}

/// <summary><c>Value</c> est nullable pour que l'absence du champ soit un 400 (un <c>int</c> prendrait 0 et écrirait 0 sans erreur).</summary>
public sealed record UpdateGameSetting(int? Value);

public sealed class UpdateGameSettingValidator : AbstractValidator<UpdateGameSetting>
{
    public UpdateGameSettingValidator() => RuleFor(x => x.Value).NotNull();
}

public static class UpdateAdminGameSettingEndpoint
{
    /// <summary>Refuse une clé hors liste (404) ou une valeur hors bornes ou incohérente (400), **avant** toute écriture.</summary>
    public static ProblemDetails Validate(UpdateGameSetting request, string key)
    {
        var definition = GameSettingDefinitions.Find(key);
        if (definition is null)
            return DailyProblems.SettingUnknown(key);
        return GameSettingDefinitions.Problem(definition, request.Value!.Value) is { } problem
            ? DailyProblems.SettingInvalid(problem)
            : WolverineContinue.NoProblems;
    }

    /// <summary>
    /// <c>PUT /api/admin/daily/game-settings/{key}</c> : enregistre le réglage (<c>SettingsStore.SetAsync</c>, relu à chaud) et le rend. La clé est le
    /// nom de la propriété (<c>TracksPerChallenge</c>). **Non transactionnelle** : le rechargement doit voir la ligne déjà enregistrée. Journal :
    /// la clé, l'ancienne et la nouvelle valeur, l'identifiant (jamais un email) de l'admin.
    /// </summary>
    [NonTransactional]
    [WolverinePut("/api/admin/daily/game-settings/{key}", OperationId = "updateAdminGameSetting")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public static async Task<GameSettingResponse> Put(
        UpdateGameSetting request, string key, [NotBody] SettingsStore settings, [NotBody] IOptionsMonitor<DailyOptions> options,
        [NotBody] ICurrentPlayer player, ILogger<UpdateGameSetting> logger, CancellationToken ct)
    {
        var definition = GameSettingDefinitions.Find(key)!;
        var before = definition.Read(options.CurrentValue);
        var value = request.Value!.Value;
        await settings.SetAsync(definition.Key, value, ct);
        DailyLog.GameSettingChanged(logger, definition.Key, before, value, player.PlayerId);
        return GameSettingResponse.From(definition, options.CurrentValue);
    }
}
