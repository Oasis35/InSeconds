using System.Collections;
using System.Globalization;
using System.Reflection;
using System.Text.Json;

namespace InSeconds.Api.Infrastructure.Settings;

/// <summary>Le genre d'un réglage, ce dont l'écran a besoin pour choisir son contrôle (le type CLR exact reste côté serveur).</summary>
public enum HotSettingKind
{
    /// <summary>Un entier.</summary>
    Integer,

    /// <summary>Un nombre à virgule.</summary>
    Decimal,

    /// <summary>Un interrupteur.</summary>
    Boolean,

    /// <summary>Une durée, échangée en secondes (décimales comprises).</summary>
    Duration,
}

/// <summary>
/// Un réglage découvert : sa clé complète, son genre, ses bornes, ses clés de traduction, son défaut, et de quoi lire, copier et écrire sa
/// valeur sur une classe d'options. Construit une fois au démarrage par <see cref="HotSettingsSource{TOptions}"/>.
/// </summary>
public sealed class HotSettingDescriptor
{
    private readonly PropertyInfo _property;
    private readonly PropertyInfo? _effective;
    private readonly Type _elementType;

    internal HotSettingDescriptor(string section, PropertyInfo property, HotSettingAttribute attribute, object defaults)
    {
        _property = property;
        Section = section;
        Name = property.Name;
        Key = $"{section}:{property.Name}";
        // Un `:` de la section (`Catalogue:Contributions`) devient un `.` : l'arbre des textes est `settings.Catalogue.Contributions.Enabled.label`.
        var textSection = section.Replace(':', '.');
        Group = attribute.Group ?? section;
        LabelKey = attribute.LabelKey ?? $"settings.{textSection}.{property.Name}.label";
        HelpKey = attribute.HelpKey ?? $"settings.{textSection}.{property.Name}.help";
        Min = double.IsNaN(attribute.Min) ? null : attribute.Min;
        Max = double.IsNaN(attribute.Max) ? null : attribute.Max;
        if (attribute.Effective is { } effectiveName)
        {
            _effective = property.DeclaringType!.GetProperty(effectiveName, BindingFlags.Public | BindingFlags.Instance)
                ?? throw new InvalidOperationException($"{Key} : la propriété « {effectiveName} » (Effective) n'existe pas.");
        }

        var type = property.PropertyType;
        var itemType = ListItemType(type);
        IsList = itemType is not null;
        _elementType = itemType ?? type;
        Kind = KindOf(_elementType)
            ?? throw new InvalidOperationException(
                $"{Key} : le type {type.Name} n'est pas un réglage (entier, décimal, booléen, durée, ou une liste de nombres ou de durées).");
        if (IsList && Kind == HotSettingKind.Boolean)
            throw new InvalidOperationException($"{Key} : une liste de booléens n'est pas un réglage.");
        if (IsList && !CanWrite(type))
            throw new InvalidOperationException($"{Key} : une liste se règle par un tableau ou une List<T>.");
        Default = Read(defaults);
    }

    /// <summary>Le chemin de configuration complet (<c>Daily:HintsPerChallenge</c>), aussi la clé de la route.</summary>
    public string Key { get; }

    public string Section { get; }

    public string Name { get; }

    public string Group { get; }

    public string LabelKey { get; }

    public string HelpKey { get; }

    public HotSettingKind Kind { get; }

    /// <summary>Vrai pour une liste de valeurs du même genre (des pastilles à l'écran).</summary>
    public bool IsList { get; }

    public double? Min { get; }

    public double? Max { get; }

    /// <summary>Le défaut, dans la forme que l'API échange (<see cref="ToApiValue"/>).</summary>
    public object Default { get; }

    /// <summary>La valeur en vigueur de ces options, dans la forme que l'API échange.</summary>
    public object Read(object options)
    {
        var raw = (_effective ?? _property).GetValue(options);
        if (!IsList)
            return ToApiScalar(raw!);
        return (raw as IEnumerable ?? Array.Empty<object>()).Cast<object>().Select(ToApiScalar).ToList();
    }

    /// <summary>
    /// Lit la valeur JSON reçue : le CLR à écrire sur la propriété, ou la raison du refus (type, entier, bornes). Les bornes s'appliquent à chaque
    /// élément d'une liste, qui ne peut pas être vide.
    /// </summary>
    internal bool TryParse(JsonElement json, out object? value, out string? problem)
    {
        value = null;
        problem = null;
        if (!IsList)
            return TryParseScalar(json, out value, out problem);
        if (json.ValueKind != JsonValueKind.Array)
        {
            problem = $"{Key} : une liste de valeurs est attendue.";
            return false;
        }

        var items = new List<object>();
        foreach (var element in json.EnumerateArray())
        {
            if (!TryParseScalar(element, out var item, out problem))
                return false;
            items.Add(item!);
        }

        if (items.Count == 0)
        {
            problem = $"{Key} : au moins une valeur.";
            return false;
        }

        value = items;
        return true;
    }

