using InSeconds.Api.Modules.Catalogue.Application;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;

namespace InSeconds.IntegrationTests.Catalogue;

/// <summary>
/// Les métriques du Catalogue sont construites au démarrage : leurs compteurs partent de zéro avant la première lecture ratée de Spotify, sinon
/// <c>increase()</c> ne la compterait pas (cf. <c>EagerSingleton</c>).
/// </summary>
public class CatalogueTelemetryStartupTests(PostgresFixture postgres) : IAsyncLifetime
{
    private ApiFactory _api = null!;

    public async ValueTask InitializeAsync() => _api = new ApiFactory(await postgres.CreateDatabaseAsync());

    public ValueTask DisposeAsync() => _api.DisposeAsync();

    [Fact]
    public void LesMetriques_SontConstruitesAuDemarrage() =>
        Assert.Contains(
            _api.Services.GetServices<IHostedService>(),
            service => service.GetType() is { IsGenericType: true, Name: "EagerSingleton`1" } type && type.GetGenericArguments()[0] == typeof(CatalogueTelemetry));
}
