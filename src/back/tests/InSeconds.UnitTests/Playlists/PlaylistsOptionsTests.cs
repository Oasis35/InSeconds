using InSeconds.Api.Modules.Playlists.Application;

namespace InSeconds.UnitTests.Playlists;

public class PlaylistsOptionsTests
{
    [Theory]
    [InlineData("moi@example.com", "moi@example.com")]
    [InlineData("", PlaylistsOptions.DefaultReportEmail)]
    [InlineData("pas une adresse", PlaylistsOptions.DefaultReportEmail)]
    [InlineData("Moi <moi@example.com>", PlaylistsOptions.DefaultReportEmail)]
    public void AdresseDesSignalements_UneValeurQuiNEnEstPasUne_RetombeSurLeDefaut(string configured, string expected) =>
        Assert.Equal(expected, new PlaylistsOptions { ReportEmail = configured }.EffectiveReportEmail);
}
