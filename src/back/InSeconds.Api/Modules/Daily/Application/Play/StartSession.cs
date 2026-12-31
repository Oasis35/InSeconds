using InSeconds.Api.Infrastructure.Time;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Daily.Domain;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Infrastructure.RateLimiting;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Options;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Daily.Application;

/// <summary>
/// Un morceau à jouer. **Ni artiste, ni titre, ni année, ni identifiant Deezer, ni pochette** : envoyés avant la réponse, ils la donneraient
/// (<c>deezer.com/track/{id}</c>, recherche d'image inversée sur la pochette, piège 31). Ils n'arrivent qu'avec la réponse du joueur.
/// </summary>
/// <param name="PreviewUrl">
/// L'extrait de 30 s, signée et périssable (piège 14), **seulement pour le morceau en cours** : une adresse mène à l'extrait entier, donc celle
/// d'un morceau n'est donnée qu'au moment de le jouer, celle du suivant avec la réponse (<c>SubmitAnswerResponse.NextPreviewUrl</c>). <c>null</c> :
/// pas encore donnée (ou Deezer n'a pas répondu : le front la redemande, piège 16) ; vide : Deezer n'en a pas, le joueur passe le morceau.
/// </param>
/// <param name="Waveform">
/// La forme de l'extrait (barres et basses, blob versionné en base64, environ 2,7 Ko) calculée par l'API : le lecteur la dessine dès la première
/// image, sans retélécharger l'extrait. Vide si elle n'est pas calculée : le navigateur calcule alors la sienne. Une silhouette n'identifie pas le
/// morceau (piège 31).
/// </param>
public sealed record TrackSlot(int Position, string? PreviewUrl, string? Waveform = null);

/// <summary>Ce que Deezer dit de l'extrait d'un morceau, dit au front : l'adresse, vide si Deezer n'en a pas (réponse déterminée), <c>null</c> s'il n'a pas répondu (piège 16 : rien n'en est conclu, le front la redemande).</summary>
public static class PreviewUrls
{
    public static string? Of(TrackPreview preview) => preview.Availability switch
    {
        PreviewAvailability.Available => preview.Url,
        PreviewAvailability.Missing => string.Empty,
        _ => null,
    };
}

/// <summary>Une réponse déjà donnée, rendue à la reprise : le morceau est révélé, le joueur l'a répondu.</summary>
public sealed record ResumedAnswer(
    int Position, bool ArtistCorrect, bool TitleCorrect, int Score, decimal ListenedSeconds,
    string CorrectArtist, string CorrectTitle, long DeezerTrackId, string? CoverUrl);

/// <summary>Le morceau en cours d'une partie reprise : ce que le serveur a vu.</summary>
/// <param name="ListenedSeconds">Le plus long palier déjà écouté : le plancher anti-triche, les paliers plus courts ne sont plus proposés.</param>
/// <param name="FailedAttempts">Les réponses fausses déjà données sur ce morceau (0 ou 1) : à 1, la reprise rouvre la seconde tentative.</param>
/// <param name="ArtistFound">À la seconde tentative : l'artiste était trouvé à la première (les pastilles reviennent à la reprise, piège 51).</param>
/// <param name="TitleFound">À la seconde tentative : le titre était trouvé à la première.</param>
/// <param name="Hint">L'indice déjà pris sur ce morceau, s'il y en a un (rendu à la reprise).</param>
/// <param name="FailedSeconds">À la seconde tentative : le palier de la première, celui que paie « Garder ma réponse ».</param>
public sealed record CurrentTrackState(
    int Position, decimal ListenedSeconds, int FailedAttempts = 0, bool ArtistFound = false, bool TitleFound = false, HintResponse? Hint = null, decimal? FailedSeconds = null);

/// <param name="HintsRemaining">Les indices qu'il reste au joueur pour ce défi (le plafond moins ceux déjà pris).</param>
/// <param name="NextPosition">Le morceau à jouer maintenant : le premier sans réponse (1 pour une nouvelle partie).</param>
/// <param name="CurrentTrack">Ce que la partie a déjà vu du morceau en cours ; vide si le joueur n'a encore rien écouté dessus.</param>
public sealed record StartSessionResponse(
    int SessionId,
    IReadOnlyList<TrackSlot> Tracks,
    StreakResponse Streak,
    bool IsResuming,
    int NextPosition,
    IReadOnlyList<ResumedAnswer> CompletedAnswers,
    CurrentTrackState? CurrentTrack,
    int HintsRemaining);

