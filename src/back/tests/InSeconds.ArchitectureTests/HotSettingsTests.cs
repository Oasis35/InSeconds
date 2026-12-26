using System.Reflection;
using System.Text.RegularExpressions;
using InSeconds.Api.Infrastructure.Settings;
using InSeconds.Api.Modules.Daily.Application;
using InSeconds.Api.Modules.Social.Application;
using InSeconds.Deezer;
using InSeconds.Infrastructure.Email;
using InSeconds.YouTube;
using Microsoft.Extensions.Options;

namespace InSeconds.ArchitectureTests;

/// <summary>
/// Piège 58 : un réglage modifiable à chaud se lit à l'usage (<c>IOptionsMonitor&lt;T&gt;.CurrentValue</c>), jamais par une instantanée prise une fois
/// (<c>IOptions&lt;T&gt;</c>, <c>IOptionsSnapshot&lt;T&gt;</c>, ou une valeur copiée dans un champ) : sinon l'écran d'admin dirait « enregistré » et le jeu
/// garderait l'ancienne valeur jusqu'au prochain redémarrage. Les classes d'options techniques, lues au démarrage, sont listées ici avec leur raison :
/// toute autre classe <c>…Options</c> du dépôt est un réglage à chaud.
/// </summary>
public partial class HotSettingsTests
{
    private static readonly Assembly[] Assemblies =
    [
        typeof(Program).Assembly, typeof(DeezerOptions).Assembly, typeof(YouTubeOptions).Assembly, typeof(BrevoOptions).Assembly,
    ];

    /// <summary>
    /// Les classes d'options figées au démarrage (adresses, clés, hôtes, délais de transport) : ce ne sont pas des réglages du jeu, un
    /// changement demande un redémarrage. Une classe de plus se justifie ici.
    /// </summary>
    private static readonly Dictionary<string, string> FrozenOptions = new()
    {
        ["AppOptions"] = "adresse publique de l'application, exigée au démarrage",
        ["HealthchecksOptions"] = "clé et adresse de ping, secrets hors base",
        ["YouTubeOptions"] = "clé d'API, adresse et résilience, lues à l'enregistrement du client HTTP",
        ["BrevoOptions"] = "clé d'API et expéditeur, secrets hors base",
        ["EmailRedirectOptions"] = "redirection des emails du staging, lue au démarrage",
        ["RateLimitingOptions"] = "politiques de débit, construites au démarrage",
    };

    /// <summary>
    /// Les seuls lecteurs d'une classe d'options à chaud par une instantanée, chacun avec ce qu'il lit. <c>DeezerOptions</c> mêle des réglages du jeu
    /// (caches, budget d'appels) et des clés techniques (adresse, hôte des extraits) : le client HTTP ne lit que les techniques. L'exemption est
    /// **par type** : un futur <c>options.Value.CacheMaxHours</c> dans <c>DeezerClient</c> passerait ; la relecture de PR est le filet de ce cas.
    /// </summary>
    private static readonly Dictionary<string, string> AllowedSnapshotReaders = new()
    {
        ["DeezerClient"] = "ne lit que PreviewHostSuffix, une clé technique",
    };

    [Fact]
    public void LesClassesDOptionsDuJeu_SontToutesDecouvertes()
    {
        var hot = HotOptionTypes().Select(t => t.Name).ToList();

        Assert.Contains(nameof(DailyOptions), hot);
        Assert.Contains(nameof(SocialOptions), hot);
        Assert.Contains(nameof(DeezerOptions), hot);
        Assert.DoesNotContain("AppOptions", hot);
    }

    /// <summary>
    /// Un réglage de plus, ou une propriété de plus : chaque propriété modifiable d'une classe d'options à chaud répond à la question « est-ce un réglage de
    /// l'écran Réglages ? » : <c>[HotSetting]</c> (il y apparaît seul) ou <c>[NotHotSetting("raison")]</c> (secret, adresse, liste d'objets, réglage en SQL).
    /// Les classes d'un projet qui ne connaît pas l'API (Deezer) répondent par <see cref="DeezerHotSettings.Annotations"/>.
    /// </summary>
    [Fact]
    public void ChaqueProprieteDOptionsAHotSettingOuNotHotSetting()
    {
        var unanswered = new List<string>();
        foreach (var type in HotOptionTypes())
        {
            var annotations = type == typeof(DeezerOptions) ? DeezerHotSettings.Annotations : null;
            unanswered.AddRange(type.GetProperties(BindingFlags.Public | BindingFlags.Instance)
                .Where(p => p.SetMethod is { IsPublic: true } && !HotSettingsAnnotations.IsClassified(p, annotations))
                .Select(p => $"{type.Name}.{p.Name}"));
        }

        Assert.True(unanswered.Count == 0, $"Ni [HotSetting] ni [NotHotSetting(\"raison\")] sur : {string.Join(", ", unanswered)}.");
    }

