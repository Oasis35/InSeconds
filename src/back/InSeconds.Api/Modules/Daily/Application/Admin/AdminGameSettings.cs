using FluentValidation;
using InSeconds.Api.Infrastructure.Settings;
using InSeconds.Api.Modules.Catalogue.Contracts;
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
/// <para>
/// <paramref name="Stored"/> : ce qui s'écrit réellement en base quand la valeur n'est pas celle d'une clé à elle seule. Les seuils des indices sont une liste
/// (<c>Daily:HintUnlockDurationsSeconds</c>) : l'écran en règle chaque élément comme un entier, et l'écriture rend la liste entière.
/// </para>
/// </summary>
public sealed record GameSettingDefinition(
    string Name, int Default, int Min, int Max, Func<DailyOptions, int> Read, Action<DailyOptions, int> Write,
    Func<DailyOptions, int, (string Key, object Value)>? Stored = null)
{
    public string Key => $"{DailyOptions.Section}:{Name}";

    /// <summary>La clé et la valeur à écrire en base pour cette valeur, d'après les réglages en vigueur.</summary>
    public (string Key, object Value) StoredFor(DailyOptions current, int value) => Stored?.Invoke(current, value) ?? (Key, value);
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
        new(nameof(DailyOptions.HintsPerChallenge), DailyOptions.DefaultHintsPerChallenge, 0, DailyOptions.MaxHintsPerChallenge,
            o => DailyOptions.IsValidHintsPerChallenge(o.HintsPerChallenge) ? o.HintsPerChallenge : DailyOptions.DefaultHintsPerChallenge,
            (o, v) => o.HintsPerChallenge = v),
        HintUnlock(1), HintUnlock(2), HintUnlock(3), HintUnlock(4),
    ];

    /// <summary>
    /// Le seuil d'écoute du niveau d'indice <paramref name="level"/> (de 1 à 4), en secondes entières, de 1 à 99. Chacun est un élément de la liste
    /// <c>Daily:HintUnlockDurationsSeconds</c> : écrire un niveau réécrit la liste entière (les autres niveaux gardent leur valeur, ou leur défaut
    /// s'ils n'étaient pas réglés), et le contrôle de <see cref="DailyOptionsChecks"/> refuse une liste qui ne croît plus (on règle alors le plus haut d'abord).
    /// </summary>
    private static GameSettingDefinition HintUnlock(int level)
    {
        var index = level - 1;
        return new(
            $"HintLevel{level}Seconds", (int)DailyOptions.DefaultHintUnlockDurationsSeconds[index], 1, 99,
            o => (int)HintUnlockList(o)[index],
            (o, v) => o.HintUnlockDurationsSeconds = HintUnlockWith(o, index, v),
            (o, v) => ($"{DailyOptions.Section}:{nameof(DailyOptions.HintUnlockDurationsSeconds)}", HintUnlockWith(o, index, v)));
    }

    // Les quatre seuils en vigueur ; ceux qu'une liste plus courte ne règle pas gardent leur valeur par défaut.
    private static decimal[] HintUnlockList(DailyOptions options)
    {
        var configured = options.EffectiveHintUnlockDurationsSeconds;
        return Enumerable.Range(0, DailyOptions.DefaultHintUnlockDurationsSeconds.Length)
            .Select(i => i < configured.Count ? configured[i] : DailyOptions.DefaultHintUnlockDurationsSeconds[i])
            .ToArray();
    }

    private static decimal[] HintUnlockWith(DailyOptions options, int index, int value)
    {
        var list = HintUnlockList(options);
        list[index] = value;
        return list;
    }

    public static GameSettingDefinition? Find(string name) => All.FirstOrDefault(d => d.Name == name);

    /// <summary>
    /// Pourquoi cette valeur ne peut pas être écrite (vide : elle peut). Les mêmes règles que le contrôle du démarrage, appliquées aux réglages
    /// **en vigueur** avec cette valeur : un problème qui existait déjà avant (un autre réglage faux en base) ne bloque pas celui-ci, seul ce que
    /// la valeur ajoute remonte. Sans réglages en vigueur, la valeur est posée sur les réglages par défaut.
    /// </summary>
    public static string? Problem(GameSettingDefinition definition, int value, DailyOptions? current = null)
    {
        if (value < definition.Min || value > definition.Max)
            return $"{definition.Key} : de {definition.Min} à {definition.Max}.";
        var candidate = current?.Copy() ?? new DailyOptions();
        definition.Write(candidate, value);
        IReadOnlyList<string> before = current is null ? [] : DailyOptionsChecks.Problems(current);
        return DailyOptionsChecks.Problems(candidate).FirstOrDefault(p => !before.Contains(p));
    }

    /// <summary>
    /// Un défi de <paramref name="tracksPerChallenge"/> morceaux doit pouvoir se tirer hors cooldown : il faut au moins autant de morceaux
    /// jouables en dehors de la part du pool en cooldown. Sinon la tâche de minuit réessaierait en boucle (vide : le pool suffit).
    /// </summary>
    public static string? PoolProblem(int tracksPerChallenge, int playableCount, int cooldownPoolPercent)
    {
        var available = playableCount * (100 - cooldownPoolPercent) / 100;
        return tracksPerChallenge > available
            ? $"{DailyOptions.Section}:{nameof(DailyOptions.TracksPerChallenge)} : le pool ne suffit pas ({available} morceaux tirables hors cooldown pour {tracksPerChallenge} demandés)."
            : null;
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
    public static async Task<ProblemDetails> ValidateAsync(
        UpdateGameSetting request, string key, IOptionsMonitor<DailyOptions> options, ITrackDirectory tracks, CancellationToken ct)
    {
        var definition = GameSettingDefinitions.Find(key);
        if (definition is null)
            return DailyProblems.SettingUnknown(key);
        var value = request.Value!.Value;
        var current = options.CurrentValue;
        if (GameSettingDefinitions.Problem(definition, value, current) is { } problem)
            return DailyProblems.SettingInvalid(problem);
        if (definition.Name == nameof(DailyOptions.TracksPerChallenge)
            && GameSettingDefinitions.PoolProblem(value, (await tracks.ListPlayableIdsAsync(ct)).Count, current.EffectiveTrackCooldownPoolPercent) is { } poolProblem)
            return DailyProblems.SettingInvalid(poolProblem);
        return WolverineContinue.NoProblems;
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
        var (storedKey, storedValue) = definition.StoredFor(options.CurrentValue, value);
        await settings.SetAsync(storedKey, storedValue, ct);
        DailyLog.GameSettingChanged(logger, definition.Key, before, value, player.PlayerId);
        return GameSettingResponse.From(definition, options.CurrentValue);
    }
}