    /// <summary>Pose cette valeur (rendue par <see cref="TryParse"/>) sur la propriété d'options, en construisant le tableau ou la liste attendus.</summary>
    internal void Write(object options, object parsed)
    {
        if (!IsList)
        {
            _property.SetValue(options, parsed);
            return;
        }

        var items = (List<object>)parsed;
        var type = _property.PropertyType;
        if (type.IsArray)
        {
            var array = Array.CreateInstance(_elementType, items.Count);
            for (var i = 0; i < items.Count; i++)
                array.SetValue(items[i], i);
            _property.SetValue(options, array);
            return;
        }

        var list = (IList)Activator.CreateInstance(typeof(List<>).MakeGenericType(_elementType))!;
        foreach (var item in items)
            list.Add(item);
        _property.SetValue(options, list);
    }

    /// <summary>Ce qui s'écrit en base : un nombre ou un booléen JSON, un tableau pour une liste, un <c>TimeSpan</c> en texte « c » que le binder relit.</summary>
    internal object ToStored(object parsed) =>
        parsed is List<object> items ? items.Select(ToStoredScalar).ToList() : ToStoredScalar(parsed);

    /// <summary>La valeur échangée pour une valeur CLR : une durée en secondes, un nombre en décimal, un booléen tel quel.</summary>
    internal object ToApiValue(object parsed) =>
        parsed is List<object> items ? items.Select(ToApiScalar).ToList() : ToApiScalar(parsed);

    private bool TryParseScalar(JsonElement json, out object? value, out string? problem)
    {
        value = null;
        problem = null;
        if (Kind == HotSettingKind.Boolean)
        {
            if (json.ValueKind is JsonValueKind.True or JsonValueKind.False)
            {
                value = json.GetBoolean();
                return true;
            }

            problem = $"{Key} : vrai ou faux.";
            return false;
        }

        if (json.ValueKind != JsonValueKind.Number || !json.TryGetDecimal(out var number))
        {
            problem = $"{Key} : un nombre est attendu.";
            return false;
        }

        if (Kind == HotSettingKind.Integer && number != decimal.Truncate(number))
        {
            problem = $"{Key} : un nombre entier est attendu.";
            return false;
        }

        if ((Min is { } min && (double)number < min) || (Max is { } max && (double)number > max))
        {
            problem = $"{Key} : {Bounds()}.";
            return false;
        }

        try
        {
            value = Kind == HotSettingKind.Duration
                ? TimeSpan.FromSeconds((double)number)
                : Convert.ChangeType(number, _elementType, CultureInfo.InvariantCulture);
            return true;
        }
        catch (OverflowException)
        {
            problem = $"{Key} : valeur trop grande.";
            return false;
        }
    }

    private string Bounds() => (Min, Max) switch
    {
        ({ } lo, { } hi) => $"de {Format(lo)} à {Format(hi)}",
        ({ } lo, null) => $"au moins {Format(lo)}",
        (null, { } hi) => $"au plus {Format(hi)}",
        _ => "hors bornes",
    };

    private static string Format(double value) => value.ToString("0.##", CultureInfo.InvariantCulture);

    private static object ToApiScalar(object raw) => raw switch
    {
        TimeSpan span => (decimal)span.TotalSeconds,
        bool flag => flag,
        _ => Convert.ToDecimal(raw, CultureInfo.InvariantCulture),
    };

    private static object ToStoredScalar(object parsed) => parsed switch
    {
        TimeSpan span => span.ToString("c", CultureInfo.InvariantCulture),
        _ => parsed,
    };

    private static Type? ListItemType(Type type)
    {
        if (type.IsArray)
            return type.GetElementType();
        return type.IsGenericType && type.GetGenericTypeDefinition() == typeof(List<>) ? type.GetGenericArguments()[0] : null;
    }

    private static bool CanWrite(Type type) => type.IsArray || type.IsGenericType;

    private static HotSettingKind? KindOf(Type type) => Type.GetTypeCode(type) switch
    {
        TypeCode.Int32 or TypeCode.Int64 => HotSettingKind.Integer,
        TypeCode.Double or TypeCode.Decimal => HotSettingKind.Decimal,
        TypeCode.Boolean => HotSettingKind.Boolean,
        _ when type == typeof(TimeSpan) => HotSettingKind.Duration,
        _ => null,
    };
}
