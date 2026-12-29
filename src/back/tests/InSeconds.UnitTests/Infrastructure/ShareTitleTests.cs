using InSeconds.Api.Infrastructure.Seo;

namespace InSeconds.UnitTests.Infrastructure;

public class ShareTitleTests
{
    [Fact]
    public void Tags_LeTitreDansLesDeuxBalises_AccentsLisibles() =>
        Assert.Equal(
            """<meta property="og:title" content="Rejoins « Les été »"><meta name="twitter:title" content="Rejoins « Les été »">""",
            ShareTitle.Tags("Rejoins « Les été »"));

    [Fact]
    public void Tags_UnTitreNeSortJamaisDeLAttribut()
    {
        var tags = ShareTitle.Tags("""a"><script>x</script>&'""");

        Assert.DoesNotContain("<script", tags, StringComparison.Ordinal);
        Assert.Contains("content=\"a&quot;&gt;&lt;script&gt;x&lt;/script&gt;&amp;&#x27;\"", tags, StringComparison.Ordinal);
    }
}
