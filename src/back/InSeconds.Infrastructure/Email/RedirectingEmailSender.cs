using System.Net;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace InSeconds.Infrastructure.Email;

public sealed class EmailRedirectOptions
{
    public const string Section = "EmailRedirect";

    /// <summary>Adresse qui reçoit tous les emails à la place du destinataire prévu. Vide = pas de redirection.</summary>
    public string To { get; set; } = "";

    /// <summary>Libellé du bandeau, ex. « DEV ».</summary>
    public string Label { get; set; } = "DEV";

    /// <summary>
    /// Destinataires pour lesquels un email part (vers <see cref="To"/>), séparés par des virgules ; <see cref="To"/> l'est toujours.
    /// Pour toute autre adresse, rien n'est envoyé. Comparaison exacte à la casse près : une variante « +x » d'une adresse se liste à part.
    /// </summary>
    public string AllowedRecipients { get; set; } = "";

    public bool Allows(string recipient) =>
        AllowedRecipients.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries)
            .Append(To.Trim())
            .Contains(recipient.Trim(), StringComparer.OrdinalIgnoreCase);

    public bool Enabled => !string.IsNullOrWhiteSpace(To);
}

/// <summary>
/// Staging : envoie chaque email à <see cref="EmailRedirectOptions.To"/>, avec en tête un bandeau qui
/// rappelle l'environnement et le destinataire d'origine. La base du staging est une copie de la
/// prod : un vrai joueur ne doit jamais recevoir un email du staging. L'objet reste inchangé (Gmail
/// regroupe les mails d'objet proche et afficherait un préfixe « [DEV] » sur ceux de la prod).
/// Seuls les destinataires autorisés (<see cref="EmailRedirectOptions.AllowedRecipients"/>) donnent un envoi : l'API du staging est
/// publique, n'importe qui pourrait sinon remplir la boîte de redirection et vider le quota de Brevo.
/// </summary>
public sealed partial class RedirectingEmailSender(
    IEmailSender inner, IOptions<EmailRedirectOptions> options, ILogger<RedirectingEmailSender> logger) : IEmailSender
{
    /// <summary>L'adresse de réponse est retirée (le bandeau la rappelle) : « Répondre » depuis le mail reçu écrirait à un vrai joueur. Les pièces jointes suivent.</summary>
    public Task SendAsync(EmailMessage message, CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(message);
        var redirect = options.Value;
        if (!redirect.Allows(message.To))
        {
            EmailLog.EmailNotAllowed(logger, message.Subject);
            return Task.CompletedTask;
        }

        return inner.SendAsync(
            message with { To = redirect.To, ReplyTo = null, HtmlBody = InsertBanner(message.HtmlBody, BuildBanner(redirect.Label, message.To, message.ReplyTo)) }, ct);
    }

    internal static string BuildBanner(string label, string originalTo, string? originalReplyTo = null)
    {
        var reply = originalReplyTo is null ? "" : $" Réponse prévue vers : {WebUtility.HtmlEncode(originalReplyTo)}";
        return $"""<div style="background:#f59e0b;color:#1a1a1a;font-family:Arial,sans-serif;font-size:14px;padding:12px 16px;text-align:center;"><strong>{WebUtility.HtmlEncode(label)}</strong> - environnement de développement. Destinataire d'origine : {WebUtility.HtmlEncode(originalTo)}{reply}</div>""";
    }

    /// <summary>Juste après la balise <c>&lt;body&gt;</c> quand il y en a une, sinon en tête.</summary>
    internal static string InsertBanner(string htmlBody, string banner)
    {
        var match = BodyOpenTag().Match(htmlBody);
        return match.Success ? htmlBody.Insert(match.Index + match.Length, banner) : banner + htmlBody;
    }

    [GeneratedRegex(@"<body\b[^>]*>", RegexOptions.IgnoreCase)]
    private static partial Regex BodyOpenTag();
}
