using InSeconds.Api.Modules.Players.Email;

namespace InSeconds.UnitTests.Players;

public class EmailChangedNoticeEmailComposerTests
{
    [Fact]
    public void Compose_DitLaNouvelleAdresse_Encodee_SansLienDAction()
    {
        var email = new EmailChangedNoticeEmailComposer().Compose(new EmailChangedNoticeEmail("<script>@example.com"));

        Assert.Equal(EmailChangedNoticeEmailComposer.Subject, email.Subject);
        Assert.Contains("&lt;script&gt;@example.com", email.HtmlBody, StringComparison.Ordinal);
        Assert.DoesNotContain("<script>", email.HtmlBody, StringComparison.Ordinal);
        Assert.DoesNotContain("{{", email.HtmlBody, StringComparison.Ordinal);
        Assert.DoesNotContain("token=", email.HtmlBody, StringComparison.Ordinal);
    }
}
