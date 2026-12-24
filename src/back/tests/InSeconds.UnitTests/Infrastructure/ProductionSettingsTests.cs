using InSeconds.Api.Infrastructure.Security;
using Microsoft.Extensions.Configuration;

namespace InSeconds.UnitTests.Infrastructure;

/// <summary>Ce que la configuration livrée en prod et au staging doit garder (piège 22).</summary>
public sealed class ProductionSettingsTests
{
    [Theory]
    [InlineData("appsettings.Production.json")]
    [InlineData("appsettings.Staging.json")]
    public void ControleDOrigine_BloqueEnProdEtAuStaging(string file)
    {
        var configuration = new ConfigurationBuilder().AddJsonFile(Path.Combine(ApiDirectory(), file)).Build();

        var options = configuration.GetSection(OriginCheckOptions.Section).Get<OriginCheckOptions>();

        Assert.Equal(OriginCheckMode.Enforce, options?.EffectiveMode);
    }

    private static string ApiDirectory()
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            if (File.Exists(Path.Combine(dir.FullName, "InSeconds.slnx")))
                return Path.Combine(dir.FullName, "InSeconds.Api");
        }

        throw new InvalidOperationException("Dossier de la solution introuvable (InSeconds.slnx).");
    }
}
