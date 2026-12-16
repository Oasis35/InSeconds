using System.Xml.Linq;
using InSeconds.Api.Infrastructure.Hosting;
using InSeconds.Api.Infrastructure.Seo;

namespace InSeconds.UnitTests.Infrastructure;

public class SitemapEndpointTests
{
    private static readonly XNamespace Ns = "http://www.sitemaps.org/schemas/sitemap/0.9";

    [Fact]
    public void Build_PagesFixesPuisEntreesDesContributeursDansLOrdre()
    {
        var app = new AppOptions { PublicUrl = "https://exemple.test/" };
        var entries = new[]
        {
            new SitemapEntry("/a", new DateOnly(2026, 11, 1)),
            new SitemapEntry("/b", null),
            new SitemapEntry("/c", new DateOnly(2026, 10, 2)),
        };

        var xml = XDocument.Parse(SitemapEndpoint.Build(app, entries, new DateOnly(2026, 11, 30)));

        Assert.Equal(
            [
                ("https://exemple.test/", "2026-11-30"),
                ("https://exemple.test/legal", null),
                ("https://exemple.test/privacy", null),
                ("https://exemple.test/how-it-works", null),
                ("https://exemple.test/a", "2026-11-01"),
                ("https://exemple.test/b", null),
                ("https://exemple.test/c", "2026-10-02"),
            ],
            xml.Root!.Elements(Ns + "url").Select(u => (u.Element(Ns + "loc")!.Value, u.Element(Ns + "lastmod")?.Value)));
    }
}
