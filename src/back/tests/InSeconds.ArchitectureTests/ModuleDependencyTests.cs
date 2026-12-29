using System.Reflection;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Api.Modules.Social.Contracts;
using NetArchTest.Rules;

namespace InSeconds.ArchitectureTests;

/// <summary>
/// Règles de dépendance du back (« Règles dures » du CLAUDE.md racine). Elles s'appliquent à chaque module dès qu'il
/// existe dans <c>InSeconds.Api.Modules</c>.
/// </summary>
public class ModuleDependencyTests
{
    private const string ModulesNamespace = "InSeconds.Api.Modules";
    private static readonly Assembly Api = typeof(Program).Assembly;

    /// <summary>
    /// Un noyau (Players, Catalogue) ne connaît **aucun mode** (Daily), pas même par ses <c>Contracts</c>, sans exception. Un mode
    /// implémente un contrat du noyau (<c>IPlayerDataContributor</c> pour les droits RGPD, <c>IAccountCreationHook</c> pour la création d'un compte,
    /// <c>ITrackUsage</c> pour l'usage des morceaux), que le noyau appelle sans savoir quel mode le fournit.
    /// </summary>
    [Fact]
    public void UnNoyau_NeVoitAucunMode()
    {
        foreach (var mode in ModuleRules.Modes)
        {
            var forbidden = ModuleRules.TypesOf(Api, mode);
            // Un renommage du dossier d'un mode ne doit pas faire passer la règle à vide.
            Assert.Contains(forbidden, name => name.StartsWith($"{ModuleRules.Namespace(mode)}.Domain.", StringComparison.Ordinal));

            foreach (var core in ModuleRules.Cores)
            {
                var result = Types.InAssembly(Api)
                    .That().ResideInNamespace(ModuleRules.Namespace(core))
                    .ShouldNot().HaveDependencyOnAny(forbidden)
                    .GetResult();

                Assert.True(result.IsSuccessful, $"{core} voit {mode} : {string.Join(", ", result.FailingTypeNames ?? [])}");
            }
        }
    }

    /// <summary>Un mode qui n'implémente pas <see cref="IPlayerActivitySource"/> manquerait en silence dans les joueurs « tous modes » de l'admin.</summary>
    [Fact]
    public void ChaqueMode_DitQuiAJoueQuelJour()
    {
        foreach (var mode in ModuleRules.Modes)
            Assert.Single(Api.GetTypes(), t => typeof(IPlayerActivitySource).IsAssignableFrom(t) && t.Namespace?.StartsWith(ModuleRules.Namespace(mode), StringComparison.Ordinal) == true);
    }

    [Fact]
    public void UnModule_NUtiliseDesAutresModulesQueLeurDossierContracts()
    {
        var modules = Modules();
        var failures = new List<string>();

        foreach (var module in modules)
        {
            var forbidden = modules
                .Where(other => other != module)
                .SelectMany(ForbiddenDependenciesOf)
                .ToArray();
            if (forbidden.Length == 0)
                continue;

            var result = Types.InAssembly(Api)
                .That().ResideInNamespace($"{ModulesNamespace}.{module}")
                .ShouldNot().HaveDependencyOnAny(forbidden)
                .GetResult();
            if (!result.IsSuccessful)
                failures.AddRange(result.FailingTypeNames.Select(t => $"{t} (module {module})"));
        }

        Assert.Empty(failures);
    }

    [Fact]
    public void LeDomaine_NeDependNiDEfCoreNiDAspNetCoreNiDeNpgsql()
    {
        var result = Types.InAssembly(Api)
            .That().ResideInNamespaceMatching(@"^InSeconds\.Api\.Modules\.\w+\.Domain(\.|$)")
            .ShouldNot().HaveDependencyOnAny("Microsoft.EntityFrameworkCore", "Microsoft.AspNetCore", "Npgsql")
            .GetResult();

        Assert.True(result.IsSuccessful, string.Join(", ", result.FailingTypeNames ?? []));
    }

