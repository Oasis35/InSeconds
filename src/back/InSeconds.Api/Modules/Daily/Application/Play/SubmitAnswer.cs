using FluentValidation;
using InSeconds.Api.Infrastructure.Time;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Daily.Domain;
using InSeconds.Api.Modules.Gameplay.Contracts;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Infrastructure.RateLimiting;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Daily.Application;

/// <summary>
/// La réponse du joueur au morceau en cours. <paramref name="ListenedSeconds"/> est le palier **annoncé** (0 pour un morceau sans extrait que le
/// joueur passe) : le serveur le compare à ce qu'il a vu écouter, il ne le croit pas.
/// </summary>
/// <param name="KeepFound">
/// À la seconde tentative : le joueur garde ce que la première avait trouvé, à son palier, sans retenter (<paramref name="ListenedSeconds"/>,
/// <paramref name="Artist"/> et <paramref name="Title"/> sont ignorés : le serveur ne croit que ce qu'il a noté).
/// </param>
public sealed record SubmitAnswer(int Position, decimal ListenedSeconds, bool WasExtended, string? Artist, string? Title, bool KeepFound = false);

public sealed class SubmitAnswerValidator : AbstractValidator<SubmitAnswer>
{
    public SubmitAnswerValidator(DailyRules rules)
    {
        RuleFor(x => x.Position).GreaterThan(0);
        RuleFor(x => x.ListenedSeconds)
            .Must(seconds => seconds == 0 || rules.IsAllowedDuration(seconds))
            .WithMessage("La durée doit être 0 ou l'un des paliers autorisés.");
        RuleFor(x => x.Artist).MaximumLength(200);
        RuleFor(x => x.Title).MaximumLength(300);
    }
}

/// <summary>
/// Ce que la réponse révèle une fois donnée : la correction, les points, le morceau (nom et lien Deezer, jamais envoyés avant), et ce qu'en ont fait les autres.
/// </summary>
/// <param name="Completed">C'était le dernier morceau : la partie est terminée, la série et les gels sont à jour.</param>
/// <param name="NextPreviewUrl">
/// L'extrait du morceau suivant, donné ici et pas avant (piège 31 sur la même ligne : une adresse mène à l'extrait entier). <c>null</c> : c'était le
/// dernier morceau, une seconde tentative, ou Deezer n'a pas répondu (le front la redemande à la reprise de la partie) ; vide : Deezer n'a pas
/// d'extrait pour lui, le joueur passera le morceau.
/// </param>
/// <param name="Retry">
/// La réponse n'est pas complète et le joueur a droit à **une** seconde tentative, définitive : rien n'est enregistré ni révélé. Seuls
/// <c>ArtistCorrect</c> et <c>TitleCorrect</c> disent ce qui est trouvé (pour que le joueur ne change pas ce qui était juste, piège 51) ; tous les
/// autres champs sont neutres (ni score, ni nom de morceau ni pochette, piège 31).
/// </param>
public sealed record SubmitAnswerResponse(
    bool ArtistCorrect,
    bool TitleCorrect,
    int Score,
    string CorrectArtist,
    string CorrectTitle,
    long DeezerTrackId,
    string? CoverUrl,
    decimal ListenedSeconds,
    double? AverageSecondsWhenCorrect,
    IReadOnlyList<GuessBucketResponse> GuessTimeDistribution,
    int NotFoundCount,
    bool Completed,
    bool Retry = false,
    string? NextPreviewUrl = null)
{
    /// <summary>La réponse « retente » : ce qui est trouvé (artiste, titre), aucun morceau, aucun point (piège 51).</summary>
    public static SubmitAnswerResponse RetryOffered(decimal listenedSeconds, bool artistCorrect, bool titleCorrect) =>
        new(artistCorrect, titleCorrect, 0, string.Empty, string.Empty, 0, null, listenedSeconds, null, [], 0, false, true);
}

/// <summary>La partie et le morceau auquel le joueur répond (nom de référence compris).</summary>
public sealed record AnswerAttempt(PlayableSession Loaded, TrackInfo? Track);

public static class SubmitAnswerEndpoint
{
    public static async Task<AnswerAttempt?> LoadAsync(
        int id, SubmitAnswer request, ICurrentPlayer current, IDailyStore store, ITrackDirectory directory, CancellationToken ct)
    {
        var loaded = await SessionAccess.LoadAsync(id, current, store, ct);
        if (loaded is null)
            return null;

        var track = loaded.TrackAt(request.Position);
        var info = track is null ? null : (await directory.GetAsync([track.TrackId], ct)).GetValueOrDefault(track.TrackId);
        return new AnswerAttempt(loaded, info);
    }

    public static ProblemDetails Validate(SubmitAnswer request, AnswerAttempt? attempt, DailyRules rules, IAnswerMatcher matcher, IGameCalendar calendar)
    {
        var problem = SessionAccess.Check(attempt?.Loaded, request.Position, calendar.Today);
        if (!ReferenceEquals(problem, WolverineContinue.NoProblems))
            return problem;
        if (attempt!.Track is null)
            return DailyProblems.TrackNotFound();
        if (request.KeepFound && !attempt.Loaded.Session.CanKeepFound)
            return DailyProblems.NothingToKeep();

        // Anti-triche (piège 35) : écouter longuement puis annoncer un palier court pour gagner plus.
        return Answer(request, attempt, matcher).IsAccepted ? WolverineContinue.NoProblems : DailyProblems.ListenedBelowMinimum();
    }

