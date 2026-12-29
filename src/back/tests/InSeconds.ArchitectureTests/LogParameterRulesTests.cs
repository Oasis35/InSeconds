using System.Text.RegularExpressions;

namespace InSeconds.ArchitectureTests;

/// <summary>
/// Rien de personnel dans les journaux (CLAUDE.md racine : jamais d'email, de pseudo, de réponse saisie, de cookie ni
/// d'<c>Authorization</c>, piège 36 pour les recherches) : aucun paramètre d'un <c>[LoggerMessage]</c> ni aucun
/// emplacement d'un gabarit <c>logger.LogXxx("…{Nom}…")</c> n'a un nom qui annonce une donnée de joueur ou un secret. Les
/// tests de parcours (<c>PlayerDataLogsTests</c>…) lisent ce qui s'écrit sur les chemins qu'ils jouent ; celui-ci attrape un
/// journal ajouté à l'écart, sur un chemin qu'aucun test ne joue.
/// <para>
/// Limites : c'est le nom qui est lu, pas la valeur : une donnée personnelle passée sous un nom neutre (<c>value</c>) y
/// échappe, et <c>gardien-rgpd</c> la relit. Les appels <c>LogXxx</c> ne sont lus que quand le gabarit suit le logger (ou une variable) :
/// pas <c>LogWarning(1228, "…")</c>, <c>Log(LogLevel.X, …)</c>, les chaînes concaténées ni les chaînes brutes.
/// </para>
/// </summary>
public partial class LogParameterRulesTests
{
    /// <summary>Fragments de nom (en minuscules) qui annoncent une donnée de joueur, un texte saisi ou un secret.</summary>
    private static readonly string[] ForbiddenFragments =
    [
        "email", "pseudo", "nickname", "username", "displayname", "groupname", "playername",
        "answertext", "typedanswer", "rawanswer", "submittedanswer", "useranswer", "playeranswer", "guess", "typed", "searchtext", "searchterm",
        "token", "cookie", "authorization", "password", "secret", "apikey",
    ];

    /// <summary>Noms entiers interdits (« answeredCount » ou « answerCount » ne le sont pas : un nombre).</summary>
    private static readonly string[] ForbiddenNames = ["answer", "answers", "query", "term", "text", "input", "search"];

    /// <summary>Noms qui contiennent un fragment sans rien de personnel, avec la raison.</summary>
    private static readonly Dictionary<string, string> Allowed = new(StringComparer.OrdinalIgnoreCase)
    {
        ["emailSubject"] = "l'objet d'un email transactionnel (« Ton lien de connexion »), jamais l'adresse",
        ["emailMessageId"] = "l'identifiant du message chez le fournisseur d'emails, jamais l'adresse",
    };

    [Theory]
    [InlineData("InSeconds.Api")]
    [InlineData("InSeconds.Infrastructure")]
    [InlineData("InSeconds.Deezer")]
    [InlineData("InSeconds.ShareImages")]
    [InlineData("InSeconds.Waveform")]
    [InlineData("InSeconds.YouTube")]
    [InlineData("InSeconds.MusicBrainz")]
    public void LesJournaux_NeNommentAucuneDonneeDeJoueurNiSecret(string project)
    {
        var directory = Path.Combine(SolutionDirectory(), project);
        var offenders = new List<string>();

        foreach (var file in Directory.EnumerateFiles(directory, "*.cs", SearchOption.AllDirectories).Where(f => !IsBuildOutput(f)))
        {
            var text = File.ReadAllText(file);
            var relative = Path.GetRelativePath(directory, file);

            foreach (Match method in LoggerMessageMethod().Matches(text))
            {
                foreach (var name in ParameterNames(method.Groups["parameters"].Value).Where(IsForbidden))
                    offenders.Add($"{relative}:{LineOf(text, method.Index)} paramètre « {name} » de {method.Groups["name"].Value}");
            }

            foreach (Match call in LogCallTemplate().Matches(text))
            {
                foreach (var name in Placeholder().Matches(call.Groups["template"].Value).SelectMany(m => Identifiers(m.Groups["name"].Value)).Where(IsForbidden))
                    offenders.Add($"{relative}:{LineOf(text, call.Index)} emplacement « {name} » d'un gabarit de journal");
            }
        }

        Assert.Empty(offenders);
    }

