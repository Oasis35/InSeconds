using Microsoft.Extensions.DependencyInjection;
using InSeconds.Infrastructure.RateLimiting;
using Microsoft.AspNetCore.Routing;

namespace InSeconds.IntegrationTests.Security;

/// <summary>
/// Le plafond par IP (piège 16) ne vaut que si Wolverine.Http recopie vraiment l'attribut dans les métadonnées de la route : sinon le plafond
/// serait inopérant sans que rien ne casse. Lu sur les vraies routes de l'API.
/// </summary>
public sealed class IpCapEndpointsTests(PostgresFixture postgres) : IAsyncLifetime
{
    private ApiFactory _api = null!;

    public async ValueTask InitializeAsync() => _api = new ApiFactory(await postgres.CreateDatabaseAsync());

    public ValueTask DisposeAsync() => _api.DisposeAsync();

    [Theory]
    [InlineData("/api/daily/sessions")]
    [InlineData("/api/playlists/{code}/sessions")]
    public void Piege16_LeDemarrageD_UnePartie_PorteLePlafondParIp(string route)
    {
        var endpoint = _api.Services.GetRequiredService<EndpointDataSource>().Endpoints.OfType<RouteEndpoint>()
            .Single(e => e.RoutePattern.RawText == route && e.Metadata.GetMetadata<HttpMethodMetadata>()!.HttpMethods.Contains("POST"));

        Assert.Equal(IpCaps.Start, endpoint.Metadata.GetMetadata<IpCapAttribute>()?.Name);
    }
}
