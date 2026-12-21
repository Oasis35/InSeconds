using InSeconds.Api.Modules.Playlists.Domain;

namespace InSeconds.UnitTests.Playlists;

public class RefreshCadenceTests
{
    private static readonly TimeSpan Start = TimeSpan.FromSeconds(45);
    private static readonly TimeSpan Cap = TimeSpan.FromHours(1);

    [Theory]
    [InlineData(0, 45)]
    [InlineData(1, 120)]
    [InlineData(2, 600)]
    [InlineData(3, 3600)]
    [InlineData(9, 3600)]
    public void Interval_RalentitMarcheParMarche_JusquAuPlafond(int streak, int seconds) =>
        Assert.Equal(TimeSpan.FromSeconds(seconds), RefreshCadence.Interval(streak, Start, Cap));

    [Fact]
    public void Interval_UnPlafondSousLaCadenceDeDepart_NeRalentitJamais() =>
        Assert.Equal(Start, RefreshCadence.Interval(3, Start, TimeSpan.FromSeconds(30)));

    [Fact]
    public void Interval_UnPlafondBas_Coupe_LesMarchesAuDessus() =>
        Assert.Equal(TimeSpan.FromMinutes(5), RefreshCadence.Interval(2, Start, TimeSpan.FromMinutes(5)));

    [Fact]
    public void NextStreak_UnChangement_OuUneLongueAbsence_RemetteLaCadenceDeDepart()
    {
        Assert.Equal(2, RefreshCadence.NextStreak(1, changed: false, TimeSpan.FromMinutes(5)));
        Assert.Equal(0, RefreshCadence.NextStreak(2, changed: true, TimeSpan.FromMinutes(5)));
        Assert.Equal(0, RefreshCadence.NextStreak(3, changed: false, RefreshCadence.Absence + TimeSpan.FromMinutes(1)));
        Assert.Equal(RefreshCadence.MaxStreak, RefreshCadence.NextStreak(RefreshCadence.MaxStreak, changed: false, TimeSpan.FromHours(1)));
    }
}
