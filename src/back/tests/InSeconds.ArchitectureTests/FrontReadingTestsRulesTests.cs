namespace InSeconds.ArchitectureTests;

/// <summary>
/// Un changement du front seul ne lance en CI que les tests du back marqués <c>[Trait("Lit", "front")]</c> (job
/// <c>back-reads-front</c>). Un test du back qui lit un fichier du front sans ce trait laisserait une branche verte puis
/// casser <c>env/staging</c>.
/// </summary>
[Trait("Lit", "front")]
public class FrontReadingTestsRulesTests
{
    private const string Mark = "[Trait(\"Lit\", \"front\")]";

    [Fact]
    public void UnTestQuiCiteLeFront_PorteLeTrait()
    {
        var tests = TestsDirectory();
        var citing = Directory.EnumerateFiles(tests, "*.cs", SearchOption.AllDirectories)
            .Where(file => !Path.GetRelativePath(tests, file).Split(Path.DirectorySeparatorChar).Any(part => part is "bin" or "obj"))
            .Select(file => (Name: Path.GetRelativePath(tests, file), Text: File.ReadAllText(file)))
            .Where(file => file.Text.Contains("InSeconds.Client", StringComparison.Ordinal))
            .ToList();

        Assert.True(citing.Count >= 4, "Lecture des tests cassée : les tests connus qui citent le front ne sont plus trouvés.");
        Assert.Empty(citing.Where(file => !file.Text.Contains(Mark, StringComparison.Ordinal)).Select(file => file.Name));
    }

    private static string TestsDirectory()
    {
        var directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory is not null && !File.Exists(Path.Combine(directory.FullName, "InSeconds.slnx")))
            directory = directory.Parent;
        return Path.Combine(directory?.FullName ?? throw new InvalidOperationException("src/back introuvable (InSeconds.slnx)."), "tests");
    }
}
