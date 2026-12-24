using System.Net;

namespace InSeconds.Api.Modules.Players.Email;

/// <param name="NewEmail">La nouvelle adresse du compte.</param>
public sealed record EmailChangedNoticeEmail(string NewEmail);

/// <summary>L'avis envoyé à l'ancienne adresse après un changement, sujet et gabarit (<c>email-changed.html</c>). Aucun lien à cliquer.</summary>
public sealed class EmailChangedNoticeEmailComposer : IEmailComposer<EmailChangedNoticeEmail>
{
    public const string Subject = "L'adresse de ton compte IN//SECONDS a changé";

    public ComposedEmail Compose(EmailChangedNoticeEmail model) =>
        new(Subject, EmailTemplateRenderer.Render(
            "email-changed",
            new Dictionary<string, string> { ["NEW_EMAIL"] = WebUtility.HtmlEncode(model.NewEmail) }));
}