    /// <summary>
    /// Gameplay est de la logique pure : il ne dépend que de <c>Catalogue/Contracts</c> et n'a
    /// besoin ni de l'accès aux données, ni du web, ni de l'infrastructure de l'API, et ne connaît aucun mode (les modes s'appuient dessus).
    /// </summary>
    [Fact]
    public void Gameplay_NeDependQueDeCatalogueContracts_EtResteSansAccesAuxDonneesNiAuWeb()
    {
        var gameplay = Types.InAssembly(Api).That().ResideInNamespace($"{ModulesNamespace}.Gameplay");
        // Un renommage du dossier ne doit pas faire passer la règle à vide.
        Assert.NotEmpty(gameplay.GetTypes());

        var result = gameplay
            .ShouldNot().HaveDependencyOnAny(
            [
                "Microsoft.EntityFrameworkCore", "Microsoft.AspNetCore", "Npgsql", "Wolverine", "Hangfire",
                "InSeconds.Api.Infrastructure", "InSeconds.Infrastructure", "InSeconds.Deezer", "InSeconds.MusicBrainz", "InSeconds.ShareImages", "InSeconds.Waveform", "InSeconds.YouTube",
                $"{ModulesNamespace}.Players", .. ModuleRules.Modes.Select(ModuleRules.Namespace),
                $"{ModulesNamespace}.Catalogue.Domain", $"{ModulesNamespace}.Catalogue.Application", $"{ModulesNamespace}.Catalogue.Persistence",
            ])
            .GetResult();

        Assert.True(result.IsSuccessful, string.Join(", ", result.FailingTypeNames ?? []));
    }

    /// <summary>Les règles d'un mode se construisent sur la manche : Gameplay ne connaît aucun mode, jamais l'inverse.</summary>
    [Fact]
    public void LesModulesDesNoyaux_NeDependentPasDeGameplay()
    {
        foreach (var core in new[] { "Players", "Catalogue" })
        {
            var result = Types.InAssembly(Api)
                .That().ResideInNamespace($"{ModulesNamespace}.{core}")
                .ShouldNot().HaveDependencyOnAny($"{ModulesNamespace}.Gameplay")
                .GetResult();

            Assert.True(result.IsSuccessful, $"{core} : {string.Join(", ", result.FailingTypeNames ?? [])}");
        }
    }

    /// <summary>
    /// Un mode (Daily) s'appuie sur Catalogue (les morceaux, leur usage) et sur Gameplay (tirage, manche) : jamais l'inverse. L'usage
    /// des morceaux est un contrat de Catalogue que chaque mode remplit (<c>ITrackUsage</c>, ajouté, jamais remplacé), sans que Catalogue connaisse un mode.
    /// </summary>
    [Fact]
    public void CatalogueEtGameplay_NeConnaissentAucunMode()
    {
        foreach (var core in new[] { "Catalogue", "Gameplay" })
        {
            var result = Types.InAssembly(Api)
                .That().ResideInNamespace($"{ModulesNamespace}.{core}")
                .ShouldNot().HaveDependencyOnAny([.. ModuleRules.Modes.Select(ModuleRules.Namespace)])
                .GetResult();

            Assert.True(result.IsSuccessful, $"{core} : {string.Join(", ", result.FailingTypeNames ?? [])}");
        }
    }

    /// <summary>
    /// Deux modes ne se voient jamais, pas même par leurs <c>Contracts</c> : ce qu'ils ont en commun passe par un noyau (Players, Catalogue) ou par
    /// Gameplay. Sans cela, ajouter un mode pourrait casser un autre. (Avec le seul Daily, la règle n'a encore rien à vérifier.)
    /// </summary>
    [Fact]
    public void UnMode_NeVoitAucunAutreMode()
    {
        Assert.All(ModuleRules.Modes, mode => Assert.Contains(mode, Modules()));

        foreach (var mode in ModuleRules.Modes)
        {
            var others = ModuleRules.Modes.Where(other => other != mode).Select(ModuleRules.Namespace).ToArray();
            if (others.Length == 0)
                continue;

            var result = Types.InAssembly(Api)
                .That().ResideInNamespace(ModuleRules.Namespace(mode))
                .ShouldNot().HaveDependencyOnAny(others)
                .GetResult();

            Assert.True(result.IsSuccessful, $"{mode} voit un autre mode : {string.Join(", ", result.FailingTypeNames ?? [])}");
        }
    }

    /// <summary>
    /// Social (les groupes entre amis) est un noyau : il ne voit ni Daily, ni Catalogue, ni Gameplay, ni Deezer, et des joueurs que leurs
    /// <c>Contracts</c>. Il reçoit les scores de chaque mode par un contrat qu'il définit (<c>IMemberScoreSource</c>).
    /// </summary>
    [Fact]
    public void Social_NeDependQueDesContratsDesAutresModules_EtDAucunMode()
    {
        var social = Types.InAssembly(Api).That().ResideInNamespace($"{ModulesNamespace}.Social");
        Assert.NotEmpty(social.GetTypes());

        var result = social
            .ShouldNot().HaveDependencyOnAny(
                "InSeconds.Deezer", "InSeconds.MusicBrainz", "InSeconds.ShareImages", "InSeconds.Waveform", "InSeconds.YouTube", $"{ModulesNamespace}.Daily",
                $"{ModulesNamespace}.Catalogue", $"{ModulesNamespace}.Gameplay",
                $"{ModulesNamespace}.Players.Domain", $"{ModulesNamespace}.Players.Application", $"{ModulesNamespace}.Players.Persistence",
                $"{ModulesNamespace}.Players.Auth")
            .GetResult();

        Assert.True(result.IsSuccessful, string.Join(", ", result.FailingTypeNames ?? []));
    }

