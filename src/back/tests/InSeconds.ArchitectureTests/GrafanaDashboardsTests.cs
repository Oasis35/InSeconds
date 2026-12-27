using System.Text.Json;
using System.Text.RegularExpressions;

namespace InSeconds.ArchitectureTests;

/// <summary>
/// Les tableaux Grafana (<c>deploy/grafana/inseconds-*.json</c>) lisent des métriques et des textes de journal par leur
/// nom : renommer l'un de ces noms dans le code vide un panneau sans la moindre erreur (CLAUDE.md racine, § Observabilité).
/// Ce test refuse un tableau qui lit une métrique <c>inseconds_*</c> que le code ne déclare pas, ou un texte de journal
/// (<c>|= "…"</c>, <c>|~ "…|…"</c>) qui n'est plus écrit nulle part dans le code (API, front, scripts de <c>deploy/</c>).
/// <para>
/// Limites : la présence est lue, pas l'usage (un texte est cherché comme sous-chaîne, sans tenir compte de la casse, dans tout le code : un
/// texte court passe presque toujours) ; seuls <c>|=</c> et <c>|~</c> entre guillemets sont lus (pas <c>!=</c>, <c>!~</c> ni les accents
/// graves) ; une expression régulière n'est lue que comme une liste d'alternatives littérales (ses métacaractères ne sont pas interprétés) ;
/// les suffixes Prometheus sont acceptés dans n'importe quel ordre ; les étiquettes d'une métrique ne sont pas vérifiées (le README de
/// <c>deploy/grafana</c> les liste).
/// </para>
/// </summary>
[Trait("Lit", "front")]
public partial class GrafanaDashboardsTests
{
    /// <summary>Textes que le tableau cherche mais que le code compose à l'exécution, avec la raison.</summary>
    private static readonly Dictionary<string, string> ComposedAtRuntime = new()
    {
        ["Viewport:"] = "le message est `${VIEWPORT_MESSAGE}: ${path} …` (viewport-reporter.ts), avec VIEWPORT_MESSAGE = « Viewport »",
        ["Erreur front (csp)"] = "le message est « Erreur front ({Source}) sur … » (ReportClientErrorEndpoint) et {Source} vaut « csp »",
    };

    [Fact]
    public void LesMetriquesDesTableaux_SontDeclareesDansLeCode()
    {
        var declared = DeclaredMetrics();
        var dashboards = Dashboards();
        Assert.True(declared.Count >= 10, "Aucune métrique trouvée : la lecture du code est cassée.");

        var offenders = dashboards
            .SelectMany(d => d.Expressions.SelectMany(e => MetricName().Matches(e).Select(m => (d.File, Name: m.Value))))
            .Where(x => !IsDeclared(x.Name, declared))
            .Select(x => $"{x.File} : {x.Name}")
            .Distinct();

        Assert.Empty(offenders);
    }

    [Fact]
    public void LesTextesDeJournalDesTableaux_SontEncoreEcritsDansLeCode()
    {
        var corpus = Corpus();
        var dashboards = Dashboards();
        Assert.True(corpus.Length > 100_000, "Corpus de code trop petit : la lecture des fichiers est cassée.");
        var literals = dashboards.SelectMany(d => d.Expressions.SelectMany(e => LogFilters(e).Select(l => (d.File, Literal: l)))).ToArray();
        Assert.True(literals.Length >= 10, "Aucun filtre de journal trouvé : la lecture des tableaux est cassée.");

        var offenders = literals
            .Where(x => !ComposedAtRuntime.ContainsKey(x.Literal) && !corpus.Contains(x.Literal, StringComparison.OrdinalIgnoreCase))
            .Select(x => $"{x.File} : « {x.Literal} »")
            .Distinct();

        Assert.Empty(offenders);
    }

    [Theory]
    [InlineData("inseconds_daily_sessions_total", true)]
    [InlineData("inseconds_daily_session_score_bucket", true)]
    [InlineData("inseconds_deezer_budget_wait_seconds_bucket", true)]
    [InlineData("inseconds_catalogue_waveforms_missing", true)]
    [InlineData("inseconds_daily_sessions_renamed_total", false)]
    [InlineData("inseconds_daily_unknown_total", false)]
    public void IsDeclared_ReconnaitLesSuffixesDePrometheus(string name, bool expected)
    {
        HashSet<string> declared = ["inseconds_daily_sessions", "inseconds_daily_session_score", "inseconds_deezer_budget_wait", "inseconds_catalogue_waveforms_missing"];
        Assert.Equal(expected, IsDeclared(name, declared));
    }

    [Fact]
    public void LogFilters_LitLesEgalitesEtLesAlternatives()
    {
        var literals = LogFilters("sum(count_over_time({a=\"b\"} |= \"Erreur front\" |~ \"(?i)forme|partie\\\\(s\\\\) en cours|$filtre\" [5m]))").ToArray();
        Assert.Equal(["Erreur front", "forme", "partie(s) en cours"], literals);
    }

