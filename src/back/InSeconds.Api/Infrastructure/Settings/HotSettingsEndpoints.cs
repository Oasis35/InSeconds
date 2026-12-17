using System.Text.Json;
using FluentValidation;
using InSeconds.Api.Infrastructure.Errors;
using Microsoft.AspNetCore.Mvc;
using Wolverine;
using Wolverine.Attributes;
using Wolverine.Http;

namespace InSeconds.Api.Infrastructure.Settings;

/// <summary>Un réglage tel que l'écran l'affiche. Les valeurs sont du JSON : un nombre, un booléen, ou un tableau de nombres pour une liste.</summary>
/// <param name="Key">Le chemin de configuration complet, aussi la clé de la route.</param>
/// <param name="Group">La rubrique de la grille.</param>
/// <param name="Kind"><c>integer</c>, <c>decimal</c>, <c>boolean</c> ou <c>duration</c> (en secondes).</param>
/// <param name="Value">Ce qui s'applique maintenant (une valeur aberrante en base retombe sur le défaut, comme pour le jeu).</param>
public sealed record HotSettingResponse(
    string Key, string Group, string Kind, bool IsList, JsonElement Value, JsonElement Default, double? Min, double? Max,
    string LabelKey, string HelpKey);

public sealed record HotSettingsResponse(IReadOnlyList<HotSettingResponse> Settings);

/// <summary>Codes d'erreur de l'écran Réglages (préfixe <c>admin.</c>). Ne jamais renommer un code publié : le front les traduit.</summary>
public static class HotSettingsErrorCodes
{
    /// <summary>La clé n'est pas un réglage que l'admin a le droit de modifier (<c>PUT /api/admin/settings/{key}</c>).</summary>
    public const string SettingUnknown = "admin.setting_unknown";

    /// <summary>La valeur est hors des bornes du réglage, d'un autre type ou incohérente : rien n'est écrit (le démarrage la refuserait).</summary>
    public const string SettingInvalid = "admin.setting_invalid";
}

/// <summary>Le corps d'un <c>PUT</c> : <c>Value</c> est nullable pour que l'absence du champ soit un 400 (et jamais une écriture de zéro).</summary>
public sealed record UpdateHotSetting(JsonElement? Value);

public sealed class UpdateHotSettingValidator : AbstractValidator<UpdateHotSetting>
{
    public UpdateHotSettingValidator() => RuleFor(x => x.Value).NotNull();
}

/// <summary>Le moteur : liste les réglages que les modules ont annoncés, contrôle une valeur et l'écrit.</summary>
public sealed class HotSettingsService(
    IEnumerable<IHotSettingsSource> sources, IEnumerable<IHotSettingGuard> guards, SettingsStore store, ILogger<HotSettingsService> logger)
{
    public HotSettingsResponse List() =>
        new(sources.SelectMany(s => s.Descriptors.Select(d => Describe(d, s.Current))).ToList());

    /// <summary>Refuse une clé inconnue (404), un type ou des bornes qui ne vont pas, une valeur incohérente ou un garde qui s'y oppose (400), **avant** toute écriture.</summary>
    public async Task<ProblemDetails> ValidateAsync(string key, JsonElement? value, CancellationToken ct)
    {
        var (source, descriptor) = Find(key);
        if (descriptor is null)
            return ApiProblem.Of(StatusCodes.Status404NotFound, HotSettingsErrorCodes.SettingUnknown, $"Réglage inconnu : {key}.");
        if (!descriptor.TryParse(value!.Value, out var parsed, out var problem))
            return ApiProblem.Of(StatusCodes.Status400BadRequest, HotSettingsErrorCodes.SettingInvalid, problem!);
        if (source!.NewProblems(descriptor, parsed!).FirstOrDefault() is { } inconsistent)
            return ApiProblem.Of(StatusCodes.Status400BadRequest, HotSettingsErrorCodes.SettingInvalid, inconsistent);
        var guard = guards.FirstOrDefault(g => g.Key == key);
        if (guard is not null && await guard.CheckAsync(parsed!, ct) is { } refusal)
            return ApiProblem.Of(StatusCodes.Status400BadRequest, HotSettingsErrorCodes.SettingInvalid, refusal);
        return WolverineContinue.NoProblems;
    }

    /// <summary>Écrit le réglage (relu à chaud) et le rend. Appelé après <see cref="ValidateAsync"/>.</summary>
    public async Task<HotSettingResponse> SetAsync(string key, JsonElement value, CancellationToken ct)
    {
        var (source, descriptor) = Find(key);
        descriptor!.TryParse(value, out var parsed, out _);
        var before = descriptor.Read(source!.Current);
        await store.SetAsync(key, descriptor.ToStored(parsed!), ct);
        HotSettingsLog.Changed(logger, key, JsonSerializer.Serialize(before), JsonSerializer.Serialize(descriptor.ToApiValue(parsed!)));
        return Describe(descriptor, source.Current);
    }

    private (IHotSettingsSource? Source, HotSettingDescriptor? Descriptor) Find(string key)
    {
        foreach (var source in sources)
        {
            if (source.Descriptors.FirstOrDefault(d => d.Key == key) is { } descriptor)
                return (source, descriptor);
        }

        return (null, null);
    }

    private static HotSettingResponse Describe(HotSettingDescriptor d, object options) => new(
        d.Key, d.Group, d.Kind.ToString().ToLowerInvariant(), d.IsList,
        JsonSerializer.SerializeToElement(d.Read(options)), JsonSerializer.SerializeToElement(d.Default), d.Min, d.Max, d.LabelKey, d.HelpKey);
}

public static partial class HotSettingsLog
{
    // L'admin qui change le réglage est dans la portée de journal « PlayerId » que pose la requête (identifiant, jamais un email).
    [LoggerMessage(EventId = 1960, Level = LogLevel.Information, Message = "Réglage {SettingKey} changé de {OldValue} à {NewValue}")]
    public static partial void Changed(ILogger logger, string settingKey, string oldValue, string newValue);
}

public static class GetHotSettingsEndpoint
{
    /// <summary><c>GET /api/admin/settings</c> : tous les réglages modifiables à chaud, avec leur valeur en vigueur, leur défaut, leurs bornes et leurs clés de traduction.</summary>
    [WolverineGet("/api/admin/settings", OperationId = "getAdminSettings")]
    public static HotSettingsResponse Get([NotBody] HotSettingsService settings) => settings.List();
}

public static class UpdateHotSettingEndpoint
{
    public static Task<ProblemDetails> ValidateAsync(UpdateHotSetting request, string key, [NotBody] HotSettingsService settings, CancellationToken ct) =>
        settings.ValidateAsync(key, request.Value, ct);

    /// <summary>
    /// <c>PUT /api/admin/settings/{key}</c> : enregistre le réglage (<c>SettingsStore.SetAsync</c>, relu à chaud) et le rend. La clé est le chemin
    /// complet (<c>Daily:HintsPerChallenge</c>). **Non transactionnelle** : le rechargement doit voir la ligne déjà enregistrée.
    /// </summary>
    [NonTransactional]
    [WolverinePut("/api/admin/settings/{key}", OperationId = "updateAdminSetting")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public static Task<HotSettingResponse> Put(UpdateHotSetting request, string key, [NotBody] HotSettingsService settings, CancellationToken ct) =>
        settings.SetAsync(key, request.Value!.Value, ct);
}