    /// <summary>
    /// Les bornes de l'attribut et la propriété <c>Effective…</c> que lit le code sont écrites à deux endroits : ce test les garde d'accord. Dans les
    /// bornes, la valeur effective est celle qui est écrite ; sous le minimum, elle ne l'est jamais (le jeu la remplace, l'écran dirait faux sinon).
    /// Au-dessus du maximum, le jeu a le droit d'appliquer la valeur telle quelle (le plafond n'est que celui de l'écran).
    /// </summary>
    [Fact]
    public void LesBornesDeLEcran_SontCellesQueLeJeuApplique()
    {
        // Le plafond du cache dépend de la durée glissante, et la part des conversions du budget commun : ces valeurs effectives ne sont pas fonction d'elles seules.
        var dependent = new HashSet<string>
        {
            $"{nameof(DeezerOptions)}.{nameof(DeezerOptions.CacheMaxHours)}",
            $"{nameof(DeezerOptions)}.{nameof(DeezerOptions.BulkRequestsPerWindow)}",
        };
        var offenders = new List<string>();
        foreach (var type in HotOptionTypes())
        {
            var annotations = type == typeof(DeezerOptions) ? DeezerHotSettings.Annotations : null;
            foreach (var property in type.GetProperties(BindingFlags.Public | BindingFlags.Instance))
            {
                if (HotSettingsAnnotations.HotSettingOf(property, annotations) is not { Effective: { } effectiveName } hot
                    || double.IsNaN(hot.Min) || double.IsNaN(hot.Max) || dependent.Contains($"{type.Name}.{property.Name}"))
                    continue;
                var effective = type.GetProperty(effectiveName)!;
                if (property.PropertyType != effective.PropertyType || property.PropertyType != typeof(int) && property.PropertyType != typeof(double))
                    continue;
                object Convert(double value) => property.PropertyType == typeof(int) ? (object)(int)value : value;
                object EffectiveOf(double value)
                {
                    var options = Activator.CreateInstance(type)!;
                    property.SetValue(options, Convert(value));
                    return effective.GetValue(options)!;
                }

                foreach (var inside in new[] { hot.Min, hot.Max })
                    if (!Equals(EffectiveOf(inside), Convert(inside)))
                        offenders.Add($"{type.Name}.{property.Name} : {inside} est dans les bornes mais {effectiveName} le change");
                var below = hot.Min - 1;
                if (Equals(EffectiveOf(below), Convert(below)))
                    offenders.Add($"{type.Name}.{property.Name} : {below} est sous le minimum mais {effectiveName} le garde");
            }
        }

        Assert.True(offenders.Count == 0, string.Join(" ; ", offenders));
    }

    [Fact]
    public void Piege58_UnReglageNeSeLitJamaisParUneInstantanee()
    {
        var hot = HotOptionTypes().ToHashSet();
        var offenders = new List<string>();
        foreach (var type in Assemblies.SelectMany(a => a.GetTypes()).Where(t => !AllowedSnapshotReaders.ContainsKey(t.Name)))
        {
            const BindingFlags all = BindingFlags.Instance | BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.DeclaredOnly;
            var methods = type.GetConstructors(all).Cast<MethodBase>().Concat(type.GetMethods(all));
            foreach (var method in methods)
            {
                offenders.AddRange(method.GetParameters()
                    .Where(p => IsSnapshotOf(p.ParameterType, hot))
                    .Select(p => $"{type.FullName}.{method.Name}({p.ParameterType.Name} {p.Name})"));
            }
        }

        Assert.Empty(offenders);
    }

    [Theory]
    [InlineData("InSeconds.Api")]
    [InlineData("InSeconds.Deezer")]
    [InlineData("InSeconds.YouTube")]
    [InlineData("InSeconds.MusicBrainz")]
    [InlineData("InSeconds.Infrastructure")]
    public void Piege58_UnReglageNeSeCopiePasDansUnChamp(string project)
    {
        var directory = Path.Combine(SolutionDirectory(), project);
        var offenders =
            from file in Directory.EnumerateFiles(directory, "*.cs", SearchOption.AllDirectories)
            where !IsBuildOutput(file)
            from line in File.ReadLines(file).Select((text, index) => (text, number: index + 1))
            where !IsComment(line.text) && FieldCopy().IsMatch(line.text)
            select $"{Path.GetRelativePath(directory, file)}:{line.number}";

        Assert.Empty(offenders);
    }

