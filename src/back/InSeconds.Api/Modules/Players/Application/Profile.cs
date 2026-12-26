using FluentValidation;
using InSeconds.Api.Infrastructure.Hosting;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Api.Modules.Players.Domain;
using InSeconds.Api.Modules.Players.Email;
using InSeconds.Infrastructure.Email;
using InSeconds.Infrastructure.RateLimiting;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Options;
using Wolverine.Attributes;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Players.Application;

public sealed record UpdatePseudo(string Pseudo);

public sealed record PseudoResponse(string Pseudo);

public sealed class UpdatePseudoValidator : AbstractValidator<UpdatePseudo>
{
    public UpdatePseudoValidator() =>
        RuleFor(x => x.Pseudo)
            .Matches(VerifyMagicLinkValidator.PseudoPattern)
            .WithMessage("Le pseudo doit faire 3 à 20 caractères (lettres, chiffres, espace, _, . ou -).");
}

/// <summary>Compte du joueur de la requête : <c>null</c> pour un invité (403 <c>players.guest_forbidden</c>).</summary>
internal static class CurrentAccount
{
    public static Task<Account?> LoadAsync(ICurrentPlayer current, IPlayerStore store, CancellationToken ct) =>
        current.PlayerId is { } playerId ? store.FindAccountAsync(playerId, ct) : Task.FromResult<Account?>(null);
}

public static class UpdatePseudoEndpoint
{
    public static Task<Account?> LoadAsync(ICurrentPlayer current, IPlayerStore store, CancellationToken ct) =>
        CurrentAccount.LoadAsync(current, store, ct);

    public static async Task<ProblemDetails> ValidateAsync(
        UpdatePseudo request, Account? account, IPlayerStore store, IReservedNames reservedNames, CancellationToken ct)
    {
        if (account is null)
            return PlayersProblems.GuestForbidden();
        if (reservedNames.IsReserved(request.Pseudo))
            return PlayersProblems.PseudoReserved();
        // Le sien, même avec une autre casse, n'est pas « pris ».
        return await store.IsPseudoTakenByAnotherAsync(request.Pseudo, account.PlayerId, ct)
            ? PlayersProblems.PseudoTaken()
            : WolverineContinue.NoProblems;
    }

    /// <summary><c>PUT /api/players/me/pseudo</c> : comptes seulement. Pseudo pris au même moment : 409 aussi.</summary>
    [Authorize]
    [WolverinePut("/api/players/me/pseudo", OperationId = "updatePseudo")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public static PseudoResponse Put(UpdatePseudo request, Account account)
    {
        account.Rename(request.Pseudo);
        return new PseudoResponse(account.Pseudo);
    }
}

public sealed record RequestEmailChange(string NewEmail);

public sealed class RequestEmailChangeValidator : AbstractValidator<RequestEmailChange>
{
    public RequestEmailChangeValidator() =>
        RuleFor(x => x.NewEmail).NotEmpty().EmailAddress().MaximumLength(256);
}

/// <summary>
/// Envoi de la confirmation d'un changement d'adresse, par l'outbox. Comme pour la connexion (S1), le
/// message ne porte pas le jeton : son handler le génère.
/// </summary>
[MessageIdentity("players.send-email-change-confirmation")]
public sealed record SendEmailChangeConfirmation(Guid PlayerId, string NewEmail);

public static class RequestEmailChangeEndpoint
{
    public static Task<Account?> LoadAsync(ICurrentPlayer current, IPlayerStore store, CancellationToken ct) =>
        CurrentAccount.LoadAsync(current, store, ct);

    /// <summary>
    /// Jamais de refus parce qu'une adresse est prise : la réponse serait un moyen de savoir qui est inscrit. L'unicité est vérifiée par le handler du
    /// message (aucun email ne part pour une adresse prise) et à la confirmation.
    /// </summary>
    public static ProblemDetails Validate(RequestEmailChange request, Account? account)
    {
        if (account is null)
            return PlayersProblems.GuestForbidden();

        var newEmail = RequestMagicLinkEndpoint.NormalizeEmail(request.NewEmail);
        return string.Equals(newEmail, account.Email, StringComparison.OrdinalIgnoreCase)
            ? PlayersProblems.SameEmail()
            : WolverineContinue.NoProblems;
    }

