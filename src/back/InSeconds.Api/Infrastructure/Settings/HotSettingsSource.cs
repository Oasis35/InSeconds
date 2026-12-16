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
    string section, IOptionsMonitor<TOptions> options, IEnumerable<IHotSettingsCheck<TOptions>> checks) : IHotSettingsSource
    where TOptions : class, new()
{
    private static readonly MethodInfo CloneMethod =
        typeof(object).GetMethod("MemberwiseClone", BindingFlags.Instance | BindingFlags.NonPublic)!;

    public IReadOnlyList<HotSettingDescriptor> Descriptors { get; } = Discover(section);

    public object Current => options.CurrentValue;

    public IReadOnlyList<string> NewProblems(HotSettingDescriptor descriptor, object parsed)
    {
        var current = options.CurrentValue;
        var candidate = (TOptions)CloneMethod.Invoke(current, null)!;
        descriptor.Write(candidate, parsed);
        var before = checks.SelectMany(c => c.Problems(current)).ToHashSet();
        return checks.SelectMany(c => c.Problems(candidate)).Where(p => !before.Contains(p)).ToList();
    }

    private static List<HotSettingDescriptor> Discover(string section)
    {
        var defaults = new TOptions();
        return typeof(TOptions)
            .GetProperties(BindingFlags.Public | BindingFlags.Instance)
            .Where(p => p.GetCustomAttribute<HotSettingAttribute>() is not null)
            .OrderBy(p => p.MetadataToken)
            .Select(p => new HotSettingDescriptor(section, p, p.GetCustomAttribute<HotSettingAttribute>()!, defaults))
            .ToList();
    }
}

public static class HotSettingsExtensions
{
    /// <summary>
    /// Expose à l'écran Réglages les propriétés annotées <see cref="HotSettingAttribute"/> de <typeparamref name="TOptions"/>. Les options doivent
    /// déjà être liées à leur section (<c>AddOptions&lt;T&gt;().BindConfiguration(section)</c>). Une annotation sur un type non pris en charge fait
    /// échouer le démarrage, pas l'écran.
    /// </summary>
    public static IServiceCollection AddHotSettings<TOptions>(this IServiceCollection services, string section)
        where TOptions : class, new()
    {
        services.AddSingleton<IHotSettingsSource>(sp => new HotSettingsSource<TOptions>(
            section, sp.GetRequiredService<IOptionsMonitor<TOptions>>(), sp.GetServices<IHotSettingsCheck<TOptions>>()));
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
