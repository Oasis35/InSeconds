using System.Reflection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Options;

namespace InSeconds.Api.Infrastructure.Settings;

/// <summary>
/// Les règles de cohérence d'une classe d'options, que le moteur applique à une valeur essayée **avant** de l'écrire (celles du contrôle de
/// démarrage du module, par exemple). Volontairement distinct de <c>IValidateOptions&lt;T&gt;</c> : ce dernier, enregistré, ferait lever
/// <c>IOptionsMonitor.CurrentValue</c> sur une valeur aberrante en base, alors que le jeu retombe sur le défaut.
/// </summary>
public interface IHotSettingsCheck<in TOptions>
{
    /// <summary>Ce qui est faux dans ces options (vide si tout va bien).</summary>
    IReadOnlyList<string> Problems(TOptions options);
}

/// <summary>
/// Un contrôle d'un réglage qui a besoin de la base ou d'un autre service (le pool de morceaux, par exemple), appliqué avant l'écriture.
/// Enregistré par le module qui porte le réglage ; un seul garde par clé.
/// </summary>
public interface IHotSettingGuard
{
    /// <summary>La clé complète du réglage gardé (<c>Daily:TracksPerChallenge</c>).</summary>
    string Key { get; }

    /// <summary>Pourquoi cette valeur ne peut pas être écrite (vide : elle peut). <paramref name="value"/> est le CLR lu (un <c>int</c> pour un entier).</summary>
    Task<string?> CheckAsync(object value, CancellationToken cancellationToken);
}

/// <summary>Les réglages d'une classe d'options, vus sans en connaître le type.</summary>
public interface IHotSettingsSource
{
    IReadOnlyList<HotSettingDescriptor> Descriptors { get; }

    /// <summary>Les options en vigueur (relues à chaque appel, jamais gardées).</summary>
    object Current { get; }

    /// <summary>
    /// Ce que cette valeur ajouterait aux incohérences des options en vigueur : un problème qui existait déjà (un autre réglage faux en base) ne
    /// bloque pas celui-ci.
    /// </summary>
    IReadOnlyList<string> NewProblems(HotSettingDescriptor descriptor, object parsed);
}

/// <summary>
/// Découvre par réflexion les propriétés <see cref="HotSettingAttribute"/> d'une classe d'options (<paramref name="section"/> = sa section de
/// configuration) et sert leur valeur en vigueur. Un module l'enregistre par <see cref="HotSettingsExtensions.AddHotSettings{TOptions}"/>.
/// </summary>
internal sealed class HotSettingsSource<TOptions>(
    string section, IOptionsMonitor<TOptions> options, IEnumerable<IHotSettingsCheck<TOptions>> checks, IReadOnlyDictionary<string, Attribute>? annotations = null)
    : IHotSettingsSource
    where TOptions : class, new()
{
    private static readonly MethodInfo CloneMethod =
        typeof(object).GetMethod("MemberwiseClone", BindingFlags.Instance | BindingFlags.NonPublic)!;

    public IReadOnlyList<HotSettingDescriptor> Descriptors { get; } = Discover(section, annotations);

    public object Current => options.CurrentValue;

    public IReadOnlyList<string> NewProblems(HotSettingDescriptor descriptor, object parsed)
    {
        var current = options.CurrentValue;
        var candidate = (TOptions)CloneMethod.Invoke(current, null)!;
        descriptor.Write(candidate, parsed);
        var before = checks.SelectMany(c => c.Problems(current)).ToHashSet();
        return checks.SelectMany(c => c.Problems(candidate)).Where(p => !before.Contains(p)).ToList();
    }

    private static List<HotSettingDescriptor> Discover(string section, IReadOnlyDictionary<string, Attribute>? annotations)
    {
        var defaults = new TOptions();
        return typeof(TOptions)
            .GetProperties(BindingFlags.Public | BindingFlags.Instance)
            .Select(p => (Property: p, Attribute: HotSettingsAnnotations.HotSettingOf(p, annotations)))
            .Where(x => x.Attribute is not null)
            .OrderBy(x => x.Property.MetadataToken)
            .Select(x => new HotSettingDescriptor(section, x.Property, x.Attribute!, defaults))
            .ToList();
    }
}

/// <summary>
/// Où se lit l'annotation d'une propriété d'options : sur la propriété (<see cref="HotSettingAttribute"/>, <see cref="NotHotSettingAttribute"/>), ou, pour une
/// classe d'un projet qui ne connaît pas l'API (le client Deezer), dans un dictionnaire (nom de la propriété, attribut) donné à
/// <see cref="HotSettingsExtensions.AddHotSettings{TOptions}"/>. Le contrat « chaque propriété d'options a une réponse » est vérifié par un test d'architecture.
/// </summary>
public static class HotSettingsAnnotations
{
    public static HotSettingAttribute? HotSettingOf(PropertyInfo property, IReadOnlyDictionary<string, Attribute>? annotations) =>
        annotations is not null && annotations.TryGetValue(property.Name, out var external)
            ? external as HotSettingAttribute
            : property.GetCustomAttribute<HotSettingAttribute>();

