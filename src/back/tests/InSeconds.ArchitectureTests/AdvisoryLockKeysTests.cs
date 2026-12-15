using System.Reflection;
using InSeconds.Api.Infrastructure.Persistence;

namespace InSeconds.ArchitectureTests;

/// <summary>
/// Les verrous consultatifs PostgreSQL de l'API se partagent deux espaces de clés : les verrous de transaction à deux entiers (un
/// <c>*LockNamespace</c> par usage, dans les stores) et les verrous de session à clé unique (<see cref="SessionLockKeys"/>). Deux usages qui
/// prendraient la même clé s'attendraient l'un l'autre sans erreur ni journal : chaque clé est unique dans son espace.
/// </summary>
public class AdvisoryLockKeysTests
{
    private static readonly Assembly Api = typeof(SessionLockKeys).Assembly;

    [Fact]
    public void Les_espaces_de_noms_des_verrous_de_transaction_sont_tous_distincts()
    {
        var namespaces = Api.GetTypes()
            .SelectMany(t => t.GetFields(BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.DeclaredOnly))
            .Where(f => f is { IsLiteral: true, Name: var n } && f.FieldType == typeof(int) && n.EndsWith("LockNamespace", StringComparison.Ordinal))
            .Select(f => (Name: $"{f.DeclaringType!.Name}.{f.Name}", Value: (int)f.GetRawConstantValue()!))
            .ToList();

        Assert.NotEmpty(namespaces);
        var duplicates = namespaces.GroupBy(n => n.Value).Where(g => g.Count() > 1).Select(g => string.Join(" = ", g.Select(n => n.Name)));
        Assert.Empty(duplicates);
    }

    [Fact]
    public void Les_cles_des_verrous_de_session_sont_toutes_distinctes()
    {
        var keys = typeof(SessionLockKeys).GetFields(BindingFlags.Static | BindingFlags.Public)
            .Where(f => f.IsLiteral && f.FieldType == typeof(long))
            .Select(f => (Name: f.Name, Value: (long)f.GetRawConstantValue()!))
            .ToList();

        Assert.True(keys.Count >= 2);
        Assert.Equal(keys.Count, keys.Select(k => k.Value).Distinct().Count());
    }
}