/// <summary>Ce que le démarrage a trouvé : le défi du jour (peut-être généré à l'instant) et la partie du joueur, s'il en a une.</summary>
public sealed record StartContext(Guid PlayerId, DailyChallenge? Challenge, DailySession? Session, bool AdminLocked = false);

public static class StartSessionEndpoint
{
    /// <summary>
    /// Étape de chargement, dans la transaction ouverte par Wolverine : le démarrage d'un joueur est réservé (deux démarrages simultanés se
    /// suivent), ses parties d'un jour passé expirent, et le défi du jour est généré **à la volée** s'il manque (la tâche de minuit a
    /// raté : même logique que les autres chemins, <see cref="GenerateDailyChallenge"/>).
    /// </summary>
    public static async Task<StartContext> LoadAsync(
        ICurrentPlayer current,
        IDailyStore store,
        ITrackDirectory tracks,
        IDailyTrackUsage usage,
        ITrackSelector selector,
        IOptionsMonitor<DailyOptions> options,
        [NotBody] DailyRules rules,
        IGameCalendar calendar,
        ILogger<GenerateDailyChallenge> generationLogger,
        CancellationToken ct)
    {
        var playerId = current.PlayerId!.Value;
        var today = calendar.Today;

        await store.LockPlayerStartAsync(playerId, ct);
        await store.ExpireStaleSessionsAsync(playerId, today, calendar.Now, ct);

        var challenge = await store.FindChallengeAsync(today, ct);
        if (challenge is null)
        {
            DailyLog.GeneratingOnTheFly(generationLogger, today);
            var generated = await GenerateDailyChallengeHandler.Handle(
                new GenerateDailyChallenge(today, ChallengeOrigin.OnTheFly), store, tracks, usage, selector, options, rules, generationLogger, ct);
            if (generated.Outcome != GenerationOutcome.PoolInsufficient)
                challenge = await store.FindChallengeAsync(today, ct);
        }

        var session = challenge is null ? null : await store.FindSessionAsync(playerId, challenge.Id, ct);
        var adminLocked = current.IsAdmin && session is null && challenge is not null && await AdminForcedTrackLock.AppliesAsync(store, challenge, ct);
        return new StartContext(playerId, challenge, session, adminLocked);
    }

    public static ProblemDetails Validate(StartContext context)
    {
        if (context.Challenge is null)
            return DailyProblems.NoChallenge();
        if (context.AdminLocked)
            return DailyProblems.AdminForcedTracks();
        return context.Session is { Status: not SessionStatus.Pending } session ? DailyProblems.NotPending(session.Status) : WolverineContinue.NoProblems;
    }