    // Les détecteurs eux-mêmes : un contrôle qui ne verrait jamais rien passerait pour vert.
    [Theory]
    [InlineData("    private readonly int _max = options.CurrentValue.MaxOpen;", true)]
    [InlineData("    private static readonly int Max = options.CurrentValue.MaxOpen;", true)]
    [InlineData("        _max = options.CurrentValue.MaxOpen;", true)]
    [InlineData("    public static bool IsConfigured(IOptionsMonitor<X> options) => options.CurrentValue.Enabled;", false)]
    [InlineData("        var settings = options.CurrentValue;", false)]
    public void LeDetecteurDeCopie_ReconnaitUneCopieDansUnChamp(string line, bool isCopy) =>
        Assert.Equal(isCopy, FieldCopy().IsMatch(line));

    [Fact]
    public void LeDetecteurDInstantanee_ReconnaitIOptionsEtPasIOptionsMonitor()
    {
        var hot = new HashSet<Type> { typeof(DailyOptions) };
        var parameters = typeof(Probe).GetConstructors().Single().GetParameters().ToDictionary(p => p.Name!, p => p.ParameterType);

        Assert.True(IsSnapshotOf(parameters["once"], hot));
        Assert.True(IsSnapshotOf(parameters["snapshot"], hot));
        Assert.False(IsSnapshotOf(parameters["monitor"], hot));
        Assert.False(IsSnapshotOf(parameters["frozen"], hot));
    }

    private sealed class Probe(
        IOptions<DailyOptions> once, IOptionsSnapshot<DailyOptions> snapshot, IOptionsMonitor<DailyOptions> monitor, IOptions<AppProbe> frozen)
    {
        public object[] All => [once, snapshot, monitor, frozen];
    }

    private sealed class AppProbe;

    /// <summary>Une classe <c>…Options</c> du dépôt qui n'est pas figée au démarrage : un réglage lu à chaud.</summary>
    private static IEnumerable<Type> HotOptionTypes() =>
        Assemblies.SelectMany(a => a.GetTypes())
            .Where(t => t is { IsClass: true, IsAbstract: false, DeclaringType: null } && t.Name.EndsWith("Options", StringComparison.Ordinal)
                && t.Namespace?.StartsWith("InSeconds", StringComparison.Ordinal) == true)
            .Where(t => !FrozenOptions.ContainsKey(t.Name));

    private static bool IsSnapshotOf(Type parameter, HashSet<Type> hot) =>
        parameter.IsGenericType
        && (parameter.GetGenericTypeDefinition() == typeof(IOptions<>) || parameter.GetGenericTypeDefinition() == typeof(IOptionsSnapshot<>))
        && hot.Contains(parameter.GetGenericArguments()[0]);

    // Un champ ou une variable statique initialisé(e) depuis le réglage, sur une seule ligne : `private readonly X _x = options.CurrentValue…`, `_x = options.CurrentValue…`.
    // **Filet heuristique, ligne par ligne** : il rate une copie coupée sur deux lignes, un champ sans `_` ni `readonly`, une propriété auto avec initialiseur ou une
    // valeur rangée par `options.Value` ; le vrai garde-fou est le test d'intégration de chaque service, et la relecture.
    // `=(?!>)` : une affectation, pas la flèche d'une méthode (`static bool X() => options.CurrentValue.Y`, qui relit à chaque appel).
    [GeneratedRegex(@"\b(readonly|static)\b[^;=]*=(?!>)[^;]*\.CurrentValue\b|^\s*_\w+\s*=(?!>)\s*[^;=]*\.CurrentValue\b")]
    private static partial Regex FieldCopy();

    private static bool IsComment(string line)
    {
        var trimmed = line.TrimStart();
        return trimmed.StartsWith("//", StringComparison.Ordinal) || trimmed.StartsWith('*');
    }

    private static bool IsBuildOutput(string file) =>
        file.Contains($"{Path.DirectorySeparatorChar}bin{Path.DirectorySeparatorChar}", StringComparison.Ordinal)
        || file.Contains($"{Path.DirectorySeparatorChar}obj{Path.DirectorySeparatorChar}", StringComparison.Ordinal);

    private static string SolutionDirectory()
    {
        var directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory is not null && !File.Exists(Path.Combine(directory.FullName, "Directory.Packages.props")))
            directory = directory.Parent;
        return directory?.FullName ?? throw new InvalidOperationException("Dossier src/back introuvable.");
    }
}
