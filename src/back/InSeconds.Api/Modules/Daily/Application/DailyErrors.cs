using InSeconds.Api.Infrastructure.Errors;
using InSeconds.Api.Modules.Daily.Domain;
using InSeconds.Api.Modules.Gameplay.Contracts;
using Microsoft.AspNetCore.Mvc;

namespace InSeconds.Api.Modules.Daily.Application;

/// <summary>Problèmes du défi du jour, en <c>ProblemDetails</c> avec leur code. Les codes sont dans <see cref="DailyErrorCodes"/>.</summary>
internal static class DailyProblems
{
    /// <summary>Pas de défi aujourd'hui : le pool ne suffit pas (503).</summary>
    public static ProblemDetails NoChallenge() =>
        ApiProblem.Of(StatusCodes.Status503ServiceUnavailable, DailyErrorCodes.NoChallenge, "Aucun défi disponible pour aujourd'hui.");

    /// <summary>Un recalcul de toutes les photos figées tourne déjà (admin).</summary>
    public static ProblemDetails RecomputeInProgress() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, DailyAdminErrorCodes.RecomputeInProgress, "Un recalcul des statistiques figées est déjà en cours.");

    public static ProblemDetails ChallengeMissing() =>
        ApiProblem.Of(StatusCodes.Status404NotFound, DailyErrorCodes.ChallengeMissing, "Il n'y a pas de défi aujourd'hui.");

    public static ProblemDetails ChallengeExists() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, DailyErrorCodes.ChallengeExists, "Le défi du jour existe déjà.");

    public static ProblemDetails PoolInsufficient() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, DailyErrorCodes.PoolInsufficient, "Pas assez de morceaux jouables hors cooldown pour ce tirage.");

    public static ProblemDetails RepairTrackPlayed() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, DailyErrorCodes.RepairTrackPlayed, "Des joueurs ont déjà ce morceau.");

    public static ProblemDetails RepairSessionsInProgress() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, DailyErrorCodes.RepairSessionsInProgress, "Des parties sont en cours sur ce défi.");

    public static ProblemDetails ForcedTracksTooMany(int max) =>
        ApiProblem.Of(StatusCodes.Status400BadRequest, DailyErrorCodes.ForcedTracksTooMany, $"Un défi compte {max} morceaux : pas plus d'imposés.");

    public static ProblemDetails ForcedTrackUnavailable() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, DailyErrorCodes.ForcedTrackUnavailable, "Un des morceaux n'est pas tirable demain (cooldown, désactivé ou sans extrait).");

    public static ProblemDetails ForcedTracksClosed() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, DailyErrorCodes.ForcedTracksClosed, "Le défi de demain est déjà tiré.");

    public static ProblemDetails RepairSessionsStarted() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, DailyErrorCodes.RepairSessionsStarted, "Des parties ont déjà commencé sur ce défi.");

    /// <summary>Un réglage que l'admin n'a pas le droit de modifier (ou qui n'existe pas).</summary>
    public static ProblemDetails SettingUnknown(string key) =>
        ApiProblem.Of(StatusCodes.Status404NotFound, DailyAdminErrorCodes.SettingUnknown, $"Réglage inconnu : {key}.");

    public static ProblemDetails SettingInvalid(string title) =>
        ApiProblem.Of(StatusCodes.Status400BadRequest, DailyAdminErrorCodes.SettingInvalid, title);

    public static ProblemDetails AlreadyPlayed() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, DailyErrorCodes.AlreadyPlayed, "Tu as déjà joué le défi du jour.");

    public static ProblemDetails Abandoned() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, DailyErrorCodes.Abandoned, "Tu as abandonné le défi du jour.");

    /// <summary>Une partie qui n'est plus en cours : terminée, ou abandonnée (par le bouton ou par l'expiration).</summary>
    public static ProblemDetails NotPending(SessionStatus status) =>
        status == SessionStatus.Completed ? AlreadyPlayed() : Abandoned();

    /// <summary>La partie d'un autre joueur répond comme une partie inconnue : rien n'en est révélé.</summary>
    public static ProblemDetails SessionNotFound() =>
        ApiProblem.Of(StatusCodes.Status404NotFound, DailyErrorCodes.SessionNotFound, "Partie introuvable.");

    public static ProblemDetails TrackNotFound() =>
        ApiProblem.Of(StatusCodes.Status404NotFound, DailyErrorCodes.TrackNotFound, "Morceau introuvable dans ce défi.");

    public static ProblemDetails AlreadyAnswered() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, DailyErrorCodes.AlreadyAnswered, "Ce morceau a déjà reçu sa réponse.");

    /// <summary>Piège 35 : le morceau en cours n'a pas reçu sa réponse, on ne passe pas à un autre.</summary>
    public static ProblemDetails TrackLockNotReleased() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, DailyErrorCodes.TrackLockNotReleased, "Le morceau en cours n'a pas encore reçu sa réponse.");

    public static ProblemDetails ListenedBelowMinimum() =>
        ApiProblem.Of(StatusCodes.Status400BadRequest, DailyErrorCodes.ListenedBelowMinimum, "La durée annoncée est inférieure à la durée réellement écoutée sur ce morceau.");

    public static ProblemDetails HintLocked() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, DailyErrorCodes.HintLocked, "Pas encore d'indice à cette durée d'écoute.");

    public static ProblemDetails HintLimitReached() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, DailyErrorCodes.HintLimitReached, "Tous les indices de ce défi sont pris.");

    /// <summary>Pourquoi on ne peut pas agir sur ce morceau maintenant, ou rien si c'est le morceau en cours.</summary>
    public static ProblemDetails? ForTurn(TrackTurn turn) => turn switch
    {
        TrackTurn.Current => null,
        TrackTurn.AlreadyAnswered => AlreadyAnswered(),
        TrackTurn.NotYet => TrackLockNotReleased(),
        _ => TrackNotFound(),
    };
}

