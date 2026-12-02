using InSeconds.Api.Modules.Catalogue.Application;

namespace InSeconds.UnitTests.Catalogue;

public class SourcesTests
{
    [Theory]
    [InlineData("5310238702", 5310238702)]
    [InlineData("  123  ", 123)]
    [InlineData("https://www.deezer.com/fr/playlist/123", 123)]
    [InlineData("https://www.deezer.com/playlist/123", 123)]
    [InlineData("http://deezer.com/en/playlist/123?utm_source=deezer&utm_content=playlist-123", 123)]
    [InlineData("www.deezer.com/pt-br/playlist/123/", 123)]
    public void PlaylistInput_ReconnaitUnIdentifiantOuUnLien(string input, long expected)
    {
        Assert.True(PlaylistInput.TryParse(input, out var id));
        Assert.Equal(expected, id);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("0")]
    [InlineData("12a")]
    [InlineData("https://www.deezer.com/fr/album/123")]
    [InlineData("https://example.com/playlist/123")]
    [InlineData("https://link.deezer.com/s/abc")]
    [InlineData("99999999999999999999")]
    public void PlaylistInput_RefuseLeReste(string? input) => Assert.False(PlaylistInput.TryParse(input, out _));

    [Fact]
    public void Jauge_RangeChaqueAnneeDansSaTranche_EtArrondit()
    {
        var years = new List<YearCount> { new(1999, 1), new(2009, 1), new(2010, 1), new(2016, 2), new(2022, 1), new(2024, 1), new(2025, 1) };

        var pool = PoolBalance.Build(years, PoolBalance.DefaultTargets);

        Assert.Equal(8, pool.Total);
        Assert.Equal([2, 1, 2, 1, 2], pool.Bands.Select(b => b.Count));
        Assert.Equal([25, 13, 25, 13, 25], pool.Bands.Select(b => b.Percent));
        Assert.Equal(PoolBalance.DefaultTargets, pool.Bands.Select(b => b.TargetPercent));
    }

    [Fact]
    public void Jauge_PoolSansAnnee_RendZeroPartout()
    {
        var pool = PoolBalance.Build([], PoolBalance.DefaultTargets);

        Assert.Equal(0, pool.Total);
        Assert.All(pool.Bands, b => Assert.Equal(0, b.Percent));
    }

    [Theory]
    [InlineData(null)]
    [InlineData(new[] { 50, 50 })]
    [InlineData(new[] { 10, 10, 10, 10, 10 })]
    [InlineData(new[] { 40, 40, 40, -10, -10 })]
    public void Cibles_IncoherentesOuAbsentes_RendentLeDefaut(int[]? configured)
    {
        var options = new SuggestionOptions { YearTargetPercents = configured?.ToList() };

        Assert.Equal(PoolBalance.DefaultTargets, options.EffectiveYearTargets);
    }

    [Fact]
    public void Cibles_Coherentes_SontGardees() =>
        Assert.Equal([10, 20, 30, 30, 10], new SuggestionOptions { YearTargetPercents = [10, 20, 30, 30, 10] }.EffectiveYearTargets);
}
