using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Catalogue.Persistence.Conversion;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.Api.Modules.Playlists.Domain;

namespace InSeconds.UnitTests.Playlists;

/// <summary>La famille d'une playlist se déduit de son lien d'origine, à un seul endroit, et dit ce qui change d'un service à l'autre.</summary>
public class PlaylistKindTests
{
    private const string SpotifyLink = "https://open.spotify.com/playlist/37i9dQZF1DX8a1tdzq5tbM";
    private const string AppleLink = "https://music.apple.com/fr/playlist/pl.f4d106fed2bd41149aaacabb233eb5eb";

    [Theory]
    [InlineData(false, null, "deezer")]
    [InlineData(false, SpotifyLink, "spotify")]
    [InlineData(false, AppleLink, "apple_music")]
    [InlineData(true, null, "hand")]
    public void Of_SeDeduitDuLienDOrigine(bool handMade, string? origin, string expected) => Assert.Equal(expected, PlaylistKind.Of(handMade, origin));

    [Theory]
    [InlineData("deezer", true, false, false, SubstitutionOrigin.DeezerPlaylist)]
    [InlineData("spotify", true, true, true, SubstitutionOrigin.SpotifyPlaylist)]
    [InlineData("apple_music", true, true, true, SubstitutionOrigin.AppleMusicPlaylist)]
    [InlineData("hand", false, false, true, SubstitutionOrigin.HandMade)]
    public void CeQueChaqueFamilleChange(string kind, bool source, bool converted, bool pool, SubstitutionOrigin origin) =>
        Assert.Equal((source, converted, pool, origin), (PlaylistKind.HasSource(kind), PlaylistKind.IsConverted(kind), PlaylistKind.HasPool(kind), PlaylistKind.SubstitutionOriginOf(kind)));

    [Theory]
    [InlineData(SpotifyLink, 99, false)]
    [InlineData(SpotifyLink, 100, true)]
    [InlineData(AppleLink, 100, false)]
    [InlineData(AppleLink, 300, true)]
    public void UneListePleine_SeJugeAuPlafondDeSonService(string origin, int read, bool capped) =>
        Assert.Equal(capped, new PlaylistContent(-1, "Ma playlist", read, [], Origin: new PlaylistOrigin(origin), SourceTracks: read).IsSourceCapped);

    [Fact]
    public void UnePlaylistDeezer_NestJamaisPlafonneeParSonService() => Assert.False(new PlaylistContent(1, "Ma playlist", 500, []).IsSourceCapped);

    [Theory]
    [InlineData(SpotifyLink + "?si=abc", SpotifyLink)]
    [InlineData(AppleLink, AppleLink)]
    [InlineData("https://exemple.test/playlist/1", null)]
    [InlineData("http://open.spotify.com/playlist/1", null)]
    [InlineData(null, null)]
    public void LAdresseMontree_EstCelleDuService_JamaisUnLienDAilleurs(string? origin, string? expected) => Assert.Equal(expected, PlaylistServices.PublicUrlOf(origin));

    [Fact]
    public void UneConversionEnFile_TientDansLeDelaiDeSonMessage_EtAvantLEchecAffiche()
    {
        var longestConversion = TimeSpan.FromMinutes(4);
        var timeout = TimeSpan.FromSeconds(ConversionInQueue.TimeoutSeconds);

        Assert.True((ConversionInQueue.Attempts * PlaylistConverter.QueueGateWait) + longestConversion < timeout);
        Assert.True(timeout < PlaylistImport.StaleRunningAfter);
    }

    [Theory]
    [InlineData("spotify")]
    [InlineData("apple_music")]
    public void Compteurs_LesMorceauxRetrouvesALaMainSAjoutentAUnePlaylistConvertie(string kind)
    {
        var info = new PlaylistSourceInfo(-1, 30, DateTimeOffset.UnixEpoch, false, PlayableTracks: 20, SilentTracks: 10);

        Assert.Equal((30, 23, 7), PlaylistCounts.Resolve(kind, info, new PoolCounts(3, 0)));
    }
}