    public static NotHotSettingAttribute? NotHotSettingOf(PropertyInfo property, IReadOnlyDictionary<string, Attribute>? annotations) =>
        annotations is not null && annotations.TryGetValue(property.Name, out var external)
            ? external as NotHotSettingAttribute
            : property.GetCustomAttribute<NotHotSettingAttribute>();

    /// <summary>La propriété a une réponse : réglage, ou « n'en est pas un, voici pourquoi ».</summary>
    public static bool IsClassified(PropertyInfo property, IReadOnlyDictionary<string, Attribute>? annotations) =>
        HotSettingOf(property, annotations) is not null || NotHotSettingOf(property, annotations) is not null;
}

public static class HotSettingsExtensions
{
    /// <summary>
    /// Expose à l'écran Réglages les propriétés annotées <see cref="HotSettingAttribute"/> de <typeparamref name="TOptions"/>. Les options doivent
    /// déjà être liées à leur section (<c>AddOptions&lt;T&gt;().BindConfiguration(section)</c>). <paramref name="annotations"/> : les annotations d'une classe qui ne peut pas porter les attributs (voir <see cref="HotSettingsAnnotations"/>). Une annotation sur un type non pris en charge fait
    /// échouer le démarrage, pas l'écran.
    /// </summary>
    // Une annotation externe qui nomme une propriété inexistante ou qui n'est ni un réglage ni un « n'en est pas un » ferait disparaître le réglage en silence.
    private static void ValidateAnnotations<TOptions>(IReadOnlyDictionary<string, Attribute>? annotations)
    {
        if (annotations is null)
            return;
        var names = typeof(TOptions).GetProperties(BindingFlags.Public | BindingFlags.Instance).Select(p => p.Name).ToHashSet();
        foreach (var (name, annotation) in annotations)
        {
            if (!names.Contains(name))
                throw new InvalidOperationException($"{typeof(TOptions).Name} : l'annotation « {name} » ne nomme aucune propriété.");
            if (annotation is not (HotSettingAttribute or NotHotSettingAttribute))
                throw new InvalidOperationException($"{typeof(TOptions).Name}.{name} : une annotation est un HotSettingAttribute ou un NotHotSettingAttribute.");
        }
    }

    public static IServiceCollection AddHotSettings<TOptions>(
        this IServiceCollection services, string section, IReadOnlyDictionary<string, Attribute>? annotations = null)
        where TOptions : class, new()
    {
        ValidateAnnotations<TOptions>(annotations);
        services.AddSingleton<IHotSettingsSource>(sp => new HotSettingsSource<TOptions>(
            section, sp.GetRequiredService<IOptionsMonitor<TOptions>>(), sp.GetServices<IHotSettingsCheck<TOptions>>(), annotations));
        // Construit les sources dès le démarrage : une annotation sur un type non pris en charge échoue ici, pas au premier GET de l'admin.
        services.TryAddEnumerable(ServiceDescriptor.Singleton<IHostedService, HotSettingsStartupCheck>());
        return services;
    }
}

/// <summary>
/// Instancie chaque source de réglages au démarrage (l'API refuse de démarrer sur une annotation invalide), et refuse une clé annoncée deux fois
/// ou gardée deux fois (le moteur n'applique qu'un garde par clé : le second serait ignoré en silence).
/// </summary>
internal sealed class HotSettingsStartupCheck(IEnumerable<IHotSettingsSource> sources, IServiceScopeFactory scopes) : IHostedService
{
    public Task StartAsync(CancellationToken cancellationToken)
    {
        var duplicate = sources.SelectMany(s => s.Descriptors).GroupBy(d => d.Key).FirstOrDefault(g => g.Count() > 1);
        if (duplicate is not null)
            throw new InvalidOperationException($"Le réglage {duplicate.Key} est annoncé deux fois.");
        // Les gardes vivent le temps d'une requête (ils lisent la base) : on les résout dans une portée.
        using var scope = scopes.CreateScope();
        var doubled = scope.ServiceProvider.GetServices<IHotSettingGuard>().GroupBy(g => g.Key).FirstOrDefault(g => g.Count() > 1);
        return doubled is null
            ? Task.CompletedTask
            : throw new InvalidOperationException($"Le réglage {doubled.Key} a deux gardes : un seul est permis.");
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}
