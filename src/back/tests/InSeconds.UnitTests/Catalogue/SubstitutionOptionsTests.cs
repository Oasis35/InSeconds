using InSeconds.Api.Modules.Catalogue.Application;

namespace InSeconds.UnitTests.Catalogue;

/// <summary>Un lot de recherches, sa dernière recherche et la pause tiennent dans un message Wolverine, coupé à 60 s : sinon le reste de la playlist ne serait jamais cherché.</summary>
public class SubstitutionOptionsTests
{
    [Fact]
    public void LaPauseLaPlusLongue_TientDansLeMessageDuLot()
    {
        var lastSearch = TimeSpan.FromSeconds(15 * InSeconds.Deezer.PlayableVersionFinder.MaxCalls);

        Assert.True(SubstitutionResolver.MaxRunDuration + lastSearch + TimeSpan.FromSeconds(SubstitutionOptions.MaxBatchPauseSeconds) < TimeSpan.FromSeconds(60));
    }

    [Theory]
    [InlineData(0, 0)]
    [InlineData(5, 5)]
    [InlineData(6, SubstitutionOptions.DefaultBatchPauseSeconds)]
    [InlineData(-1, SubstitutionOptions.DefaultBatchPauseSeconds)]
    public void Pause_HorsBornes_RetombeSurLeDefaut(int configured, int effective) =>
        Assert.Equal(effective, new SubstitutionOptions { BatchPauseSeconds = configured }.EffectiveBatchPauseSeconds);
}
