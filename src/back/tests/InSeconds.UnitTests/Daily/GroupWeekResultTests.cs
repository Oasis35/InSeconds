using InSeconds.Api.Modules.Daily.Domain;

namespace InSeconds.UnitTests.Daily;

public class GroupWeekResultTests
{
    private static readonly DateOnly Day = new(2027, 1, 11);
    private static readonly Guid Alice = Guid.NewGuid();
    private static readonly Guid Bob = Guid.NewGuid();
    private static readonly Guid Carol = Guid.NewGuid();

    private static FinishedGame Game(Guid player, int score, int day = 0) => new(player, Day.AddDays(day), score);

    [Fact]
    public void LeRang_SurLaSommeDesScores_DesSeulsMembres()
    {
        var stranger = Guid.NewGuid();
        FinishedGame[] games = [Game(Alice, 100), Game(Alice, 100, 1), Game(Bob, 150), Game(stranger, 9000)];

        var result = GroupWeekResult.Of(Bob, [Alice, Bob, Carol], games, Day.AddDays(6))!;

        Assert.Equal(Alice, Assert.Single(result.Winners));
        Assert.Equal(2, result.Rank);
    }

    [Fact]
    public void ExAequo_PartagentLePremierRang()
    {
        var result = GroupWeekResult.Of(Carol, [Alice, Bob, Carol], [Game(Alice, 100), Game(Bob, 100), Game(Carol, 50)], Day.AddDays(6))!;

        Assert.Equal(3, result.Rank);
        Assert.Equal(new[] { Alice, Bob }.Order(), result.Winners.Order());
    }

    [Fact]
    public void RienSansAvoirJoue_NiSeul()
    {
        Assert.Null(GroupWeekResult.Of(Carol, [Alice, Bob, Carol], [Game(Alice, 100), Game(Bob, 100)], Day.AddDays(6)));
        Assert.Null(GroupWeekResult.Of(Alice, [Alice, Bob], [Game(Alice, 100)], Day.AddDays(6)));
    }
}
