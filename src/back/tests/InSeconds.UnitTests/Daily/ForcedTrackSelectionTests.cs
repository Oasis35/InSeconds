using InSeconds.Api.Modules.Daily.Domain;
using InSeconds.Api.Modules.Gameplay.Domain;

namespace InSeconds.UnitTests.Daily;

/// <summary>Le tirage avec des morceaux imposés par l'admin : les imposés éligibles sont là, le reste est tiré, un imposé inéligible est remplacé.</summary>
public class ForcedTrackSelectionTests
{
    private static readonly IReadOnlySet<int> NoCooldown = new HashSet<int>();

    private readonly CooldownSeededSelector _selector = new(new FisherYatesShuffle());

    private static IReadOnlyList<int> Pool(int count) => [.. Enumerable.Range(1, count)];

    [Fact]
    public void SansImpose_EstExactementLeTirageDuSelecteur()
    {
        var plain = _selector.Select(Pool(50), NoCooldown, 5, seed: 20_000);

        var selection = ForcedTrackSelection.Select(_selector, Pool(50), NoCooldown, [], 5, seed: 20_000);

        Assert.Equal(plain.TrackIds, selection.TrackIds);
        Assert.Equal(plain.EligibleCount, selection.EligibleCount);
    }

    [Fact]
    public void Imposes_SontDansLeDefi_LeResteEstTire_SansDoublon()
    {
        var selection = ForcedTrackSelection.Select(_selector, Pool(50), NoCooldown, [7, 21], 5, seed: 20_000);

        Assert.True(selection.IsSufficient);
        Assert.Equal(5, selection.TrackIds.Count);
        Assert.Equal(5, selection.TrackIds.Distinct().Count());
        Assert.Contains(7, selection.TrackIds);
        Assert.Contains(21, selection.TrackIds);
    }

    [Fact]
    public void MemeGraine_MemesImposes_MemeDefi()
    {
        var first = ForcedTrackSelection.Select(_selector, Pool(50), NoCooldown, [7, 21], 5, seed: 20_000);
        var second = ForcedTrackSelection.Select(_selector, Pool(50), NoCooldown, [21, 7], 5, seed: 20_000);

        Assert.Equal(first.TrackIds, second.TrackIds);
    }

    [Fact]
    public void TousImposes_LeDefiEstLeurEnsemble()
    {
        var selection = ForcedTrackSelection.Select(_selector, Pool(50), NoCooldown, [1, 2, 3, 4, 5], 5, seed: 20_000);

        Assert.Equal([1, 2, 3, 4, 5], selection.TrackIds.Order());
    }

    [Fact]
    public void ImposeEnCooldown_EstRemplaceParLeTirage()
    {
        var cooldown = new HashSet<int> { 7 };

        var selection = ForcedTrackSelection.Select(_selector, Pool(50), cooldown, [7, 21], 5, seed: 20_000);

        Assert.True(selection.IsSufficient);
        Assert.DoesNotContain(7, selection.TrackIds);
        Assert.Contains(21, selection.TrackIds);
        Assert.Equal(5, selection.TrackIds.Count);
    }

    [Fact]
    public void ImposeHorsDuPoolJouable_EstIgnore()
    {
        var selection = ForcedTrackSelection.Select(_selector, Pool(50), NoCooldown, [999], 5, seed: 20_000);

        Assert.DoesNotContain(999, selection.TrackIds);
        Assert.Equal(5, selection.TrackIds.Count);
    }

    [Fact]
    public void PlusDImposesQueDeMorceaux_SeulsLesPremiersParIdentifiantSontGardes()
    {
        var selection = ForcedTrackSelection.Select(_selector, Pool(50), NoCooldown, [9, 8, 7, 6, 5, 4], 5, seed: 20_000);

        Assert.Equal([4, 5, 6, 7, 8], selection.TrackIds.Order());
    }

    [Fact]
    public void PoolInsuffisant_RienNEstTire_MemeAvecDesImposes()
    {
        var cooldown = new HashSet<int> { 3, 4, 5 };

        var selection = ForcedTrackSelection.Select(_selector, Pool(7), cooldown, [1], 5, seed: 20_000);

        Assert.False(selection.IsSufficient);
        Assert.Empty(selection.TrackIds);
        Assert.Equal(4, selection.EligibleCount);
    }

    [Theory]
    [InlineData(new[] { 3 }, true)]
    [InlineData(new[] { 9 }, false)]
    [InlineData(new int[0], false)]
    public void UnAdminEstBloque_SeulementSiUnImposeEstDansLeDefi(int[] forced, bool expected) =>
        Assert.Equal(expected, AdminForcedTrackLock.Applies(forced, [1, 2, 3, 4, 5]));
}

