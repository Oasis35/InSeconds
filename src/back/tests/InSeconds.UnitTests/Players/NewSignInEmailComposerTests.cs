using System.Net;
using InSeconds.Api.Modules.Players.Email;

namespace InSeconds.UnitTests.Players;

public class NewSignInEmailComposerTests
{
    private const string Profile = "https://inseconds.cc/account/profile";

    private static ComposedEmail Compose(string? device) =>
        new NewSignInEmailComposer().Compose(
            new NewSignInEmail(new DateTimeOffset(2026, 12, 24, 6, 41, 0, TimeSpan.Zero), device, Profile));

    [Fact]
    public void Compose_DitLAppareilEtLHeureDeParis()
    {
        var email = Compose("Chrome · Android");

        var text = WebUtility.HtmlDecode(email.HtmlBody);
        Assert.Equal(NewSignInEmailComposer.Subject, email.Subject);
        Assert.Contains("Chrome · Android", text, StringComparison.Ordinal);
        Assert.Contains("24 décembre 2026 à 07:41 (heure de Paris)", text, StringComparison.Ordinal);
        Assert.Contains(Profile, text, StringComparison.Ordinal);
        Assert.DoesNotContain("{{", email.HtmlBody, StringComparison.Ordinal);
    }

    [Fact]
    public void Compose_SansLibelle_ParleDUnAppareilNonReconnu() =>
        Assert.Contains("Appareil non reconnu", WebUtility.HtmlDecode(Compose(null).HtmlBody), StringComparison.Ordinal);
}
