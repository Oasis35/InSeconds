using InSeconds.Api.Modules.Live.Application;

namespace InSeconds.UnitTests.Live;

public class LiveOptionsTests
{
    [Fact]
    public void ParDefaut_LeModeEstFerme()
    {
        Assert.False(new LiveOptions().Enabled);
    }

    [Fact]
    public void ParDefaut_PasDeFauxAdversaires() => Assert.False(new LiveOptions().BotsEnabled);

    [Theory]
    [InlineData(0, 3)]
    [InlineData(1, 1)]
    [InlineData(6, 6)]
    [InlineData(7, 3)]
    public void FauxAdversaires_HorsBornes_RetombeSurLeDefaut(int configured, int expected) =>
        Assert.Equal(expected, new LiveOptions { BotCount = configured }.EffectiveBotCount);

    [Theory]
    [InlineData(-1, 50)]
    [InlineData(0, 0)]
    [InlineData(100, 100)]
    [InlineData(101, 50)]
    public void NiveauDesFauxAdversaires_HorsBornes_RetombeSurLeDefaut(int configured, int expected) =>
        Assert.Equal(expected, new LiveOptions { BotSuccessPercent = configured }.EffectiveBotSuccessPercent);

    [Theory]
    [InlineData(19, 60)]
    [InlineData(20, 20)]
    [InlineData(180, 180)]
    [InlineData(181, 60)]
    public void TempsParMorceau_HorsBornes_RetombeSurLeDefaut(int configured, int expected) =>
        Assert.Equal(expected, new LiveOptions { TrackSeconds = configured }.EffectiveTrackSeconds);

    [Theory]
    [InlineData(2, 5)]
    [InlineData(3, 3)]
    [InlineData(31, 5)]
    public void Pause_HorsBornes_RetombeSurLeDefaut(int configured, int expected) =>
        Assert.Equal(expected, new LiveOptions { PauseSeconds = configured }.EffectivePauseSeconds);

    [Theory]
    [InlineData(5, 10)]
    [InlineData(6, 6)]
    [InlineData(61, 10)]
    public void Absence_HorsBornes_RetombeSurLeDefaut(int configured, int expected) =>
        Assert.Equal(expected, new LiveOptions { AbsenceSeconds = configured }.EffectiveAbsenceSeconds);
}
