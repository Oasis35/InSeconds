using InSeconds.Api.Modules.Catalogue.Application;

namespace InSeconds.UnitTests.Catalogue;

/// <summary>Le « doublon probable » du sas : même ISRC, ou même artiste et même titre.</summary>
public class CandidateSimilarityTests
{
    private static TrackIdentity Track(int id, string artist, string title, string? isrc = null, long? deezerId = null) =>
        new(id, deezerId ?? id, artist, title, 2000, isrc);

    [Theory]
    [InlineData("Djadja", "Djadja (Remix) [feat. Maluma]")]
    [InlineData("Sunny (Live at Rockpalast, 2004 Remastered Version)", "Sunny")]
    [InlineData("Santé - Radio Edit", "sante")]
    public void MemeArtisteEtMemeTitre_UneAutreVersionEstProche(string title, string other) =>
        Assert.Equal(TrackMatch.Title, CandidateSimilarity.Match(Track(1, "Boney M.", title), Track(2, "boney m", other)));

    [Fact]
    public void MemeIsrc_ProcheMemeSousUnAutreNom() =>
        Assert.Equal(TrackMatch.Recording, CandidateSimilarity.Match(Track(1, "A", "Un", "FRAAA0000001"), Track(2, "B", "Deux", "fraaa0000001")));

    [Fact]
    public void UneRepriseParUnAutreArtisteNeSeRessemblePas() =>
        Assert.Equal(TrackMatch.None, CandidateSimilarity.Match(Track(1, "Boney M.", "Sunny"), Track(2, "Bobby Hebb", "Sunny")));

    [Fact]
    public void UnNomSansLettreNiChiffreNeReconnaitRien() =>
        Assert.Equal(TrackMatch.None, CandidateSimilarity.Match(Track(1, "!!!", "Un"), Track(2, "???", "Un")));

    [Fact]
    public void FindAll_LePoolPasseAvantLeSas_EtUnMorceauNeSeSignalePasLuiMeme()
    {
        var sas = new[] { Track(1, "A", "Un"), Track(2, "A", "Un (Live)"), Track(3, "C", "Trois") };
        var pool = new[] { Track(10, "A", "Un - Remastered"), Track(11, "C", "Trois", deezerId: 3) };

        var found = CandidateSimilarity.FindAll(sas, pool, sas);

        Assert.Equal(new SimilarTrack("Un - Remastered", InSas: false), found[1]);
        Assert.Equal(new SimilarTrack("Un - Remastered", InSas: false), found[2]);
        // Même identifiant Deezer : c'est le même morceau (« déjà au pool »), pas un proche ; et il ne se ressemble pas à lui-même.
        Assert.False(found.ContainsKey(3));
    }

    [Fact]
    public void FindAll_SansRienAuPool_SignaleLAutreCandidat()
    {
        var sas = new[] { Track(1, "A", "Un"), Track(2, "A", "Un (Live)") };

        var found = CandidateSimilarity.FindAll(sas, [], sas);

        Assert.Equal(new SimilarTrack("Un (Live)", InSas: true), found[1]);
        Assert.Equal(new SimilarTrack("Un", InSas: true), found[2]);
    }
}
