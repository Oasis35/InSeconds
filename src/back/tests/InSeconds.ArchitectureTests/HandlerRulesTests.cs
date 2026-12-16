using System.Reflection;
using Mono.Cecil;
using Mono.Cecil.Cil;
using NetArchTest.Rules;
using Wolverine.Http;

namespace InSeconds.ArchitectureTests;

/// <summary>
/// Règles des handlers annoncées par le CLAUDE.md racine (« Règles dures ») : Wolverine
/// enregistre la transaction (jamais de <c>SaveChangesAsync</c> dans un handler), et une route renvoie un
/// résultat métier ou un <c>ProblemDetails</c> de ses étapes, jamais un <c>IResult</c>.
/// </summary>
public class HandlerRulesTests
{
    private static readonly Assembly Api = typeof(Program).Assembly;

    /// <summary>
    /// Les seuls appels à <c>SaveChanges</c> de l'API, chacun hors d'une transaction de Wolverine. Une entrée de plus
    /// se justifie ici et dans le CLAUDE.md du back.
    /// </summary>
    private static readonly string[] AllowedSaveChangesCallers =
    [
        // Écrit puis recharge la configuration : le rechargement doit lire la ligne enregistrée. Appelé par la route
        // du cooldown (Daily, AdminSettings) et par celle de l'écran Réglages (Infrastructure/Settings, HotSettingsEndpoints), qui sont [NonTransactional] pour cette raison.
        "InSeconds.Api.Infrastructure.Settings.SettingsStore.SetAsync",
        // Reprise d'un ancien cookie par le middleware de transition, hors handler : l'appareil ouvert va dans le cookie.
        "InSeconds.Api.Modules.Players.Persistence.EfPlayerSessions.OpenFromLegacyTokenAsync",
        // Contrôle nocturne des genres (catalogue-refresh, NonTransactional : plusieurs minutes de lots espacés) : un album à la fois, son
        // propre enregistrement, jamais une transaction ouverte pendant les pauses.
        "InSeconds.Api.Modules.Catalogue.Persistence.EfCatalogueStore.SaveAlbumGenresAsync",
        // Suggestions du sas (passage de suggestion, NonTransactional : la lecture des playlists dure plusieurs secondes) : les candidats s'enregistrent
        // d'un coup, une fois la liste lue, jamais dans une transaction ouverte pendant les appels à Deezer.
        "InSeconds.Api.Modules.Catalogue.Persistence.EfCandidateStore.AddSuggestionsAsync",
        // Commande en ligne --freeze-day-stats : ni serveur ni Wolverine, une transaction par jour.
        "InSeconds.Api.Modules.Daily.Application.FreezeDayStatsCommand.CloseOneAsync",
    ];

    [Fact]
    public void SaveChanges_SeulementDansLesExceptionsEcrites()
    {
        using var module = ModuleDefinition.ReadModule(Api.Location);

        var callers = module.GetTypes()
            // Le code généré par Wolverine (Internal.Generated) enregistre la transaction : c'est lui, et lui seul, qui doit le faire.
            .Where(t => !IsGenerated(t))
            .SelectMany(t => t.Methods)
            .Where(m => m.HasBody && m.Body.Instructions.Any(IsSaveChangesCall))
            .Select(SourceMethodName)
            .Distinct()
            .Order()
            .ToArray();

        Assert.Equal(AllowedSaveChangesCallers.Order(), callers);
    }

    [Fact]
    public void LesRoutesWolverine_NeRenvoientJamaisDIResult()
    {
        var routes = Api.GetTypes()
            .SelectMany(t => t.GetMethods(BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Static | BindingFlags.Instance | BindingFlags.DeclaredOnly))
            .Where(m => m.GetCustomAttributes<WolverineHttpMethodAttribute>().Any())
            .ToArray();
        // Un changement de l'attribut de Wolverine ne doit pas faire passer la règle à vide.
        Assert.True(routes.Length > 30, $"{routes.Length} routes Wolverine trouvées");

        var offenders = routes
            .Where(m => ReturnsIResult(m.ReturnType))
            .Select(m => $"{m.DeclaringType!.FullName}.{m.Name}")
            .ToArray();

        Assert.Empty(offenders);
    }

    [Fact]
    public void LaCoucheApplicationDesModules_NUtiliseNiIResultNiResults()
    {
        var result = Types.InAssembly(Api)
            .That().ResideInNamespaceMatching(@"^InSeconds\.Api\.Modules\.\w+\.Application(\.|$)")
            .ShouldNot().HaveDependencyOnAny(
                "Microsoft.AspNetCore.Http.IResult", "Microsoft.AspNetCore.Http.Results", "Microsoft.AspNetCore.Http.TypedResults",
                "Microsoft.AspNetCore.Http.HttpResults")
            .GetResult();

        Assert.True(result.IsSuccessful, string.Join(", ", result.FailingTypeNames ?? []));
    }

    private static bool IsGenerated(TypeDefinition type)
    {
        while (type.DeclaringType is { } outer)
            type = outer;
        return type.Namespace.StartsWith("Internal.Generated", StringComparison.Ordinal);
    }

    private static bool IsSaveChangesCall(Instruction instruction) =>
        instruction.OpCode.Code is Code.Call or Code.Callvirt
        && instruction.Operand is MethodReference { Name: "SaveChanges" or "SaveChangesAsync" } method
        && InheritsDbContext(method.DeclaringType);

    private static bool InheritsDbContext(TypeReference? type)
    {
        for (var current = type; current is not null;)
        {
            if (current.FullName == "Microsoft.EntityFrameworkCore.DbContext")
                return true;
            try
            {
                current = current.Resolve()?.BaseType;
            }
            catch (AssemblyResolutionException)
            {
                return false;
            }
        }

        return false;
    }

    /// <summary>La méthode écrite dans le code : celle d'un <c>async</c> est dans une machine à états (<c>&lt;SetAsync&gt;d__3.MoveNext</c>).</summary>
    private static string SourceMethodName(MethodDefinition method)
    {
        var type = method.DeclaringType;
        if (type.DeclaringType is { } outer && type.Name.StartsWith('<'))
            return $"{outer.FullName}.{type.Name[1..type.Name.IndexOf('>', StringComparison.Ordinal)]}";
        return $"{type.FullName}.{method.Name}";
    }

    private static bool ReturnsIResult(Type returnType)
    {
        var type = returnType.IsGenericType && (returnType.GetGenericTypeDefinition() == typeof(Task<>) || returnType.GetGenericTypeDefinition() == typeof(ValueTask<>))
            ? returnType.GetGenericArguments()[0]
            : returnType;
        return typeof(Microsoft.AspNetCore.Http.IResult).IsAssignableFrom(type);
    }
}
