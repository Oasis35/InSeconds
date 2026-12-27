using InSeconds.Api.Modules.Players.Domain;

namespace InSeconds.UnitTests.Players;

public class ArrivalSourcesTests
{
    [Theory]
    [InlineData("instagram", "instagram")]
    [InlineData("ig", "instagram")]
    [InlineData("l.instagram.com", "instagram")]
    [InlineData("instagram.com", "instagram")]
    [InlineData("www.tiktok.com", "tiktok")]
    [InlineData("share", "share")]
    [InlineData("story", "story")]
    [InlineData("direct", "direct")]
    [InlineData("google.com", "search")]
    [InlineData("www.google.co.uk", "search")]
    [InlineData("bing.com", "search")]
    [InlineData("duckduckgo.com", "search")]
    [InlineData("fr.search.yahoo.com", "search")]
    [InlineData("google", "search")]
    [InlineData("com.google.android.googlequicksearchbox", "search")]
    [InlineData("com.google.android.gm", "other")]
    [InlineData("mail.google.com", "other")]
    [InlineData("notinstagram.com", "other")]
    [InlineData("exemple.fr", "other")]
    [InlineData("other", "other")]
    [InlineData(null, "unknown")]
    public void Groupe(string? source, string expected) => Assert.Equal(expected, ArrivalSources.GroupOf(source));
}
