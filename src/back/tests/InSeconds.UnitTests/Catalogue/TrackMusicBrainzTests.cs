using InSeconds.Api.Modules.Catalogue.Domain;

namespace InSeconds.UnitTests.Catalogue;

/// <summary>L'année du morceau face à la réponse de MusicBrainz : seule une plus ancienne remplace celle de Deezer.</summary>
public class TrackMusicBrainzTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 23, 23, 0, 0, TimeSpan.Zero);

    private static TrackMetadata Metadata(long deezerId, short? year) =>
        new(deezerId, "A", "T", null, year, 100, PreviewStatus.Available, null);

    [Theory]
    [InlineData(1976, 2023, 1976)] // plus récente
    [InlineData(1976, 1976, 1976)] // égale
    [InlineData(2008, 1976, 1976)] // plus ancienne
    [InlineData(2008, 1899, 2008)] // trop ancienne pour être vraie
    [InlineData(null, 2027, null)] // future
    [InlineData(null, 1976, 1976)] // Deezer n'en donnait pas
    [InlineData(2008, null, 2008)] // MusicBrainz ne sait pas
    public void SeuleUneAnneePlusAncienneRemplace(int? deezer, int? musicBrainz, int? expected)
    {
        var track = Track.Create(Metadata(1, (short?)deezer), Now);

        var changed = track.RecordMusicBrainz(musicBrainz, Now);

        Assert.Equal((short?)expected, track.ReleaseYear);
        Assert.Equal(expected != deezer, changed);
        Assert.Equal(Now, track.MusicBrainzCheckedAt);
    }

    [Fact]
    public void LePaysSeGarde_EtPartAvecUnAutreMorceau()
    {
        var track = Track.Create(Metadata(1, 1976), Now);

        Assert.False(track.RecordMusicBrainz(null, Now, "SE"));
        Assert.Equal("SE", track.ArtistCountry);

        track.RecordMusicBrainz(1976, Now); // une réponse sans pays n'efface rien
        track.ReplaceDeezerSource(Metadata(1, 1976), Now);
        Assert.Equal("SE", track.ArtistCountry);

        track.ReplaceDeezerSource(Metadata(2, 1976), Now);
        Assert.Null(track.ArtistCountry);
    }

    [Fact]
    public void LaVerificationSeRefait_ApresLeDelai_UnCodeNeuf_OuUneActualisation()
    {
        var age = TimeSpan.FromDays(180);
        var track = Track.Create(Metadata(1, 2008), Now);
        Assert.False(track.NeedsMusicBrainz(Now, age)); // sans code

        track.RecordIsrc("SEAYD7601020");
        Assert.True(track.NeedsMusicBrainz(Now, age));
        track.RecordMusicBrainz(1976, Now);
        Assert.False(track.NeedsMusicBrainz(Now.AddDays(179), age));
        Assert.True(track.NeedsMusicBrainz(Now.AddDays(180), age));

        track.RecordIsrc("SEAYD7601021");
        Assert.True(track.NeedsMusicBrainz(Now, age));

        track.RecordMusicBrainz(1976, Now);
        track.ReplaceDeezerSource(Metadata(1, 2008), Now); // l'année redevient celle de Deezer
        Assert.True(track.NeedsMusicBrainz(Now, age));
        Assert.Equal("SEAYD7601021", track.Isrc);

        track.ReplaceDeezerSource(Metadata(2, 2008), Now);
        Assert.Null(track.Isrc);
    }
}
