using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Playlists.Domain;

namespace InSeconds.UnitTests.Playlists;

/// <summary>Un morceau perdu à la conversion et retrouvé à la main n'est plus perdu, dans le « i » du créateur comme dans la fiche de l'admin.</summary>
public class PoolAdditionTests
{
    [Fact]
    public void StillLost_RetireLesPerdusRetrouves_QuelsQueSoientLaCasseEtLesEspaces()
    {
        LostTrack[] lost = [new("Indochine", "L'Aventurier"), new("Téléphone", "Cendrillon"), new("Daft Punk", "One More Time")];

        var still = PoolAddition.StillLost(lost, [PoolAddition.KeyOf(" indochine", "L'AVENTURIER "), PoolAddition.KeyOf("Un autre", "Morceau")]);

        Assert.Equal(["Cendrillon", "One More Time"], still.Select(l => l.Title));
    }

    [Fact]
    public void StillLost_SansAjout_RendTousLesPerdus() =>
        Assert.Equal(2, PoolAddition.StillLost([new("A", "1"), new("B", "2")], []).Count);
}