    /// <summary>Un nom de tableau est celui d'une métrique déclarée, suivi seulement des suffixes que Prometheus ajoute.</summary>
    private static bool IsDeclared(string dashboardName, HashSet<string> declared) =>
        declared.Any(d => dashboardName.StartsWith(d, StringComparison.Ordinal)
            && PrometheusSuffixes().IsMatch(dashboardName[d.Length..]));

    private static IEnumerable<string> LogFilters(string expression)
    {
        foreach (Match m in LineFilter().Matches(expression))
        {
            var isRegex = m.Groups["op"].Value == "~";
            var value = m.Groups["value"].Value.Replace("(?i)", string.Empty, StringComparison.Ordinal).Replace("\\", string.Empty, StringComparison.Ordinal);
            foreach (var alternative in isRegex ? value.Split('|') : [value])
            {
                if (alternative.Length > 0 && !alternative.StartsWith('$'))
                    yield return alternative;
            }
        }
    }

    private static HashSet<string> DeclaredMetrics()
    {
        var names = new HashSet<string>(StringComparer.Ordinal);
        foreach (var file in SourceFiles("src/back", "*.cs"))
        {
            foreach (Match m in OtelName().Matches(File.ReadAllText(file)))
                names.Add(m.Groups["name"].Value.Replace('.', '_'));
        }
        return names;
    }

    private static List<(string File, List<string> Expressions)> Dashboards()
    {
        var directory = Path.Combine(RepositoryDirectory(), "deploy", "grafana");
        var result = new List<(string, List<string>)>();
        foreach (var file in Directory.EnumerateFiles(directory, "inseconds-*.json"))
        {
            using var document = JsonDocument.Parse(File.ReadAllText(file));
            var expressions = new List<string>();
            Collect(document.RootElement, expressions);
            result.Add((Path.GetFileName(file), expressions));
        }
        Assert.NotEmpty(result);
        return result;
    }

    private static void Collect(JsonElement element, List<string> expressions)
    {
        switch (element.ValueKind)
        {
            case JsonValueKind.Object:
                foreach (var property in element.EnumerateObject())
                {
                    if (property.Name is "expr" or "query" && property.Value.ValueKind == JsonValueKind.String)
                        expressions.Add(property.Value.GetString()!);
                    else
                        Collect(property.Value, expressions);
                }
                break;
            case JsonValueKind.Array:
                foreach (var item in element.EnumerateArray())
                    Collect(item, expressions);
                break;
        }
    }

    /// <summary>Tout ce qui écrit un texte de journal : code du back et du front, scripts de déploiement ; ni les tests ni les tableaux eux-mêmes.</summary>
    private static string Corpus()
    {
        var parts = SourceFiles("src/back", "*.cs").Concat(SourceFiles("src/front/InSeconds.Client/src", "*.ts")).Concat(SourceFiles("deploy", "*.sh"))
            .Select(File.ReadAllText);
        return string.Join('\n', parts);
    }

    private static IEnumerable<string> SourceFiles(string relativeDirectory, string pattern) =>
        Directory.EnumerateFiles(Path.Combine(RepositoryDirectory(), relativeDirectory), pattern, SearchOption.AllDirectories)
            .Where(f => !IsExcluded(Path.GetRelativePath(RepositoryDirectory(), f)));

    private static bool IsExcluded(string relativePath)
    {
        // Relatif à la racine du dépôt : un dépôt cloné sous un dossier « tests » ne vide pas le corpus.
        var normalized = "/" + relativePath.Replace('\\', '/');
        return normalized.Contains("/bin/", StringComparison.Ordinal) || normalized.Contains("/obj/", StringComparison.Ordinal)
            || normalized.Contains("/node_modules/", StringComparison.Ordinal) || normalized.Contains("/tests/", StringComparison.Ordinal)
            || normalized.Contains("/Internal/Generated/", StringComparison.Ordinal) || normalized.EndsWith(".spec.ts", StringComparison.Ordinal)
            || normalized.Contains("/deploy/grafana/", StringComparison.Ordinal);
    }

    private static string RepositoryDirectory()
    {
        var directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory is not null && !Directory.Exists(Path.Combine(directory.FullName, "deploy", "grafana")))
            directory = directory.Parent;
        return directory?.FullName ?? throw new InvalidOperationException("Racine du dépôt introuvable (deploy/grafana).");
    }

    [GeneratedRegex(@"\binseconds_[a-z0-9_]+")]
    private static partial Regex MetricName();

    [GeneratedRegex(@"const\s+string\s+\w+\s*=\s*""(?<name>inseconds\.[a-z0-9_.]+)""")]
    private static partial Regex OtelName();

    [GeneratedRegex(@"^(_(total|bucket|sum|count|seconds|milliseconds|bytes|ratio))*$")]
    private static partial Regex PrometheusSuffixes();

    [GeneratedRegex(@"\|(?<op>[=~])\s*""(?<value>[^""]+)""")]
    private static partial Regex LineFilter();
}
