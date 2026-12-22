using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.Api.Modules.Playlists.Domain;

namespace InSeconds.UnitTests.Playlists;

/// <summary>
/// Le plan du réalignement d'un défi déjà tiré sur la revue des remplacements (piège 61) : seul un couple refusé fait bouger un morceau, vers le remplaçant actif de son original, sinon vers
/// l'original lui-même.
/// </summary>
public class ChallengeRealignmentTests
{
    private const long Original = 10;

    private static readonly IReadOnlyDictionary<long, SubstitutionInfo> NoActive = new Dictionary<long, SubstitutionInfo>();

    private static IReadOnlyDictionary<long, SubstitutionInfo> Active(long replacement) =>
        new Dictionary<long, SubstitutionInfo> { [Original] = new(Original, replacement, SubstitutionKind.CloseVersion, "Artiste neuf", "Titre neuf", null, null) };

    private static RejectedSubstitution Rejected(long replacement) => new(Original, replacement, "Artiste d'origine", "Titre d'origine");

    private static IReadOnlySet<long> Present(params long[] ids) => ids.ToHashSet();

    [Fact]
    public void UnCoupleRefuse_SansRemplacantActif_RemetLOriginal()
    {
        var plan = ChallengeRealignment.Plan([(Current: 900L, Original)], NoActive, [Rejected(900)], Present(900, 1, 2));

        var move = Assert.Single(plan);
        Assert.Equal(new TrackRealignment(Original, 900, Original, "Artiste d'origine", "Titre d'origine", null), move);
    }

    [Fact]
    public void UnCoupleRefuse_AvecUnNouveauRemplacantActif_PoseLeNouveau()
    {
        var plan = ChallengeRealignment.Plan([(Current: 900L, Original)], Active(901), [Rejected(900)], Present(900, 1, 2));

        var move = Assert.Single(plan);
        Assert.Equal(new TrackRealignment(Original, 900, 901, "Artiste neuf", "Titre neuf", SubstitutionKind.CloseVersion), move);
    }

    [Fact]
    public void UnNouveauRemplacantDejaDansLeDefi_RemetLOriginal_PasLeCoupleRefuse()
    {
        var plan = ChallengeRealignment.Plan([(Current: 900L, Original)], Active(2), [Rejected(900)], Present(900, 1, 2));

        Assert.Equal(Original, Assert.Single(plan).TargetTrackId);
    }

    [Fact]
    public void SansCoupleRefuse_RienNeBouge_MemeSiLeRemplacantActifEstAutre()
    {
        // Une chaîne (original, 900, puis 900 remplacé par 901) ou une ligne purgée : jamais de décision de l'admin sur ce couple-là.
        Assert.Empty(ChallengeRealignment.Plan([(Current: 901L, Original)], Active(900), [], Present(901, 1)));
        Assert.Empty(ChallengeRealignment.Plan([(Current: 901L, Original)], Active(900), [Rejected(902)], Present(901, 1)));
        Assert.Empty(ChallengeRealignment.Plan([(Current: 900L, Original)], NoActive, [], Present(900, 1)));
    }

    [Fact]
    public void LOriginalDejaDansLeDefi_NEstJamaisPoseUneSecondeFois()
    {
        Assert.Empty(ChallengeRealignment.Plan([(Current: 900L, Original)], NoActive, [Rejected(900)], Present(900, Original)));
    }

    [Fact]
    public void DeuxMorceauxVersLeMemeRemplacant_UnSeulLePrend()
    {
        var plan = ChallengeRealignment.Plan([(Current: 900L, Original), (Current: 901L, Original)], Active(902), [Rejected(900), Rejected(901)], Present(900, 901, 1));

        Assert.Equal([902L, Original], plan.Select(m => m.TargetTrackId));
    }
}
