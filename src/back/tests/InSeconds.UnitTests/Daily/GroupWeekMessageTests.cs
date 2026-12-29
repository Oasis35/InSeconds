using InSeconds.Api.Modules.Daily.Application;

namespace InSeconds.UnitTests.Daily;

public class GroupWeekMessageTests
{
    [Fact]
    public void PlusieursGroupes_UneLigneParGroupe()
    {
        var message = GroupWeekMessage.Of(
            [new("Les potes", ["Léa"], false, 2), new("Bureau", [], false, 1), new("Famille", ["Max", "Zoé"], false, 3)], english: false);

        Assert.Equal("La semaine passée dans tes groupes", message.Title);
        Assert.Equal("Les potes : 2e, Léa gagne\nBureau : tu gagnes\nFamille : 3e, Max et Zoé gagnent", message.Body);
    }

    [Fact]
    public void ExAequo_NommeLesAutres()
    {
        var message = GroupWeekMessage.Of([new("Les potes", ["Léa"], true, 1)], english: false);

        Assert.Equal("Tu gagnes la semaine", message.Title);
        Assert.Equal("Les potes : ex æquo avec Léa.", message.Body);
    }

    [Theory]
    [InlineData(2, "2nd")]
    [InlineData(3, "3rd")]
    [InlineData(4, "4th")]
    [InlineData(11, "11th")]
    [InlineData(21, "21st")]
    public void Anglais_Ordinaux(int rank, string ordinal)
    {
        var message = GroupWeekMessage.Of([new("Friends", ["Léa", "Max"], false, rank)], english: true);

        Assert.Equal("Léa and Max win the week", message.Title);
        Assert.Equal($"Friends: you finish {ordinal}.", message.Body);
    }
}