internal static partial class DailyLog
{
    [LoggerMessage(EventId = 1306, Level = LogLevel.Information,
        Message = "Réglage {SettingKey} changé de {OldValue} à {NewValue} par l'admin {PlayerId}")]
    public static partial void GameSettingChanged(ILogger logger, string settingKey, int oldValue, int newValue, Guid? playerId);

    [LoggerMessage(EventId = 1317, Level = LogLevel.Information,
        Message = "Indice niveau {HintLevel} pris par {PlayerId} (partie {SessionId}, morceau n°{TrackPosition})")]
    public static partial void HintTaken(ILogger logger, int hintLevel, Guid playerId, int sessionId, int trackPosition);

    [LoggerMessage(EventId = 1000, Level = LogLevel.Information,
        Message = "Partie {SessionId} démarrée par {PlayerId} (défi {DailyChallengeId})")]
    public static partial void SessionStarted(ILogger logger, int sessionId, Guid playerId, int dailyChallengeId);

    [LoggerMessage(EventId = 1001, Level = LogLevel.Information,
        Message = "Partie {SessionId} reprise par {PlayerId} ({AnsweredCount} réponse(s) déjà données)")]
    public static partial void SessionResumed(ILogger logger, int sessionId, Guid playerId, int answeredCount);

    // Jamais la réponse saisie : seulement le résultat, plus le morceau attendu (donnée publique du défi) pour lire les stats par morceau.
    // Texte figé (#314) : les tableaux Grafana (Jeu, « Par morceau ») le lisent par expression régulière,
    // « morceau {id}) : palier … » puis « - morceau n°{position} : {artiste} / {titre} ». {TrackId} est le morceau du catalogue.
    // Figé par DailyLogTests.
    [LoggerMessage(EventId = 1002, Level = LogLevel.Information,
        Message = "Réponse de {PlayerId} (partie {SessionId}, morceau {TrackId}) : palier {ListenedSeconds}s, artiste {ArtistCorrect}, titre {TitleCorrect}, score {Score} - morceau n°{TrackPosition} : {TrackArtist} / {TrackTitle}")]
    public static partial void AnswerSubmitted(
        ILogger logger, Guid playerId, int sessionId, int trackId, decimal listenedSeconds, bool artistCorrect, bool titleCorrect,
        int score, int trackPosition, string trackArtist, string trackTitle);

    [LoggerMessage(EventId = 1003, Level = LogLevel.Information,
        Message = "Partie {SessionId} terminée par {PlayerId} : score {TotalScore}")]
    public static partial void SessionCompleted(ILogger logger, int sessionId, Guid playerId, int totalScore);

    [LoggerMessage(EventId = 1005, Level = LogLevel.Information,
        Message = "Partie {SessionId} abandonnée par {PlayerId}")]
    public static partial void SessionAbandoned(ILogger logger, int sessionId, Guid playerId);

    [LoggerMessage(EventId = 1304, Level = LogLevel.Warning,
        Message = "Aucun défi pour le {Day} au démarrage d'une partie : génération à la volée.")]
    public static partial void GeneratingOnTheFly(ILogger logger, DateOnly day);

    [LoggerMessage(EventId = 1305, Level = LogLevel.Information,
        Message = "Recalcul de toutes les statistiques figées : {Recomputed} jour(s) refait(s), {Failed} en échec.")]
    public static partial void AllDayStatsRecomputed(ILogger logger, int recomputed, int failed);

    [LoggerMessage(EventId = 1307, Level = LogLevel.Information, Message = "Statistiques du {Day} figées.")]
    public static partial void DayClosed(ILogger logger, DateOnly day);

    [LoggerMessage(EventId = 1308, Level = LogLevel.Error, Message = "Impossible de figer les statistiques du {Day}.")]
    public static partial void CloseDayFailed(ILogger logger, Exception exception, string day);

    [LoggerMessage(EventId = 1309, Level = LogLevel.Information, Message = "{Count} partie(s) en cours d'un défi d'avant le {Before} expirée(s).")]
    public static partial void StaleSessionsExpired(ILogger logger, int count, DateOnly before);

    [LoggerMessage(EventId = 1310, Level = LogLevel.Error, Message = "Impossible d'expirer les parties en cours des défis passés.")]
    public static partial void ExpireStaleSessionsFailed(ILogger logger, Exception exception);

    [LoggerMessage(EventId = 1316, Level = LogLevel.Information, Message = "Morceaux imposés au défi du {Day} par l'admin : {Count}.")]
    public static partial void ForcedTracksSet(ILogger logger, DateOnly day, int count);

    [LoggerMessage(EventId = 1312, Level = LogLevel.Information, Message = "Défi du jour généré par l'admin : {TrackCount} morceaux.")]
    public static partial void TodayChallengeGeneratedByAdmin(ILogger logger, int trackCount);

    [LoggerMessage(EventId = 1313, Level = LogLevel.Information, Message = "Morceau n°{Position} du défi du jour remplacé par l'admin.")]
    public static partial void TodayTrackReplacedByAdmin(ILogger logger, int position);

    [LoggerMessage(EventId = 1314, Level = LogLevel.Information, Message = "Défi du jour refait par l'admin : {TrackCount} morceaux.")]
    public static partial void TodayChallengeRegeneratedByAdmin(ILogger logger, int trackCount);

    [LoggerMessage(EventId = 1311, Level = LogLevel.Error,
        Message = "Daily:RetryScorePercent vaut {Configured}, hors de 0 à 100 : la valeur par défaut est utilisée.")]
    public static partial void InvalidRetryScorePercent(ILogger logger, int configured);
}