    /// <summary>
    /// <c>POST /api/players/me/email-change</c> : comptes seulement, 204 **que l'adresse soit libre ou prise** (aucun moyen de savoir qui est inscrit).
    /// Le lien part à la nouvelle adresse seulement, si elle est libre. Limité par joueur (S11), et un lien par minute.
    /// </summary>
    [Authorize]
    [WolverinePost("/api/players/me/email-change", OperationId = "requestEmailChange")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    [EnableRateLimiting(RateLimitPolicies.EmailChangeRequest)]
    [EmptyResponse]
    public static SendEmailChangeConfirmation Post(RequestEmailChange request, Account account) =>
        new(account.PlayerId, RequestMagicLinkEndpoint.NormalizeEmail(request.NewEmail));
}

public static class SendEmailChangeConfirmationHandler
{
    /// <summary>Génère le jeton, enregistre son hash et envoie l'email, dans la transaction du message.</summary>
    public static async Task Handle(
        SendEmailChangeConfirmation message,
        IPlayerStore store,
        IEmailComposer<ConfirmEmailChangeEmail> composer,
        IEmailSender sender,
        IOptions<AppOptions> app,
        TimeProvider time,
        CancellationToken ct)
    {
        // Adresse déjà prise par un autre compte : rien ne part et rien ne se voit (la réponse de la route est la même qu'une adresse libre).
        if (await store.FindAccountByEmailAsync(message.NewEmail, ct) is { } owner && owner.PlayerId != message.PlayerId)
            return;

        var now = time.GetUtcNow();
        if (await store.HasTokenIssuedForPlayerSinceAsync(AuthTokenPurpose.EmailChange, message.PlayerId, now - SendMagicLinkEmailHandler.Throttle, ct))
            return;

        var rawToken = AuthTokenSecret.Generate();
        store.Add(AuthToken.IssueEmailChange(message.PlayerId, message.NewEmail, AuthTokenSecret.Hash(rawToken), now));

        var email = composer.Compose(new ConfirmEmailChangeEmail(
            app.Value.Link($"/account/confirm-email?token={rawToken}"), message.NewEmail));
        await sender.SendAsync(message.NewEmail, email.Subject, email.HtmlBody, ct);
    }
}

public sealed record ConfirmEmailChange(string Token);

public sealed record EmailChangedResponse(string Email);

public sealed class ConfirmEmailChangeValidator : AbstractValidator<ConfirmEmailChange>
{
    public ConfirmEmailChangeValidator() => RuleFor(x => x.Token).NotEmpty().MaximumLength(100);
}

/// <summary>L'avis à l'ancienne adresse, par l'outbox : seule alerte si le changement vient de quelqu'un d'autre.</summary>
[MessageIdentity("players.send-email-changed-notice")]
public sealed record SendEmailChangedNotice(string OldEmail, string NewEmail);

public static class SendEmailChangedNoticeHandler
{
    public static Task Handle(
        SendEmailChangedNotice message, IEmailComposer<EmailChangedNoticeEmail> composer, IEmailSender sender, CancellationToken ct)
    {
        var email = composer.Compose(new EmailChangedNoticeEmail(message.NewEmail));
        return sender.SendAsync(message.OldEmail, email.Subject, email.HtmlBody, ct);
    }
}

/// <summary>Le jeton présenté, le compte qu'il concerne, et l'adresse convoitée déjà prise entre-temps.</summary>
public sealed record EmailChangeAttempt(AuthToken? Token, Account? Account, bool EmailTaken);

public static class ConfirmEmailChangeEndpoint
{
    public static async Task<EmailChangeAttempt> LoadAsync(ConfirmEmailChange request, IPlayerStore store, TimeProvider time, CancellationToken ct)
    {
        // Seulement un jeton de changement d'email : un jeton de connexion est refusé ici (S2).
        var token = await store.FindUsableTokenAsync(AuthTokenPurpose.EmailChange, AuthTokenSecret.Hash(request.Token), time.GetUtcNow(), ct);
        if (token is null)
            return new EmailChangeAttempt(null, null, false);

        var account = await store.FindAccountAsync(token.PlayerId!.Value, ct);
        var taken = await store.FindAccountByEmailAsync(token.NewEmail!, ct) is { } owner && owner.PlayerId != token.PlayerId;
        return new EmailChangeAttempt(token, account, taken);
    }

    public static ProblemDetails Validate(EmailChangeAttempt attempt) => attempt switch
    {
        { Token: null } or { Account: null } => PlayersProblems.InvalidOrExpiredToken(),
        // Prise entre la demande et la confirmation : jeton gardé, la demande reste ouverte.
        { EmailTaken: true } => PlayersProblems.EmailTaken(),
        _ => WolverineContinue.NoProblems,
    };

    /// <summary>
    /// <c>POST /api/players/email-change/confirm</c> : public, l'autorisation tient au jeton secret à usage
    /// unique (aucun cookie posé, d'où pas de contrôle d'origine). Bouton « Confirmer »
    /// explicite côté front (piège 21).
    /// </summary>
    [WolverinePost("/api/players/email-change/confirm", OperationId = "confirmEmailChange")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public static (EmailChangedResponse, SendEmailChangedNotice) Post(ConfirmEmailChange request, EmailChangeAttempt attempt, TimeProvider time)
    {
        attempt.Token!.Consume(time.GetUtcNow());
        var oldEmail = attempt.Account!.Email;
        attempt.Account.ChangeEmail(attempt.Token.NewEmail!);
        // L'ancienne adresse est prévenue : c'est la seule alerte si le changement vient de quelqu'un d'autre.
        return (new EmailChangedResponse(attempt.Account.Email), new SendEmailChangedNotice(oldEmail, attempt.Account.Email));
    }
}
