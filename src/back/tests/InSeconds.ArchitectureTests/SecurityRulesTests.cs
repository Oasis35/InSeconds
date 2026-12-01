using System.Reflection;
using System.Text.RegularExpressions;

namespace InSeconds.ArchitectureTests;

/// <summary>
/// Le rôle admin (piège 5) est le droit <c>players.admin</c> de <c>players.account_permissions</c> : octroyé en SQL manuel, jamais par le code.
/// Plus de colonne <c>is_admin</c>, aucun octroi du droit dans l'API (l'écran ne fait que le retirer), et le claim « admin » du cookie
/// n'est fabriqué que par <c>PlayerClaims</c> (le cookie ne porte pas le rôle : il est relu en base).
/// </summary>
public partial class SecurityRulesTests
{
    private static readonly Assembly Api = typeof(Program).Assembly;

    [Fact]
    public void Piege5_LeCodeNOctroieJamaisLeDroitAdmin()
    {
        var offenders =
            from file in ApiSources()
            from line in File.ReadLines(file).Select((text, index) => (text, number: index + 1))
            where AdminGrant().IsMatch(line.text)
            select $"{RelativePath(file)}:{line.number}";

        Assert.Empty(offenders);
    }

    [Fact]
    public void Piege5_LeDroitAdmin_EstSensibleEtNonAccordable()
    {
        var admin = new InSeconds.Api.Modules.Players.Application.PlayersPermissionDeclaration().Permissions.Single(p => p.Key == InSeconds.Api.Modules.Players.Contracts.PlayerPermissionKeys.Admin);
        Assert.True(admin.Sensitive);
        Assert.False(admin.Grantable);
    }

    [Fact]
    public void Piege5_LeCompte_NAPlusDeRoleAdminEnColonne()
    {
        var account = Api.GetType("InSeconds.Api.Modules.Players.Domain.Account", throwOnError: true)!;
        Assert.Null(account.GetProperty("IsAdmin"));

        var offenders =
            from file in ApiSources()
            from line in File.ReadLines(file).Select((text, index) => (text, number: index + 1))
            where IsAdminColumn().IsMatch(line.text)
            select $"{RelativePath(file)}:{line.number}";
        Assert.Empty(offenders);
    }

    [Fact]
    public void Piege5_LeClaimAdmin_NEstFabriqueQueParPlayerClaims()
    {
        var offenders =
            from file in ApiSources()
            where !file.EndsWith("PlayerClaims.cs", StringComparison.Ordinal) && !file.EndsWith("AuthSetup.cs", StringComparison.Ordinal)
            from line in File.ReadLines(file).Select((text, index) => (text, number: index + 1))
            where line.text.Contains("Roles.Admin", StringComparison.Ordinal)
            select $"{RelativePath(file)}:{line.number}";

        Assert.Empty(offenders);
    }

    // Un octroi du droit admin : une ligne de droit construite ou insérée avec la clé admin (Add, new AccountPermission, INSERT).
    [GeneratedRegex(@"new\s+AccountPermission\([^)]*Admin|\.Add\([^)]*PlayerPermissionKeys\.Admin|INSERT\s+INTO\s+players\.account_permissions[^;]*players\.admin", RegexOptions.IgnoreCase)]
    private static partial Regex AdminGrant();

    // L'ancienne colonne : plus aucune lecture ni écriture de is_admin (les migrations la décrivent et sont exclues).
    [GeneratedRegex(@"\bis_admin\b", RegexOptions.IgnoreCase)]
    private static partial Regex IsAdminColumn();

    private static IEnumerable<string> ApiSources()
    {
        var directory = Path.Combine(SolutionDirectory(), "InSeconds.Api");
        return Directory.EnumerateFiles(directory, "*.cs", SearchOption.AllDirectories)
            .Where(file => !IsBuildOutput(file)
                           && !file.Contains($"{Path.DirectorySeparatorChar}Generated{Path.DirectorySeparatorChar}", StringComparison.Ordinal)
                           && !file.Contains($"{Path.DirectorySeparatorChar}Migrations{Path.DirectorySeparatorChar}", StringComparison.Ordinal));
    }

    private static string RelativePath(string file) => Path.GetRelativePath(SolutionDirectory(), file);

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
