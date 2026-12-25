using InSeconds.Api.Modules.Notifications.Domain;

namespace InSeconds.UnitTests.Notifications;

public class PushEndpointTests
{
    [Theory]
    [InlineData("https://fcm.googleapis.com/fcm/send/abc")]
    [InlineData("https://updates.push.services.mozilla.com/wpush/v2/abc")]
    [InlineData("https://web.push.apple.com/abc")]
    [InlineData("https://db5p.notify.windows.com/w/?token=abc")]
    public void LesServicesDeNotifications_SontAcceptes(string endpoint) => Assert.True(PushEndpoint.IsAllowed(endpoint));

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("http://fcm.googleapis.com/x")]
    [InlineData("https://localhost/x")]
    [InlineData("https://127.0.0.1/x")]
    [InlineData("https://example.com/x")]
    [InlineData("https://fcm.googleapis.com.example.com/x")]
    [InlineData("https://fcm.googleapis.com:8443/x")]
    [InlineData("https://user@fcm.googleapis.com/x")]
    [InlineData("https://notify.windows.com.evil.test/x")]
    public void ToutLeReste_EstRefuse(string? endpoint) => Assert.False(PushEndpoint.IsAllowed(endpoint));
}