    /// <summary>Daily ne voit de Social que son contrat (<c>Social.Contracts</c>) : jamais ses groupes, sa persistance ni ses routes.</summary>
    [Fact]
    public void Daily_NeVoitDeSocialQueSesContrats()
    {
        foreach (var mode in new[] { "Daily" })
        {
            var result = Types.InAssembly(Api)
                .That().ResideInNamespace($"{ModulesNamespace}.{mode}")
                .ShouldNot().HaveDependencyOnAny(
                    $"{ModulesNamespace}.Social.Domain", $"{ModulesNamespace}.Social.Application", $"{ModulesNamespace}.Social.Persistence")
                .GetResult();

            Assert.True(result.IsSuccessful, $"{mode} voit Social : {string.Join(", ", result.FailingTypeNames ?? [])}");
        }
    }

    /// <summary>
    /// La source du classement par score d'un groupe est un contrat de Social que **les modes** implémentent, jamais Social lui-même : le Défi du jour
    /// donne des scores (<c>IMemberScoreSource</c> : un classement par mode).
    /// </summary>
    [Fact]
    public void SourceDuClassement_ImplementeeParLesModes_LeDefiDonneDesScores()
    {
        var implementations = Api.GetTypes()
            .Where(t => t is { IsClass: true, IsAbstract: false } && typeof(IMemberScoreSource).IsAssignableFrom(t))
            .ToList();

        Assert.All(implementations, t => Assert.True(
            ModuleRules.Modes.Any(mode => t.Namespace!.StartsWith(ModuleRules.Namespace(mode) + ".", StringComparison.Ordinal)),
            $"{t.FullName} implémente IMemberScoreSource hors d'un mode"));
        Assert.Contains(implementations, t => t.Namespace!.Contains(".Daily.", StringComparison.Ordinal));
    }

    /// <summary>Daily, comme Gameplay, ne touche ni au web des autres ni à Deezer : il lit les morceaux par le contrat de Catalogue.</summary>
    [Fact]
    public void Daily_NeDependQueDesContratsDeCatalogueEtDeGameplay_EtPasDeDeezer()
    {
        var daily = Types.InAssembly(Api).That().ResideInNamespace($"{ModulesNamespace}.Daily");
        Assert.NotEmpty(daily.GetTypes());

        var result = daily
            .ShouldNot().HaveDependencyOnAny(
                "InSeconds.Deezer", "InSeconds.MusicBrainz", "InSeconds.ShareImages", "InSeconds.Waveform", "InSeconds.YouTube", $"{ModulesNamespace}.Players.Domain", $"{ModulesNamespace}.Players.Application", $"{ModulesNamespace}.Players.Persistence",
                $"{ModulesNamespace}.Catalogue.Domain", $"{ModulesNamespace}.Catalogue.Application", $"{ModulesNamespace}.Catalogue.Persistence",
                $"{ModulesNamespace}.Gameplay.Domain")
            .GetResult();

        Assert.True(result.IsSuccessful, string.Join(", ", result.FailingTypeNames ?? []));
    }

    private static string[] Modules() =>
        Api.GetTypes()
            .Select(t => t.Namespace)
            .Where(ns => ns is not null && ns.StartsWith(ModulesNamespace + ".", StringComparison.Ordinal))
            .Select(ns => ns![(ModulesNamespace.Length + 1)..].Split('.')[0])
            .Distinct()
            .ToArray();

    /// <summary>
    /// Tout ce qu'un autre module n'a pas le droit d'utiliser : ses sous-espaces de noms hors
    /// <c>Contracts</c>, et les types posés à sa racine (<c>DailyModule</c>…).
    /// </summary>
    private static IEnumerable<string> ForbiddenDependenciesOf(string module)
    {
        var root = $"{ModulesNamespace}.{module}";
        var contracts = $"{root}.Contracts";
        return Api.GetTypes()
            .Where(t => t.Namespace is not null
                && (t.Namespace == root || t.Namespace.StartsWith(root + ".", StringComparison.Ordinal))
                && t.Namespace != contracts
                && !t.Namespace.StartsWith(contracts + ".", StringComparison.Ordinal))
            .Select(t => t.Namespace == root ? t.FullName! : t.Namespace!)
            .Distinct();
    }
}
