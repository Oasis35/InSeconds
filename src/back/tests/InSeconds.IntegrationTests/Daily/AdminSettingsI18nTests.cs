using System.Text.Json;
using InSeconds.Api.Infrastructure.Settings;

namespace InSeconds.IntegrationTests.Daily;

/// <summary>
/// Le pont entre les réglages annoncés par l'API et les textes du front : le libellé et l'aide d'un réglage sont des **clés** (<c>settings.Daily.X.label</c>),
/// le titre de sa rubrique est <c>admin.settings.group.&lt;rubrique&gt;</c>. Ces textes sont dans le fichier de l'admin (<c>i18n/admin/</c>), chargé avec ses écrans. Un réglage annoncé sans texte en français ou en anglais s'afficherait sous sa clé brute.
/// </summary>
[Trait("Lit", "front")]
public class AdminSettingsI18nTests(PostgresFixture postgres) : IAsyncLifetime
{
    private static readonly string[] RelativeDirectory = ["front", "InSeconds.Client", "public", "i18n"];

    private GameApi _game = null!;

    public async ValueTask InitializeAsync() => _game = await GameApi.CreateAsync(await postgres.CreateDatabaseAsync(), tracks: 100);

    public ValueTask DisposeAsync() => _game.DisposeAsync();

    [Theory]
    [InlineData("fr")]
    [InlineData("en")]
    public async Task ChaqueReglageAnnonce_ALibelleAideEtRubrique_DansLaLangue(string language)
    {
        var settings = (await _game.App.Admin().GetFromJsonAsync<HotSettingsResponse>("/api/admin/settings", Ct))!.Settings;
        using var translations = JsonDocument.Parse(await File.ReadAllTextAsync(Path.Combine(I18nDirectory(), "admin", $"{language}.json"), Ct));

        var missing = settings
            .SelectMany(s => new[] { s.LabelKey, s.HelpKey, $"admin.settings.group.{s.Group}" })
            .Where(key => !HasText(translations.RootElement, key))
            .Distinct()
            .ToList();

        Assert.True(settings.Count > 0);
        Assert.Empty(missing);
    }

    private static bool HasText(JsonElement root, string key)
    {
        var node = root;
        foreach (var part in key.Split('.'))
        {
            if (node.ValueKind != JsonValueKind.Object || !node.TryGetProperty(part, out node))
                return false;
        }

        return node.ValueKind == JsonValueKind.String && !string.IsNullOrWhiteSpace(node.GetString());
    }

    private static string I18nDirectory()
    {
        for (var directory = new DirectoryInfo(AppContext.BaseDirectory); directory is not null; directory = directory.Parent)
        {
            var candidate = Path.Combine([directory.FullName, .. RelativeDirectory]);
            if (Directory.Exists(candidate))
                return candidate;
        }

        throw new DirectoryNotFoundException($"Le dossier {string.Join('/', RelativeDirectory)} est introuvable depuis {AppContext.BaseDirectory}.");
    }

    private static CancellationToken Ct => TestContext.Current.CancellationToken;
}
