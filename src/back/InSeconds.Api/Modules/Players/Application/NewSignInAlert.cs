using InSeconds.Api.Infrastructure.Hosting;
using InSeconds.Api.Modules.Players.Domain;
using InSeconds.Api.Modules.Players.Email;
using InSeconds.Infrastructure.Email;
using Microsoft.Extensions.Options;
using Wolverine.Attributes;

namespace InSeconds.Api.Modules.Players.Application;

/// <summary>
/// Alerte d'une connexion à un compte existant, par l'outbox : envoyée seulement si la connexion est
/// enregistrée, et une panne de Brevo ne fait pas échouer la connexion. Le message ne porte pas
/// d'adresse : son handler lit celle du compte.
/// </summary>
[MessageIdentity("players.send-new-sign-in-alert")]
public sealed record SendNewSignInAlert(Guid PlayerId, string? DeviceLabel, DateTimeOffset SignedInAt);

public static class SendNewSignInAlertHandler
{
    public static async Task Handle(
        SendNewSignInAlert message,
        IPlayerStore store,
        IEmailComposer<NewSignInEmail> composer,
        IEmailSender sender,
        IOptions<AppOptions> app,
        CancellationToken ct)
    {
        // Compte effacé entre-temps : plus personne à prévenir.
        if (await store.FindAccountAsync(message.PlayerId, ct) is not { } account)
            return;

        var email = composer.Compose(new NewSignInEmail(
            message.SignedInAt, message.DeviceLabel, app.Value.Link("/account/profile")));
        await sender.SendAsync(account.Email, email.Subject, email.HtmlBody, ct);
    }
}
