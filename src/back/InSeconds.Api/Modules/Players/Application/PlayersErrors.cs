using InSeconds.Api.Infrastructure.Errors;
using Microsoft.AspNetCore.Mvc;

namespace InSeconds.Api.Modules.Players.Application;

/// <summary>Codes d'erreur du module Players. Ne jamais renommer un code publié.</summary>
public static class PlayersErrorCodes
{
    public const string InvalidOrExpiredToken = "players.invalid_or_expired_token";
    public const string PseudoTaken = "players.pseudo_taken";
    public const string PseudoReserved = "players.pseudo_reserved";
    public const string EmailTaken = "players.email_taken";
    public const string SameEmail = "players.same_email";
    public const string GuestForbidden = "players.guest_forbidden";
    public const string NotAGuest = "players.not_a_guest";
    public const string PseudoMismatch = "players.pseudo_mismatch";
    public const string InvalidDate = "players.invalid_date";
    public const string UnknownPermission = "players.unknown_permission";
    public const string PermissionNotGrantable = "players.permission_not_grantable";
    public const string LastAdmin = "players.last_admin";
}

internal static class PlayersProblems
{
    public static ProblemDetails InvalidDate() =>
        ApiProblem.Of(StatusCodes.Status400BadRequest, PlayersErrorCodes.InvalidDate, "La date doit être au format aaaa-mm-jj.");

    public static ProblemDetails InvalidOrExpiredToken() =>
        ApiProblem.Of(StatusCodes.Status400BadRequest, PlayersErrorCodes.InvalidOrExpiredToken, "Lien invalide ou expiré.");

    public static ProblemDetails PseudoTaken() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, PlayersErrorCodes.PseudoTaken, "Ce pseudo est déjà pris.");

    /// <summary>Un pseudo qui prête à confusion (« Admin », « InSeconds »…) : on ne dit pas quel terme l'a fait refuser.</summary>
    public static ProblemDetails PseudoReserved() =>
        ApiProblem.Of(StatusCodes.Status400BadRequest, PlayersErrorCodes.PseudoReserved, "Ce pseudo est réservé. Choisis-en un autre.");

    public static ProblemDetails EmailTaken() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, PlayersErrorCodes.EmailTaken, "Cette adresse est déjà utilisée par un autre compte.");

    public static ProblemDetails SameEmail() =>
        ApiProblem.Of(StatusCodes.Status400BadRequest, PlayersErrorCodes.SameEmail, "C'est déjà ton adresse actuelle.");

    /// <summary>Réservé aux comptes : un invité n'a ni pseudo ni adresse.</summary>
    public static ProblemDetails GuestForbidden() =>
        ApiProblem.Of(StatusCodes.Status403Forbidden, PlayersErrorCodes.GuestForbidden, "Réservé aux comptes.");

    /// <summary>Réservé aux invités : un compte a son pseudo (profil).</summary>
    public static ProblemDetails NotAGuest() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, PlayersErrorCodes.NotAGuest, "Un compte change son pseudo dans son profil.");

    /// <summary>Suppression du compte : le pseudo retapé n'est pas le sien.</summary>
    public static ProblemDetails PseudoMismatch() =>
        ApiProblem.Of(StatusCodes.Status400BadRequest, PlayersErrorCodes.PseudoMismatch, "Ce n'est pas ton pseudo.");

    public static ProblemDetails UnknownPermission() =>
        ApiProblem.Of(StatusCodes.Status400BadRequest, PlayersErrorCodes.UnknownPermission, "Ce droit n'existe pas.");

    /// <summary>Un droit que l'écran ne donne pas (le retrait reste possible).</summary>
    public static ProblemDetails PermissionNotGrantable() =>
        ApiProblem.Of(StatusCodes.Status400BadRequest, PlayersErrorCodes.PermissionNotGrantable, "Ce droit ne se donne pas depuis l'écran.");

    /// <summary>Le dernier admin ne se retire pas, ni ne s'efface : il ne resterait plus personne pour administrer.</summary>
    public static ProblemDetails LastAdmin() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, PlayersErrorCodes.LastAdmin, "C'est le dernier admin : il en faut toujours un.");

    public static ProblemDetails DeviceNotFound() =>
        ApiProblem.Of(StatusCodes.Status404NotFound, ErrorCodes.NotFound, "Appareil introuvable.");

    public static ProblemDetails UntrustedOrigin() =>
        ApiProblem.Of(StatusCodes.Status403Forbidden, ErrorCodes.Forbidden, "Origine de la requête non reconnue.");
}

/// <summary>
/// Événements du parcours joueur du module, aux identifiants et aux messages stables :
/// les tableaux de bord Grafana les lisent. Jamais d'email ni de pseudo.
/// </summary>
internal static partial class PlayersLog
{
    /// <summary>Un droit donné (<c>PermissionGranted</c>) ou retiré à un compte par l'admin ; la clé du droit, jamais de pseudo ni d'email.</summary>
    [LoggerMessage(EventId = 1012, Level = LogLevel.Information, Message = "Droit {PermissionKey} donné à {PlayerId}")]
    public static partial void PermissionGranted(ILogger logger, Guid playerId, string permissionKey);

    [LoggerMessage(EventId = 1013, Level = LogLevel.Information, Message = "Droit {PermissionKey} retiré à {PlayerId}")]
    public static partial void PermissionRevoked(ILogger logger, Guid playerId, string permissionKey);

    [LoggerMessage(EventId = 1006, Level = LogLevel.Information,
        Message = "Connexion par magic link : {PlayerId} ({LinkOutcome})")]
    public static partial void SignedIn(ILogger logger, Guid playerId, string linkOutcome);

    /// <summary>Compte effacé (RGPD) : à la demande du joueur (<c>request</c>), par la purge des comptes inactifs (<c>inactive</c>) ou par la commande de secours (<c>command</c>).</summary>
    [LoggerMessage(EventId = 1008, Level = LogLevel.Information,
        Message = "Compte effacé : {PlayerId} ({ErasureReason}, {ErasedGames} partie(s), {ErasedDevices} appareil(s))")]
    public static partial void AccountErased(ILogger logger, Guid playerId, string erasureReason, int erasedGames, int erasedDevices);

    [LoggerMessage(EventId = 1009, Level = LogLevel.Error, Message = "Purge des joueurs : étape {PurgeStep} en échec")]
    public static partial void PurgeStepFailed(ILogger logger, Exception exception, string purgeStep);

    /// <summary>Pseudo remis à zéro par un admin (modération) : jamais l'ancien pseudo ni le nouveau, des identifiants seulement.</summary>
    [LoggerMessage(EventId = 1010, Level = LogLevel.Information, Message = "Pseudo de {PlayerId} remis à zéro par l'admin {AdminId}")]
    public static partial void PseudoReset(ILogger logger, Guid playerId, Guid adminId);
}
