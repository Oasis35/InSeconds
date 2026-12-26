using InSeconds.Api.Modules.Notifications.Application;

namespace InSeconds.UnitTests.Notifications;

public class PushPayloadTests
{
    [Theory]
    [InlineData(8, 6)]
    [InlineData(19, 5)]
    [InlineData(23, 1)]
    public void UnMessageNeSurvitJamaisAMinuitUtc(int hour, int expectedHours) =>
        Assert.Equal(TimeSpan.FromHours(expectedHours), PushPayload.TimeToLive(new DateOnly(2027, 1, 15), new DateTimeOffset(2027, 1, 15, hour, 0, 0, TimeSpan.Zero)));

    [Fact]
    public void ApresMinuitUtc_IlEstTropTard() =>
        Assert.True(PushPayload.TimeToLive(new DateOnly(2027, 1, 15), new DateTimeOffset(2027, 1, 16, 0, 0, 0, TimeSpan.Zero)) <= TimeSpan.Zero);

    [Fact]
    public void UnRemplacementSonneDeNouveau() =>
        Assert.Contains("\"renotify\":true", PushPayload.Of("t", "b", "/", "daily.reminder"), StringComparison.Ordinal);
}
