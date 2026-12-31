using InSeconds.Api.Infrastructure.Errors;
using InSeconds.Api.Modules.Live.Domain;
using Microsoft.AspNetCore.Mvc;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Live.Application;

/// <summary>Codes d'erreur du live, stables : le front les traduit (<c>ERROR_MESSAGE_KEYS</c>).</summary>
public static class LiveErrorCodes
{
    /// <summary>Le mode est fermé (<c>Live:Enabled</c>).</summary>
    public const string Closed = "live.closed";

    /// <summary>Le mode est en test : il faut le droit testeur.</summary>
    public const string NotAllowed = "live.not_allowed";

    /// <summary>Le joueur n'est pas à bord, ou ce morceau n'est pas celui qu'il joue.</summary>
    public const string NotPlaying = "live.not_playing";

    /// <summary>Le temps de ce morceau est écoulé.</summary>
    public const string TrackOver = "live.track_over";

    public const string AlreadyAnswered = "live.already_answered";

    /// <summary>Le palier annoncé est sous ce que le serveur a vu écouter (piège 35).</summary>
    public const string ListenedBelowMinimum = "live.listened_duration_below_verified_minimum";

    /// <summary>L'écoute vue par le serveur n'ouvre encore aucun indice (piège 55).</summary>
    public const string HintLocked = "live.hint_locked";

    /// <summary>Tous les indices de la partie sont pris.</summary>
    public const string HintLimitReached = "live.hint_limit_reached";
}

/// <summary>Problèmes du live, en <c>ProblemDetails</c> avec leur code.</summary>
internal static class LiveProblems
{
    /// <summary>Le refus de cette demande, ou « rien à signaler ».</summary>
    public static ProblemDetails For(LiveTurn turn) => turn switch
    {
        { Access: LiveAccess.Closed } => ApiProblem.Of(StatusCodes.Status404NotFound, LiveErrorCodes.Closed, "Le live est fermé."),
        { Access: LiveAccess.NotAllowed } => ApiProblem.Of(StatusCodes.Status403Forbidden, LiveErrorCodes.NotAllowed, "Le live est réservé aux testeurs."),
        { Refusal: LiveRefusal.NotPlaying } => Conflict(LiveErrorCodes.NotPlaying, "Tu ne joues pas ce morceau."),
        { Refusal: LiveRefusal.TrackOver } => Conflict(LiveErrorCodes.TrackOver, "Le temps est écoulé pour ce morceau."),
        { Refusal: LiveRefusal.AlreadyAnswered } => Conflict(LiveErrorCodes.AlreadyAnswered, "Tu as déjà répondu à ce morceau."),
        { Refusal: LiveRefusal.BelowFloor } => ApiProblem.Of(
            StatusCodes.Status400BadRequest, LiveErrorCodes.ListenedBelowMinimum, "La durée annoncée est inférieure à celle déjà écoutée."),
        { Refusal: LiveRefusal.HintLocked } => Conflict(LiveErrorCodes.HintLocked, "Écoute un peu plus pour avoir un indice."),
        { Refusal: LiveRefusal.HintLimitReached } => Conflict(LiveErrorCodes.HintLimitReached, "Tu as pris tous les indices de la partie."),
        _ => WolverineContinue.NoProblems,
    };

    private static ProblemDetails Conflict(string code, string title) => ApiProblem.Of(StatusCodes.Status409Conflict, code, title);
}

/// <summary>Journaux du live : des nombres et l'identifiant interne du morceau, jamais un joueur, un pseudo, une saisie ni l'adresse d'un extrait.</summary>
internal static partial class LiveLog
{
    [LoggerMessage(EventId = 1700, Level = LogLevel.Information, Message = "Live : morceau {TrackId} parti avec {Players} joueurs (arrêt {StopNumber})")]
    public static partial void StopStarted(ILogger logger, int trackId, int players, int stopNumber);

    [LoggerMessage(EventId = 1701, Level = LogLevel.Warning, Message = "Live : aucun morceau préparé après {Attempts} essais, le train attend")]
    public static partial void PreparationFailed(ILogger logger, int attempts);

    [LoggerMessage(EventId = 1702, Level = LogLevel.Warning, Message = "Live : préparation du morceau abandonnée (trop longue, ou arrêt de l'API)")]
    public static partial void PreparationTimedOut(ILogger logger);

    [LoggerMessage(EventId = 1703, Level = LogLevel.Error, Message = "Live : la préparation du morceau a échoué, le train réessaiera")]
    public static partial void PreparationCrashed(ILogger logger, Exception exception);

    [LoggerMessage(EventId = 1704, Level = LogLevel.Warning, Message = "Live : envoi en direct en échec, les téléphones relisent l'état")]
    public static partial void PushFailed(ILogger logger, Exception exception);

    [LoggerMessage(EventId = 1705, Level = LogLevel.Warning, Message = "Live : lecture des amis de groupe en échec, la dernière connue reste")]
    public static partial void FriendsUnavailable(ILogger logger, Exception exception);

    [LoggerMessage(EventId = 1706, Level = LogLevel.Error, Message = "Live : résultat d'un morceau pas gardé")]
    public static partial void ResultNotSaved(ILogger logger, Exception exception);
}
