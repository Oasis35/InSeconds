using InSeconds.Deezer;

namespace InSeconds.Api.Infrastructure.Settings;

/// <summary>
/// Les réglages du client Deezer pour l'écran Réglages. Le projet <c>InSeconds.Deezer</c> ne connaît rien de l'API et ne peut donc pas porter
/// <see cref="HotSettingAttribute"/> : ses annotations sont ici, par nom de propriété (<see cref="HotSettingsAnnotations"/>). Une propriété de plus
/// dans <see cref="DeezerOptions"/> y a sa réponse, sinon le test d'architecture échoue.
/// </summary>
public static class DeezerHotSettings
{
    public static readonly IReadOnlyDictionary<string, Attribute> Annotations = new Dictionary<string, Attribute>
    {
        [nameof(DeezerOptions.BaseUrl)] = new NotHotSettingAttribute("adresse de l'API Deezer : réglée en SQL, jamais à l'écran"),
        [nameof(DeezerOptions.PreviewHostSuffix)] = new NotHotSettingAttribute("hôte du CDN des extraits : un contrôle de sécurité, réglé en SQL"),
        [nameof(DeezerOptions.ResilienceEnabled)] = new NotHotSettingAttribute("résilience HTTP : construite avec le client, coupée par la configuration des tests"),
        [nameof(DeezerOptions.CacheSlidingHours)] = new HotSettingAttribute
        {
            Group = "deezer",
            Min = 1,
            Max = 168,
            Effective = nameof(DeezerOptions.EffectiveCacheSlidingHours),
        },
        [nameof(DeezerOptions.CacheMaxHours)] = new HotSettingAttribute
        {
            Group = "deezer",
            Min = 1,
            Max = 720,
            Effective = nameof(DeezerOptions.EffectiveCacheMaxHours),
        },
        [nameof(DeezerOptions.CacheStaleDays)] = new HotSettingAttribute
        {
            Group = "deezer",
            Min = 0,
            Max = 90,
            Effective = nameof(DeezerOptions.EffectiveCacheStaleDays),
        },
        [nameof(DeezerOptions.RequestBudgetEnabled)] = new NotHotSettingAttribute("le filet de tout le quota Deezer (piège 16) : réglé en SQL, jamais à l'écran"),
        [nameof(DeezerOptions.RequestsPerWindow)] = new HotSettingAttribute
        {
            Group = "deezer",
            Min = DeezerOptions.MinRequestsPerWindow,
            Max = 1000,
            Effective = nameof(DeezerOptions.EffectiveRequestsPerWindow),
        },
        [nameof(DeezerOptions.BulkRequestsPerWindow)] = new HotSettingAttribute
        {
            Group = "deezer",
            Min = DeezerOptions.MinRequestsPerWindow,
            Max = 1000,
            Effective = nameof(DeezerOptions.EffectiveBulkRequestsPerWindow),
        },
        [nameof(DeezerOptions.RequestWindowSeconds)] = new NotHotSettingAttribute("la fenêtre de 5 s de Deezer (le plafond de la cohérence s'y calcule) : réglée en SQL"),
        [nameof(DeezerOptions.MaxQueuedRequests)] = new HotSettingAttribute
        {
            Group = "deezer",
            Min = DeezerOptions.MinMaxQueuedRequests,
            Max = 200,
            Effective = nameof(DeezerOptions.EffectiveMaxQueuedRequests),
        },
        [nameof(DeezerOptions.PreviewCacheEnabled)] = new NotHotSettingAttribute("couper la mémoire des adresses d'extrait renvoie chaque lecture à Deezer (piège 14) : réglé en SQL"),
        // Au-delà de 12, l'adresse est gardée moins d'une minute : le cache ne sert plus et chaque lecture repart chez Deezer.
        [nameof(DeezerOptions.PreviewMinRemainingMinutes)] = new HotSettingAttribute
        {
            Group = "deezer",
            Min = 1,
            Max = 12,
            Effective = nameof(DeezerOptions.EffectivePreviewMinRemainingMinutes),
        },
    };

    public static IServiceCollection AddDeezerHotSettings(this IServiceCollection services)
    {
        services.AddHotSettings<DeezerOptions>(DeezerOptions.Section, Annotations);
        services.AddSingleton<IHotSettingsCheck<DeezerOptions>, DeezerHotSettingsCheck>();
        return services;
    }
}

/// <summary>
/// Le plafond du cache ne peut pas être sous la durée glissante (une entrée serait supprimée avant de pouvoir « glisser »), et le budget d'appels ne peut pas
/// dépasser le plafond de Deezer (50 requêtes par 5 s et par IP, piège 16) : au-delà, Deezer répond par des erreurs en HTTP 200.
/// </summary>
public sealed class DeezerHotSettingsCheck : IHotSettingsCheck<DeezerOptions>
{
    // 10 appels par seconde : 50 par fenêtre de 5 s.
    private const int MaxCallsPerSecond = 10;

    public IReadOnlyList<string> Problems(DeezerOptions options)
    {
        var problems = new List<string>();
        if (options.CacheMaxHours < options.CacheSlidingHours)
            problems.Add($"{DeezerOptions.Section}:CacheMaxHours doit être au moins {DeezerOptions.Section}:CacheSlidingHours.");
        if (options.RequestsPerWindow > MaxCallsPerSecond * Math.Max(1, options.RequestWindowSeconds))
            problems.Add($"{DeezerOptions.Section}:RequestsPerWindow dépasse le plafond de Deezer ({MaxCallsPerSecond} appels par seconde, soit 50 par 5 s).");
        return problems;
    }
}
