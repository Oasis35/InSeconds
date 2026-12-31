using System.Globalization;
using InSeconds.Api.Modules.Notifications.Contracts;
using InSeconds.Api.Modules.Notifications.Domain;

namespace InSeconds.UnitTests.Notifications;

/// <summary>La journée d'envoi, à l'heure de Paris (été comme hiver).</summary>
public class NotificationPlanTests
{
    private static readonly LocalizedText Name = new("Midi", "Noon");
    private static readonly NotificationPlan Plan = new(NotificationPasses.All);
    private static readonly NotificationPlan WithNoon = new([.. NotificationPasses.All, new("noon", 13, Name)]);

    [Theory]
    [InlineData("2026-01-15T08:00:00Z", "morning")]
    [InlineData("2026-07-15T07:00:00Z", "morning")]
    [InlineData("2026-07-15T18:00:00Z", "evening")]
    [InlineData("2026-01-15T19:00:00Z", "evening")]
    [InlineData("2026-01-15T12:30:00Z", "morning")]
    public void LePassageSeDeduitDeLHeureDeParis(string now, string pass) => Assert.Equal(pass, Plan.PassAt(At(now))?.Key);

    [Theory]
    [InlineData("2026-01-15T01:00:00Z")]
    [InlineData("2026-01-15T07:30:00Z")]
    [InlineData("2026-01-15T14:00:00Z")]
    [InlineData("2026-01-15T22:00:00Z")]
    public void HorsPassage_PersonneNEstPrevenu(string now) => Assert.Null(Plan.PassAt(At(now)));

    [Fact]
    public void UnPassageDePlus_EntreDansLePlanning_ALaBonneHeure()
    {
        Assert.Equal("0 9,20 * * *", Plan.Cron);
        Assert.Equal("0 9,13,20 * * *", WithNoon.Cron);
        Assert.Equal("morning", WithNoon.PassAt(At("2026-01-15T11:59:00Z"))?.Key);
        Assert.Equal("noon", WithNoon.PassAt(At("2026-01-15T12:00:00Z"))?.Key);
    }

    [Theory]
    [InlineData("2026-01-15T19:30:00Z", "2026-01-14T19:00:00Z")]
    [InlineData("2026-01-15T20:00:00Z", "2026-01-15T19:00:00Z")]
    [InlineData("2026-03-29T10:00:00Z", "2026-03-28T19:00:00Z")]
    public void DernierPassageDu_UneFoisLaisseLeTempsDeCommencer(string now, string due) =>
        Assert.Equal(At(due), NotificationPlan.LastDue(NotificationPasses.Evening, At(now)));

    [Fact]
    public void Refuse_LaNuit_EtDeuxPassagesALaMemeHeure()
    {
        Assert.Throws<ArgumentException>(() => new NotificationPlan([new("night", 2, Name)]));
        Assert.Throws<ArgumentException>(() => new NotificationPlan([.. NotificationPasses.All, new("other", 9, Name)]));
        Assert.Throws<ArgumentException>(() => new NotificationPlan([]));
    }

    private static DateTimeOffset At(string value) => DateTimeOffset.Parse(value, CultureInfo.InvariantCulture);
}
