using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Playlists.Application;

namespace InSeconds.UnitTests.Playlists;

/// <summary>Annoncés = jouables + muets + doublons + titres que Deezer ne donne pas + titres au-delà de la limite de lecture.</summary>
public class PlaylistCompositionTests
{
    private static PlaylistTrack Track(long id, long? replaces = null) =>
        new(id, "A", $"T{id}", $"T{id}", null, replaces is { } original ? new TrackSubstitution(original, SubstitutionKind.SameIsrc) : null);

    private static PlaylistContent Deezer(int announced, int natives, int inserted, int silent, int originals) => new(
        1, "P", announced, [.. Enumerable.Range(1, natives).Select(i => Track(i)), .. Enumerable.Range(1, inserted).Select(i => Track(5000 + i, 9000 + i))],
        Silent: [.. Enumerable.Range(1, silent).Select(i => Track(8000 + i))], SilentOriginals: [.. Enumerable.Range(1, originals).Select(i => 9000L + i)]);

    [Fact]
    public void Deezer_LesDoublonsPuisLesTitresAbsents()
    {
        var content = Deezer(announced: 444, natives: 308, inserted: 108, silent: 0, originals: 129);

        Assert.Equal(new PlaylistComposition(108, 21, 7, 0), PlaylistComposition.Of(content, 0, 444, 444 - 416, 1200));
    }

    [Fact]
    public void AuDelaDeLaLimite_CompteAPart()
    {
        var content = Deezer(announced: 1300, natives: 1200, inserted: 0, silent: 0, originals: 0);

        Assert.Equal(new PlaylistComposition(0, 0, 0, 100), PlaylistComposition.Of(content, 0, 1300, 100, 1200));
    }

    [Fact]
    public void UnEcartNegatif_NInventeRien() =>
        Assert.Equal(new PlaylistComposition(0, 0, 0, 0), PlaylistComposition.Of(Deezer(12, 14, 0, 0, 0), 0, 12, -2, 1200));

    [Fact]
    public void Spotify_LEcartVientDesDoublons_EtLePoolCompteDansLesRemplaces()
    {
        var content = new PlaylistContent(-1, "P", 10, [Track(1), Track(2, 90)], Origin: new PlaylistOrigin("https://open.spotify.com/playlist/x"), LostTracks: []);

        Assert.Equal(new PlaylistComposition(3, 1, 0, 0), PlaylistComposition.Of(content, 2, 10, 1, 1200));
    }

    [Fact]
    public void ALaMain_SansListe_LEcartVientDesDoublons() => Assert.Equal(new PlaylistComposition(1, 1, 0, 0), PlaylistComposition.Of(null, 2, 7, 1, 1200));
}
