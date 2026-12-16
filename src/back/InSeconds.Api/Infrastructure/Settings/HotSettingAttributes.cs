namespace InSeconds.Api.Infrastructure.Settings;

/// <summary>
/// Marque une propriété d'options comme **réglage modifiable à chaud** depuis l'écran Réglages de l'admin. Le moteur
/// (<see cref="HotSettingsService"/>) la découvre par réflexion : aucun endpoint ni écran à écrire pour un réglage de plus.
/// <para>
/// Types acceptés : <c>int</c>, <c>long</c>, <c>double</c>, <c>decimal</c>, <c>bool</c>, <see cref="TimeSpan"/> (échangé en secondes, décimales
/// comprises) et les tableaux ou <c>List&lt;T&gt;</c> de nombres ou de durées. Une liste d'objets ou une chaîne n'en sont pas : le moteur refuse
/// l'annotation au démarrage plutôt que de l'ignorer.
/// </para>
/// </summary>
[AttributeUsage(AttributeTargets.Property, AllowMultiple = false, Inherited = false)]
public sealed class HotSettingAttribute : Attribute
{
    /// <summary>La rubrique de la grille (l'identifiant, traduit par <c>admin.settings.group.&lt;Group&gt;</c> côté front) ; la section des options si absente.</summary>
    public string? Group { get; init; }

    /// <summary>Clé de traduction du libellé ; <c>settings.&lt;Section&gt;.&lt;Propriété&gt;.label</c> si absente.</summary>
    public string? LabelKey { get; init; }

    /// <summary>Clé de traduction de l'aide ; <c>settings.&lt;Section&gt;.&lt;Propriété&gt;.help</c> si absente.</summary>
    public string? HelpKey { get; init; }

    /// <summary>Borne basse (incluse), par élément pour une liste, en secondes pour une durée ; <see cref="double.NaN"/> : aucune.</summary>
    public double Min { get; init; } = double.NaN;

    /// <summary>Borne haute (incluse), mêmes règles que <see cref="Min"/>.</summary>
    public double Max { get; init; } = double.NaN;

    /// <summary>
    /// La propriété (de la même classe d'options, en lecture seule) que le code lit réellement : elle porte le repli sur le défaut d'une valeur
    /// aberrante, ou le défaut d'une liste (une liste n'a pas de valeur initiale, voir <c>DailyOptions</c>). Elle donne la valeur en vigueur et le
    /// défaut affichés ; absente, c'est la propriété elle-même.
    /// </summary>
    public string? Effective { get; init; }
}

/// <summary>
/// Dit qu'une propriété d'options n'est **pas** un réglage de l'écran, et pourquoi (secret, hôte, liste d'objets, réglage qui se fait en SQL…).
/// Une propriété sans l'un ou l'autre n'apparaît pas à l'écran.
/// </summary>
[AttributeUsage(AttributeTargets.Property, AllowMultiple = false, Inherited = false)]
public sealed class NotHotSettingAttribute(string reason) : Attribute
{
    public string Reason { get; } = reason;
}
