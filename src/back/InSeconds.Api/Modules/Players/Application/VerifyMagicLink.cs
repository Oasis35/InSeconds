using FluentValidation;
using InSeconds.Api.Modules.Players.Auth;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Api.Modules.Players.Domain;
using Microsoft.AspNetCore.Mvc;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Players.Application;

/// <param name="Pseudo">Seulement pour créer un compte, à la seconde étape (<see cref="VerifyMagicLinkResponse.NeedsPseudo"/>).</param>
public sealed record VerifyMagicLink(string Token, string? Pseudo);

/// <param name="NeedsPseudo">
/// Pas encore de compte pour cette adresse : renvoyer le même jeton avec un pseudo. Le jeton n'est pas
/// consommé.
/// </param>
/// <param name="Email">
/// L'adresse du lien, seulement quand il faut créer le compte : le front l'affiche (« aucun compte
/// n'existe pour … ») pour qu'une faute de frappe se voie. Pas une énumération : seul le détenteur du
/// jeton, donc de la boîte mail, la reçoit.
/// </param>
public sealed record VerifyMagicLinkResponse(bool NeedsPseudo, string? Email = null);

public sealed class VerifyMagicLinkValidator : AbstractValidator<VerifyMagicLink>
{
    /// <summary>Liste de caractères permis plutôt que mots interdits : 3 à 20 caractères.</summary>
    public const string PseudoPattern = $"^{PseudoRules.AllowedCharacter}{{3,20}}$";

    public VerifyMagicLinkValidator()
    {
        RuleFor(x => x.Token).NotEmpty().MaximumLength(100);
        RuleFor(x => x.Pseudo)
            .Matches(PseudoPattern)
            .When(x => x.Pseudo is not null)
            .WithMessage("Le pseudo doit faire 3 à 20 caractères (lettres, chiffres, espace, _, . ou -).");
    }
}

/// <summary>Le jeton présenté, encore utilisable, et ce que la connexion fera.</summary>
public sealed record MagicLinkAttempt(AuthToken? Token, AccountSignInPlan? Plan);

/// <summary>
/// <c>POST /api/players/auth/magic-link/verify</c>. Seul ce <c>POST</c>, déclenché par le bouton
/// « Confirmer » du front, consomme le jeton : un scanner qui ouvre le lien de l'email ne le grille pas
/// (piège 21). Origine vérifiée d'abord (piège 22). Le jeton n'est consommé qu'une fois la connexion
/// faite : pas sur l'étape du pseudo, ni sur un pseudo déjà pris. Une connexion à un compte existant
/// déclenche une alerte par email (<see cref="SendNewSignInAlert"/>).
/// </summary>
public static class VerifyMagicLinkEndpoint
{
    public static ProblemDetails Before(HttpContext context, TrustedOrigins origins) =>
        origins.IsTrusted(context.Request) ? WolverineContinue.NoProblems : PlayersProblems.UntrustedOrigin();

    public static async Task<MagicLinkAttempt> LoadAsync(
        VerifyMagicLink request, IPlayerStore store, AccountSignIn accountSignIn, TimeProvider time, CancellationToken ct)
    {
        // Seulement un jeton de connexion : un jeton de changement d'email est refusé ici (S2).
        var token = await store.FindUsableTokenAsync(
            AuthTokenPurpose.Login, AuthTokenSecret.Hash(request.Token), time.GetUtcNow(), ct);
        return token is null
            ? new MagicLinkAttempt(null, null)
            : new MagicLinkAttempt(token, await accountSignIn.PrepareAsync(token.Email!, request.Pseudo, ct));
    }

    public static ProblemDetails Validate(VerifyMagicLink request, MagicLinkAttempt attempt, IReservedNames reservedNames) => attempt switch
    {
        { Token: null } => PlayersProblems.InvalidOrExpiredToken(),
        { Plan.ExistingAccount: null } when reservedNames.IsReserved(request.Pseudo) => PlayersProblems.PseudoReserved(),
        { Plan.PseudoTaken: true } => PlayersProblems.PseudoTaken(),
        _ => WolverineContinue.NoProblems,
    };

    [WolverinePost("/api/players/auth/magic-link/verify", OperationId = "verifyMagicLink")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public static async Task<(VerifyMagicLinkResponse, SendNewSignInAlert?)> Post(
        VerifyMagicLink request,
        MagicLinkAttempt attempt,
        AccountSignIn accountSignIn,
        TimeProvider time,
        PlayersMetrics metrics,
        ILogger<VerifyMagicLink> logger,
        CancellationToken ct)
    {
        var plan = attempt.Plan!;
        if (plan.NeedsPseudo)
            return (new VerifyMagicLinkResponse(NeedsPseudo: true, Email: plan.Email), null);

        var now = time.GetUtcNow();
        attempt.Token!.Consume(now);
        var result = await accountSignIn.ExecuteAsync(plan, ct);
        PlayersLog.SignedIn(logger, result.PlayerId, result.Outcome);
        metrics.SignedIn(result.Outcome);
        // Alerte pour un compte qui existait déjà ; rien à signaler à la création.
        var alert = plan.ExistingAccount is null ? null : new SendNewSignInAlert(result.PlayerId, result.DeviceLabel, now);
        return (new VerifyMagicLinkResponse(NeedsPseudo: false), alert);
    }
}
