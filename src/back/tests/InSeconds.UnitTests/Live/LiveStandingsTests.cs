using InSeconds.Api.Modules.Live.Domain;

namespace InSeconds.UnitTests.Live;

public class LiveStandingsTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 27, 10, 0, 0, TimeSpan.Zero);
    private readonly Guid _me = Guid.NewGuid();

    private static BestTrip Other(int score, int minutesAgo = 60) => new(Guid.NewGuid(), score, Now.AddMinutes(-minutesAgo));

    private BestTrip Mine(int score) => new(_me, score, Now);

    [Fact]
    public void HorsDesPremiers_SaPlaceEstAPart()
    {
        var standings = LiveStandings.Of([Other(4000), Other(3000), Other(2000), Other(1000)], Mine(500), top: 3);

        Assert.Equal([4000, 3000, 2000], standings.Top.Select(s => s.Score));
        Assert.Equal((new Standing(5, _me, 500), 5), (standings.Own, standings.Players));
    }

    [Fact]
    public void ParmiLesPremiers_IlNYEstQuUneFois()
    {
        var standings = LiveStandings.Of([Other(1000)], Mine(2000), top: 3);

        Assert.Equal([_me], standings.Top.Take(1).Select(s => s.PlayerId));
        Assert.Null(standings.Own);
    }

    [Fact]
    public void UnMeilleurTrajetDejaJoue_Compte_PlutotQueCeluiQuiFinit()
    {
        var standings = LiveStandings.Of([new BestTrip(_me, 3000, Now.AddDays(-1))], Mine(200), top: 3);

        Assert.Equal((3000, 1), (Assert.Single(standings.Top).Score, standings.Players));
    }

    [Fact]
    public void AEgalite_LaPlaceEstPartagee_LePremierArriveDAbord()
    {
        var first = Other(1000, minutesAgo: 90);
        var standings = LiveStandings.Of([Other(500), Other(1000, minutesAgo: 30), first], Mine(1000), top: 5);

        Assert.Equal([1, 1, 1, 4], standings.Top.Select(s => s.Rank));
        Assert.Equal((first.PlayerId, _me), (standings.Top[0].PlayerId, standings.Top[2].PlayerId));
    }
}
