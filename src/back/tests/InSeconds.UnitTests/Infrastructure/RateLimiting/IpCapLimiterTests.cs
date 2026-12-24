using System.Net;
using System.Threading.RateLimiting;
using InSeconds.Infrastructure.RateLimiting;
using Microsoft.AspNetCore.Http;

namespace InSeconds.UnitTests.Infrastructure.RateLimiting;

/// <summary>
/// Le plafond par IP du démarrage d'une partie (piège 16) : les limites par joueur se multiplient avec les invités qu'une IP peut créer, ce
/// plafond borne le total d'une même IP. Il ne touche que les routes qui portent <see cref="IpCapAttribute"/>.
/// </summary>
public class IpCapLimiterTests
{
    private static DefaultHttpContext Context(string ip, bool capped = true)
    {
        var metadata = capped ? new EndpointMetadataCollection(new IpCapAttribute(IpCaps.Start)) : EndpointMetadataCollection.Empty;
        var context = new DefaultHttpContext();
        context.SetEndpoint(new Endpoint(null, metadata, "test"));
        context.Connection.RemoteIpAddress = IPAddress.Parse(ip);
        return context;
    }

    private static int Cap => RateLimitingServiceCollectionExtensions.IpCapLimits[IpCaps.Start].PermitLimit;

    [Fact]
    public void Piege16_AuDelaDuPlafond_LIpEstRefusee_PasUneAutre()
    {
        using var limiter = RateLimitingServiceCollectionExtensions.IpCapLimiter(enabled: true);

        for (var i = 0; i < Cap; i++)
        {
            using var lease = limiter.AttemptAcquire(Context("203.0.113.7"));
            Assert.True(lease.IsAcquired);
        }

        using var refused = limiter.AttemptAcquire(Context("203.0.113.7"));
        using var other = limiter.AttemptAcquire(Context("203.0.113.8"));

        Assert.False(refused.IsAcquired);
        Assert.True(other.IsAcquired);
    }

    [Theory]
    [InlineData("203.0.113.7", "203.0.113.7")]
    [InlineData("::ffff:203.0.113.7", "203.0.113.7")]
    [InlineData("2001:db8:1:2:aaaa:bbbb:cccc:dddd", "2001:db8:1:2::/64")]
    [InlineData("2001:db8:1:2::1", "2001:db8:1:2::/64")]
    [InlineData("2001:db8:1:3::1", "2001:db8:1:3::/64")]
    public void EnIPv6_LesLimitesComptentLeBloc64(string ip, string expected) =>
        Assert.Equal(expected, RateLimitingServiceCollectionExtensions.ClientIp(Context(ip)));

    [Fact]
    public void UneRouteSansPlafond_NEstJamaisLimitee()
    {
        using var limiter = RateLimitingServiceCollectionExtensions.IpCapLimiter(enabled: true);

        for (var i = 0; i < Cap + 50; i++)
        {
            using var lease = limiter.AttemptAcquire(Context("203.0.113.7", capped: false));
            Assert.True(lease.IsAcquired);
        }
    }

    [Fact]
    public void LimitationCoupee_RienNEstLimite()
    {
        using var limiter = RateLimitingServiceCollectionExtensions.IpCapLimiter(enabled: false);

        for (var i = 0; i < Cap + 50; i++)
        {
            using var lease = limiter.AttemptAcquire(Context("203.0.113.7"));
            Assert.True(lease.IsAcquired);
        }
    }
}