    /// <summary>
    /// <c>POST /api/daily/sessions</c> : démarre la partie du jour, ou la reprend si elle est en cours (le front l'appelle au clic « Commencer »
    /// ou « Reprendre », jamais à l'arrivée sur la page). Le navigateur a d'abord une identité (<c>POST /api/players/guest</c>) : 401 sinon. 409
    /// <c>daily.already_played</c> / <c>daily.abandoned</c> si la partie du jour est finie, 409 <c>daily.admin_forced_tracks</c> pour un admin
    /// quand le défi compte un morceau imposé, 503 <c>daily.no_challenge</c> si le pool ne permet
    /// pas de défi.
    /// </summary>
    [Authorize]
    [WolverinePost("/api/daily/sessions", OperationId = "startSession")]
    [EnableRateLimiting(RateLimitPolicies.DailyStart)]
    [IpCap(IpCaps.Start)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status503ServiceUnavailable)]
    public static async Task<StartSessionResponse> Post(
        // Chargé par LoadAsync : pas le corps de la requête (ce POST n'en a pas).
        [NotBody] StartContext context,
        IDailyStore store,
        ITrackDirectory directory,
        ITrackPreviews previews,
        ITrackWaveforms waveforms,
        IPlayerDirectory players,
        [NotBody] DailyRules rules,
        IGameCalendar calendar,
        [NotBody] DailyMetrics metrics,
        ILogger<StartSessionResponse> logger,
        CancellationToken ct)
    {
        var challenge = context.Challenge!;
        var playerId = context.PlayerId;
        // Les indices suivent les règles figées du défi, pas les réglages du moment.
        var round = rules.For(challenge);

        var resuming = context.Session is not null;
        var session = context.Session ?? DailySession.Start(playerId, challenge.Id, calendar.Now);
        if (!resuming)
            await store.AddAsync(session, ct);

        var positions = challenge.Tracks.OrderBy(t => t.Position).ToList();
        var infos = await directory.GetAsync(positions.Select(t => t.TrackId).ToList(), ct);
        // Une adresse mène à l'extrait entier : seule celle du morceau en cours part (le premier sans réponse), les suivantes arrivent avec la réponse.
        var current = positions.First(t => t.Position == (resuming ? session.NextPosition : 1));
        var currentPreview = PreviewUrls.Of(await previews.GetAsync(infos[current.TrackId], ct));
        // La forme d'un morceau sans extrait n'est jamais calculée : il n'y a alors rien à dessiner, le joueur passe le morceau.
        var shapes = await waveforms.GetAsync(positions.Select(t => t.TrackId).ToList(), ct);
        var slots = positions
            .Select(t => new TrackSlot(
                t.Position,
                t.TrackId == current.TrackId ? currentPreview : null,
                shapes.TryGetValue(t.TrackId, out var shape) ? Convert.ToBase64String(shape) : null))
            .ToList();

        var streak = await store.FindStreakAsync(playerId, ct);
        var isLinked = await players.HasAccountAsync(playerId, ct);
        var view = streak?.View(calendar.Today, isLinked, rules.Streak) ?? DailyStreak.None(calendar.Today, isLinked, rules.Streak);

        if (!resuming)
        {
            DailyLog.SessionStarted(logger, session.Id, playerId, challenge.Id);
            metrics.SessionStarted();
            return new StartSessionResponse(session.Id, slots, StreakResponse.From(view), false, 1, [], null, round.HintsPerChallenge);
        }

        DailyLog.SessionResumed(logger, session.Id, playerId, session.AnsweredCount);
        var completed = session.Answers.OrderBy(a => a.Position).Select(a =>
        {
            var info = infos[positions.First(t => t.Position == a.Position).TrackId];
            return new ResumedAnswer(
                a.Position, a.ArtistCorrect, a.TitleCorrect, a.Score, a.ListenedSeconds, info.Artist, info.DisplayTitle, info.DeezerTrackId, info.CoverUrl);
        }).ToList();

        return new StartSessionResponse(
            session.Id, slots, StreakResponse.From(view), true, session.NextPosition, completed, CurrentTrackOf(session, positions, infos, round),
            Math.Max(0, round.HintsPerChallenge - session.HintsUsed));
    }

    private static CurrentTrackState? CurrentTrackOf(
        DailySession session, IReadOnlyList<ChallengeTrack> positions, IReadOnlyDictionary<int, TrackInfo> infos, ChallengeRules rules)
    {
        if (session.CurrentPosition != session.NextPosition)
            return null;

        var round = session.RoundOfCurrentTrack();
        var retry = session.FailedAttemptsOfCurrentTrack > 0;
        // L'indice déjà pris revient à la reprise (le joueur l'a demandé) ; jamais celui d'un morceau qu'il n'a pas pris (piège 31).
        // Un morceau disparu du catalogue depuis la prise ne bloque pas la reprise : la partie reprend sans rappeler l'indice.
        var track = positions.FirstOrDefault(t => t.Position == session.NextPosition);
        var hint = session.HintLevelOfCurrentTrack is > 0 and var level && track is not null && infos.TryGetValue(track.TrackId, out var info)
            ? HintResponse.Of(level, info, Math.Max(0, rules.HintsPerChallenge - session.HintsUsed))
            : null;
        return new CurrentTrackState(
            session.NextPosition, round.ListenedSeconds, session.FailedAttemptsOfCurrentTrack, retry && session.CurrentArtistFound, retry && session.CurrentTitleFound, hint, retry ? session.CurrentFailedSeconds : null);
    }
}
