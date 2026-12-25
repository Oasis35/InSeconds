using System.Globalization;
using InSeconds.Api.Modules.Notifications.Contracts;
using InSeconds.Api.Modules.Notifications.Domain;

namespace InSeconds.UnitTests.Notifications;

/// <summary>Le créneau d'un passage, à l'heure de Paris (été comme hiver).</summary>
public class NotificationScheduleTests
{
    [Theory]
    [InlineData("2026-01-15T08:00:00Z", NotificationSlot.Morning)]
    [InlineData("2026-07-15T07:00:00Z", NotificationSlot.Morning)]
    [InlineData("2026-07-15T18:00:00Z", NotificationSlot.Evening)]
    [InlineData("2026-01-15T19:00:00Z", NotificationSlot.Evening)]
    public void LeCreneauSeDeduitDeLHeureDeParis(string now, NotificationSlot slot) =>
        Assert.Equal(slot, NotificationSchedule.SlotAt(DateTimeOffset.Parse(now, CultureInfo.InvariantCulture)));

    [Theory]
    [InlineData("2026-01-15T01:00:00Z")]
    [InlineData("2026-01-15T14:00:00Z")]
    public void HorsCreneau_PersonneNEstPrevenu(string now) =>
        Assert.Null(NotificationSchedule.SlotAt(DateTimeOffset.Parse(now, CultureInfo.InvariantCulture)));
}
