using FluentValidation;
using InSeconds.Api.Infrastructure.Time;
using InSeconds.Api.Modules.Daily.Domain;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Gameplay.Contracts;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Infrastructure.RateLimiting;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Daily.Application;

/// <summary>Le joueur prend l'indice du morceau en cours. Aucun niveau dans la requête : le serveur le déduit de l'écoute qu'il a vue (piège 35).</summary>
public sealed record RequestHint(int Position);

public sealed class RequestHintValidator : AbstractValidator<RequestHint>
{
    public RequestHintValidator() => RuleFor(x => x.Position).GreaterThan(0);
}

/// <summary>Un élément révélé : <c>Kind</c> vaut <c>decade</c> (valeur : le premier millésime), <c>artist_initials</c> ou <c>title_initials</c>.</summary>
public sealed record HintFactResponse(string Kind, string Value);

/// <summary>L'indice pris sur un morceau, et ce qui reste du stock du défi.</summary>
/// <param name="Level">Le niveau, figé à la prise (1 à 4).</param>
/// <param name="HintsRemaining">Les indices qu'il reste au joueur pour le reste du défi.</param>
public sealed record HintResponse(int Level, IReadOnlyList<HintFactResponse> Facts, int HintsRemaining)
{
    public static HintResponse Of(int level, TrackInfo track, int hintsRemaining) =>
        new(
            level,
            TrackHints.Reveal(level, new HintSubject(track.Artist, track.DisplayTitle, track.ReleaseYear))
                .Select(f => new HintFactResponse(KindName(f.Kind), f.Value))
                .ToList(),
            Math.Max(0, hintsRemaining));

    private static string KindName(HintKind kind) => kind switch
    {
        HintKind.Decade => "decade",
        HintKind.ArtistInitials => "artist_initials",
        _ => "title_initials",
    };
}

/// <summary>La partie et le morceau dont le joueur demande l'indice (le morceau pour en tirer le contenu, jamais envoyé avant le clic, piège 31).</summary>
public sealed record HintAttempt(PlayableSession Loaded, TrackInfo? Track);

public static class RequestHintEndpoint
{
    public static async Task<HintAttempt?> LoadAsync(
        int id, RequestHint request, ICurrentPlayer current, IDailyStore store, ITrackDirectory directory, CancellationToken ct)
    {
        var loaded = await SessionAccess.LoadAsync(id, current, store, ct);
        if (loaded is null)
            return null;

        var track = loaded.TrackAt(request.Position);
        var info = track is null ? null : (await directory.GetAsync([track.TrackId], ct)).GetValueOrDefault(track.TrackId);
        return new HintAttempt(loaded, info);
    }

    /// <summary>
    /// Refus : un autre morceau que le morceau en cours (piège 35), une écoute sous le premier seuil (409 <c>daily.hint_locked</c>), ou tous les
    /// indices du défi pris (409 <c>daily.hint_limit_reached</c>). Un indice déjà pris sur ce morceau n'est jamais refusé : il est rendu tel quel.
    /// </summary>
    public static ProblemDetails Validate(RequestHint request, HintAttempt? attempt, DailyRules rules, IGameCalendar calendar)
    {
        var problem = SessionAccess.Check(attempt?.Loaded, request.Position, calendar.Today);
        if (!ReferenceEquals(problem, WolverineContinue.NoProblems))
            return problem;
        if (attempt!.Track is null)
            return DailyProblems.TrackNotFound();

        var session = attempt.Loaded.Session;
        if (session.HintLevelOfCurrentTrack > 0)
            return WolverineContinue.NoProblems;
        if (rules.HintLevelAt(session.RoundOfCurrentTrack().ListenedSeconds) == 0)
            return DailyProblems.HintLocked();
        return session.CanTakeHint(rules.HintsPerChallenge) ? WolverineContinue.NoProblems : DailyProblems.HintLimitReached();
    }

    /// <summary>
    /// <c>POST /api/daily/sessions/{id}/hints</c> : prend l'indice du morceau en cours. Le niveau est celui que l'écoute vue par le serveur ouvre, et il est
    /// **figé** : prolonger l'écoute ensuite ne l'enrichit pas, et rappeler la route rend le même indice sans entamer le stock. Le plafond est celui du défi
    /// entier (<c>Daily:HintsPerChallenge</c>). Aucun point en moins : le coût est la rareté.
    /// </summary>
    [Authorize]
    [WolverinePost("/api/daily/sessions/{id}/hints", OperationId = "requestHint")]
    [EnableRateLimiting(RateLimitPolicies.DailyAnswer)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public static HintResponse Post(
        RequestHint request, HintAttempt attempt, DailyRules rules, DailyMetrics metrics, ILogger<HintResponse> logger)
    {
        var session = attempt.Loaded.Session;
        if (session.HintLevelOfCurrentTrack == 0)
        {
            var level = rules.HintLevelAt(session.RoundOfCurrentTrack().ListenedSeconds);
            session.TakeHint(level, rules.HintsPerChallenge);
            DailyLog.HintTaken(logger, level, session.PlayerId, session.Id, request.Position);
            metrics.HintTaken(level);
        }

        return HintResponse.Of(session.HintLevelOfCurrentTrack, attempt.Track!, rules.HintsPerChallenge - session.HintsUsed);
    }
}