    /// <summary>
    /// <c>POST /api/daily/sessions/{id}/answers</c> : répond au morceau en cours. **Une seule transaction** : la réponse, le score, et, si c'était le dernier
    /// morceau, la fin de la partie, la série et les gels (piège 18 : sur le jour du défi, jamais sur le moment de la réponse). La partie se termine sur le
    /// nombre **réel** de morceaux du défi (piège 38), pas sur le réglage du moment.
    /// </summary>
    [Authorize]
    [WolverinePost("/api/daily/sessions/{id}/answers", OperationId = "submitAnswer")]
    [EnableRateLimiting(RateLimitPolicies.DailyAnswer)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public static async Task<SubmitAnswerResponse> Post(
        SubmitAnswer request,
        AnswerAttempt attempt,
        IDailyStore store,
        IDailyQueries queries,
        ITrackDirectory directory,
        ITrackPreviews previews,
        IPlayerDirectory players,
        DailyRules rules,
        IAnswerMatcher matcher,
        IGameCalendar calendar,
        DailyMetrics metrics,
        ILogger<SubmitAnswerResponse> logger,
        CancellationToken ct)
    {
        var session = attempt.Loaded.Session;
        var challenge = attempt.Loaded.Challenge;
        var info = attempt.Track!;
        var outcome = Answer(request, attempt, matcher).Outcome!;
        // La seconde tentative suit les règles figées du défi, pas les réglages du moment.
        var round = rules.For(challenge);

        // Piège 51 : une réponse non complète n'est ni notée ni révélée : le joueur a une seconde tentative, et sait ce qui est trouvé (jamais la bonne réponse).
        if (session.CanOfferRetry(round.RetryEnabled, request.ListenedSeconds, string.IsNullOrWhiteSpace(request.Artist) && string.IsNullOrWhiteSpace(request.Title), outcome.FoundBoth))
        {
            session.RecordFailedAttempt(request.ListenedSeconds, outcome.ArtistCorrect, outcome.TitleCorrect);
            metrics.RetryOffered();
            return SubmitAnswerResponse.RetryOffered(request.ListenedSeconds, outcome.ArtistCorrect, outcome.TitleCorrect);
        }

        // Garder ce qu'on avait trouvé n'est pas retenter : pas de réduction.
        var isRetry = !request.KeepFound && round.RetryEnabled && session.FailedAttemptsOfCurrentTrack > 0;
        var scoring = round.Scoring;
        var score = scoring.Score(outcome, isRetry);
        // Les autres joueurs, avant celui-ci : la révélation montre « en combien de temps ils ont trouvé ».
        var prior = await queries.GetPriorAnswerStatsAsync(challenge.Id, request.Position, ct);

        var completed = session.Answer(outcome, score, request.WasExtended, challenge.Tracks.Count, calendar.Now);
        DailyLog.AnswerSubmitted(
            logger, session.PlayerId, session.Id, info.Id, outcome.ListenedSeconds, outcome.ArtistCorrect, outcome.TitleCorrect,
            score, request.Position, info.Artist, info.DisplayTitle);
        metrics.AnswerSubmitted(outcome, score, isRetry);

        if (completed)
        {
            await CompleteAsync(session, challenge, store, players, rules, ct);
            DailyLog.SessionCompleted(logger, session.Id, session.PlayerId, session.TotalScore);
            metrics.SessionCompleted(session.TotalScore);
        }

        var stats = TrackAnswerStats.Build(prior, outcome, rules.AllowedDurations);
        var nextPreviewUrl = completed ? null : await NextPreviewUrlAsync(challenge, session.NextPosition, directory, previews, ct);
        return new SubmitAnswerResponse(
            outcome.ArtistCorrect, outcome.TitleCorrect, score, info.Artist, info.DisplayTitle, info.DeezerTrackId, info.CoverUrl, outcome.ListenedSeconds,
            stats.AverageSecondsWhenFound,
            stats.GuessTimeDistribution.Select(b => new GuessBucketResponse(b.Seconds, b.Count)).ToList(),
            stats.NotFoundCount, completed, NextPreviewUrl: nextPreviewUrl);
    }

    /// <summary>
    /// L'extrait du morceau qui devient le morceau en cours. Une panne de Deezer ne fait jamais échouer la réponse, déjà notée : `null`, le
    /// front redemande l'adresse (piège 16).
    /// </summary>
    private static async Task<string?> NextPreviewUrlAsync(
        DailyChallenge challenge, int nextPosition, ITrackDirectory directory, ITrackPreviews previews, CancellationToken ct)
    {
        var next = challenge.Tracks.FirstOrDefault(t => t.Position == nextPosition);
        if (next is null)
            return null;
        var infos = await directory.GetAsync([next.TrackId], ct);
        return PreviewUrls.Of(await previews.GetAsync(infos[next.TrackId], ct));
    }

    // Calculée sur la date du défi, jamais sur l'heure de la réponse (piège 18).
    private static async Task CompleteAsync(
        DailySession session, DailyChallenge challenge, IDailyStore store, IPlayerDirectory players, DailyRules rules, CancellationToken ct)
    {
        await store.LockStreakAsync(session.PlayerId, ct);
        var streak = await store.FindStreakAsync(session.PlayerId, ct);
        if (streak is null)
        {
            streak = DailyStreak.Create(session.PlayerId);
            store.Add(streak);
        }

        var isLinked = await players.HasAccountAsync(session.PlayerId, ct);
        session.RecordStreakEffect(streak.RecordCompletion(challenge.Date, isLinked, rules.Streak));
    }

    private static AnswerResult Answer(SubmitAnswer request, AnswerAttempt attempt, IAnswerMatcher matcher)
    {
        var session = attempt.Loaded.Session;
        return request.KeepFound
            ? AnswerResult.Accepted(session.KeptOutcome())
            : session.RoundOfCurrentTrack().Answer(
                request.ListenedSeconds, request.Artist, request.Title, new TrackNames(attempt.Track!.Artist, attempt.Track.Title, attempt.Track.AltTitles), matcher);
    }
}
