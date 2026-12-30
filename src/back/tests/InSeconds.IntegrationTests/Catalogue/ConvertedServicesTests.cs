using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Catalogue.Persistence.Conversion;
using Microsoft.Extensions.DependencyInjection;

namespace InSeconds.IntegrationTests.Catalogue;

/// <summary>Un service à convertir enregistré est reconnu partout : son lien canonique, seule trace que garde un défi, redonne ce service aux modes.</summary>
public class ConvertedServicesTests(PostgresFixture postgres)
{
    [Fact]
    public async Task LeLienCanoniqueDeChaqueService_RedonneCeService_SonPlafond_EtSonAdresse()
    {
        await using var api = new ApiFactory(await postgres.CreateDatabaseAsync());
        using var scope = api.Services.CreateScope();
        var services = scope.ServiceProvider.GetServices<IConvertedService>().ToList();

        Assert.NotEmpty(services);
        Assert.All(services, service =>
        {
            var link = service.CanonicalLink("identifiant");
            Assert.Equal(service.Service, PlaylistServices.Of(link));
            Assert.NotNull(service.Service.TrackLimit());
            Assert.Equal(link, PlaylistServices.PublicUrlOf(link));
        });
    }
}