    [Theory]
    [InlineData("playerEmail", true)]
    [InlineData("Pseudo", true)]
    [InlineData("typedAnswer", true)]
    [InlineData("answer", true)]
    [InlineData("answeredCount", false)]
    [InlineData("sessionToken", true)]
    [InlineData("Cookie", true)]
    [InlineData("groupName", true)]
    [InlineData("emailSubject", false)]
    [InlineData("playerId", false)]
    [InlineData("queryLength", false)]
    [InlineData("deezerMessage", false)]
    public void LeFiltreDeNoms_ReconnaitLesNomsInterdits(string name, bool forbidden) =>
        Assert.Equal(forbidden, IsForbidden(name));

    [Fact]
    public void LeControle_LitDesMethodesEtDesGabarits()
    {
        var methods = LoggerMessageMethod().Matches("public static partial void Sent(ILogger logger, Guid playerId, string playerEmail);");
        Assert.Single(methods);
        Assert.Equal(["logger", "playerId", "playerEmail"], ParameterNames(methods[0].Groups["parameters"].Value));

        var call = LogCallTemplate().Match("logger.LogWarning(\"Refus pour {Pseudo} ({Count})\", pseudo, count);");
        Assert.True(call.Success);
        Assert.Equal(["Pseudo", "Count"], Placeholder().Matches(call.Groups["template"].Value).Select(m => m.Groups["name"].Value));

        var interpolated = LogCallTemplate().Match("logger.LogWarning($\"Refus pour {request.Pseudo} et {GetEmail()}\");");
        Assert.True(interpolated.Success);
        Assert.Equal(["request", "Pseudo", "GetEmail"], Placeholder().Matches(interpolated.Groups["template"].Value).SelectMany(m => Identifiers(m.Groups["name"].Value)));
    }

    private static bool IsForbidden(string name)
    {
        if (Allowed.ContainsKey(name))
            return false;
        var lower = name.ToLowerInvariant();
        return ForbiddenNames.Contains(lower) || ForbiddenFragments.Any(lower.Contains);
    }

    private static string[] ParameterNames(string parameters) =>
        parameters.Split(',')
            .Select(p => p.Split('=')[0].Trim().Split([' ', '\t', '\r', '\n'], StringSplitOptions.RemoveEmptyEntries))
            .Where(parts => parts.Length >= 2)
            .Select(parts => parts[^1])
            .ToArray();

    private static int LineOf(string text, int index) => text.AsSpan(0, index).Count('\n') + 1;

    [GeneratedRegex(@"partial\s+void\s+(?<name>\w+)\s*\((?<parameters>[^)]*)\)", RegexOptions.Singleline)]
    private static partial Regex LoggerMessageMethod();

    [GeneratedRegex(@"\.Log(?:Information|Warning|Error|Debug|Critical|Trace)\(\s*(?:[A-Za-z_][\w.]*\s*,\s*)?\$?""(?<template>(?:[^""\\]|\\.)*)""")]
    private static partial Regex LogCallTemplate();

    /// <summary>Un emplacement <c>{Nom}</c>, ou une expression interpolée <c>{request.Pseudo}</c> : chaque identifiant est lu.</summary>
    [GeneratedRegex(@"\{@?(?<name>[^}:,]+)(?:[:,][^}]*)?\}")]
    private static partial Regex Placeholder();

    [GeneratedRegex(@"[A-Za-z_]\w*")]
    private static partial Regex Identifier();

    private static IEnumerable<string> Identifiers(string expression) => Identifier().Matches(expression).Select(m => m.Value);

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
