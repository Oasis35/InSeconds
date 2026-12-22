namespace InSeconds.Infrastructure.Email;

/// <summary>Un email à envoyer.</summary>
/// <param name="ReplyTo">L'adresse à laquelle répondre, si ce n'est pas l'expéditeur ; jamais dans un journal, comme <paramref name="To"/>.</param>
/// <param name="Attachments">Les pièces jointes ; aucune par défaut.</param>
public sealed record EmailMessage(
    string To, string Subject, string HtmlBody, string? ReplyTo = null, IReadOnlyList<EmailAttachment>? Attachments = null);

/// <summary>Une pièce jointe. Brevo déduit le type du nom : son extension doit être l'une de celles qu'il accepte (<c>txt</c>, <c>csv</c>, <c>pdf</c>…).</summary>
public sealed record EmailAttachment(string Name, ReadOnlyMemory<byte> Content);

/// <summary>Envoi d'un email transactionnel. Brevo en prod, redirigé en staging, capturé en test.</summary>
public interface IEmailSender
{
    Task SendAsync(EmailMessage message, CancellationToken ct = default);
}

public static class EmailSenderExtensions
{
    /// <summary>Un email simple, sans adresse de réponse ni pièce jointe.</summary>
    public static Task SendAsync(this IEmailSender sender, string to, string subject, string htmlBody, CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(sender);
        return sender.SendAsync(new EmailMessage(to, subject, htmlBody), ct);
    }
}
