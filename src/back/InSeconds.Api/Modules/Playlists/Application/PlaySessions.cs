using FluentValidation;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Gameplay.Contracts;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.Infrastructure.RateLimiting;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Playlists.Application;

// La partie d'un défi playlist : mêmes règles et mêmes contrôles que celle du défi du jour (plancher d'écoute, verrou du morceau, seconde tentative,
// indices), lues dans les réglages du jeu (IRoundRules). Le joueur est identifié (le cookie d'invité suffit) ; rien ne compte hors du défi.

/// <summary>Une réponse déjà donnée, rendue à la reprise : le morceau est révélé, le joueur l'a répondu.</summary>
public sealed record ResumedPlaylistAnswer(
    int Position, bool ArtistCorrect, bool TitleCorrect, int Score, decimal ListenedSeconds,
    string CorrectArtist, string CorrectTitle, long DeezerTrackId, string? CoverUrl);

/// <summary>Le morceau en cours d'une partie reprise : ce que le serveur a vu.</summary>
/// <param name="ListenedSeconds">Le plus long palier déjà écouté : le plancher, les paliers plus courts ne sont plus proposés.</param>
/// <param name="FailedAttempts">Les réponses fausses déjà données sur ce morceau (0 ou 1) : à 1, la reprise rouvre la seconde tentative.</param>
/// <param name="ArtistFound">À la seconde tentative : l'artiste était trouvé à la première (piège 51).</param>
/// <param name="TitleFound">À la seconde tentative : le titre était trouvé à la première.</param>
/// <param name="Hint">L'indice déjà pris sur ce morceau, s'il y en a un.</param>
/// <param name="FailedSeconds">À la seconde tentative : le palier de la première, celui que paie « Garder ma réponse ».</param>
public sealed record CurrentPlaylistTrack(
    int Position, decimal ListenedSeconds, int FailedAttempts = 0, bool ArtistFound = false, bool TitleFound = false, PlaylistHintResponse? Hint = null, decimal? FailedSeconds = null);

/// <summary>Un élément révélé : <c>Kind</c> vaut <c>decade</c>, <c>artist_initials</c> ou <c>title_initials</c>.</summary>
public sealed record PlaylistHintFact(string Kind, string Value);

/// <summary>L'indice pris sur un morceau, et ce qui reste du stock du défi.</summary>
public sealed record PlaylistHintResponse(int Level, IReadOnlyList<PlaylistHintFact> Facts, int HintsRemaining)
{
    /// <summary>Le contenu d'un indice. Sans année connue (recherche pas finie ou sans réponse), le niveau « décennie » retombe sur les initiales de l'artiste.</summary>
    public static PlaylistHintResponse Of(int level, ChallengeTrack track, int? releaseYear, int hintsRemaining) =>
        new(
            level,
            [.. TrackHints.Reveal(level, new HintSubject(track.Artist, track.DisplayTitle, releaseYear)).Select(f => new PlaylistHintFact(f.Kind.WireName(), f.Value))],
            Math.Max(0, hintsRemaining));
}

/// <param name="Tracks">Les extraits frais de chaque morceau (vide si la partie est terminée) ; une adresse vide : Deezer n'en a pas, le joueur passe.</param>
/// <param name="IsCompleted">La partie est terminée (tous les morceaux répondus et révélés, ou abandonnée : seuls les morceaux répondus sont révélés).</param>
/// <param name="NextPosition">Le morceau à jouer maintenant : le premier sans réponse (1 pour une nouvelle partie).</param>
/// <param name="HintsRemaining">Les indices qu'il reste au joueur pour ce défi.</param>
/// <param name="CanRedraw">Le joueur est le créateur du défi : « Tirer 5 autres » lui est ouvert (<c>POST /api/playlists/{code}/redraw</c>).</param>
/// <param name="Standing">La place de la partie terminée parmi celles du lien (« 2e sur 7 »), sans pseudo ; <c>null</c> sauf pour une partie terminée (pas abandonnée).</param>
/// <param name="Progress">Où en est le créateur sur la playlist (morceaux vus, meilleur score avant cette partie) ; <c>null</c> pour un ami, qui n'en a pas.</param>
public sealed record StartPlaylistSessionResponse(
    int SessionId,
    IReadOnlyList<PlaylistTrackSlot> Tracks,
    bool IsResuming,
    bool IsCompleted,
    int NextPosition,
    int TotalScore,
    IReadOnlyList<ResumedPlaylistAnswer> CompletedAnswers,
    CurrentPlaylistTrack? CurrentTrack,
    int HintsRemaining,
    bool CanRedraw,
    PlaylistProgressResponse? Progress = null,
    LinkStanding? Standing = null);

/// <summary>
/// La suite proposée au créateur en fin de partie : « 50 / 87 titres vus · ton record 3 850 ». Des nombres seulement (piège 31), à lui seul.
/// </summary>
/// <param name="SeenTracks">Les morceaux distincts qu'il a déjà tirés sur la playlist, ce défi compris.</param>
/// <param name="PlayableTracks">Les morceaux jouables de la playlist à ce tirage ; <c>null</c> si ce défi ne l'a pas gardé.</param>
/// <param name="PreviousBest">Son meilleur score sur les autres parties terminées de cette playlist ; <c>null</c> s'il n'en a pas (le front prend le plus grand de ce score et de celui qu'il vient de faire).</param>
public sealed record PlaylistProgressResponse(int SeenTracks, int? PlayableTracks, int? PreviousBest);

/// <summary>La partie et le défi qu'elle joue.</summary>
public sealed record PlayableSession(PlaySession Session, Challenge Challenge)
{
    /// <summary>Le morceau du défi à cette position, ou rien si elle n'existe pas.</summary>
    public ChallengeTrack? TrackAt(int position) => Challenge.Tracks.FirstOrDefault(t => t.Position == position);
}

/// <summary>Ce que partagent les routes qui agissent sur une partie : la charger, et refuser ce qui n'a pas lieu d'être.</summary>
internal static class PlaySessionAccess
{
    /// <summary>La partie de cet identifiant si elle est au joueur de la requête, verrouillée jusqu'à la fin de la transaction ; celle d'un autre est inconnue.</summary>
    public static async Task<PlayableSession?> LoadAsync(
        int sessionId, ICurrentPlayer current, IPlaySessionStore sessions, IChallengeStore challenges, CancellationToken ct)
    {
        if (current.PlayerId is not { } playerId)
            return null;

        var session = await sessions.FindForUpdateAsync(sessionId, playerId, ct);
        if (session is null)
            return null;

        var challenge = await challenges.FindAsync(session.ChallengeId, ct);
        return challenge is null ? null : new PlayableSession(session, challenge);
    }

    /// <summary>La partie est inconnue, terminée, ou ce morceau n'est pas celui qu'on peut jouer maintenant (piège 35).</summary>
    public static ProblemDetails Check(PlayableSession? loaded, int position)
    {
        if (loaded is null)
            return PlaylistsProblems.SessionNotFound();
        if (loaded.Session.IsOver)
            return PlaylistsProblems.AlreadyPlayed();
        return PlaylistsProblems.ForTurn(loaded.Session.TurnOf(position, loaded.Challenge.Tracks.Count)) ?? WolverineContinue.NoProblems;
    }
}

internal static class PlaylistTrackYears
{
    /// <summary>Le morceau et, s'il est la version jouable d'un autre, l'original : une version de remplacement est souvent une réédition.</summary>
    public static IEnumerable<long> IdsOf(ChallengeTrack track) =>
        track.SubstitutedFromTrackId is { } original ? [track.DeezerTrackId, original] : [track.DeezerTrackId];

    public static async Task<int?> YearOfAsync(this ITrackReleaseYears years, ChallengeTrack track, CancellationToken ct) =>
        (await years.PeekAsync([.. IdsOf(track)], ct)).Values.Select(y => (int?)y).Min();
}

/// <summary>Ce que le démarrage a trouvé : le défi, la partie du joueur s'il en a une, et ce que Deezer a répondu pour les extraits.</summary>
public sealed record StartPlayContext(Guid PlayerId, Challenge? Challenge, PlaySession? Session, PlaylistPreviews? Previews, PlaylistProgress? Progress = null);

public static class StartPlaylistSessionEndpoint
{
    /// <summary>
    /// Deezer est lu **avant** de réserver le démarrage du joueur : un verrou ne reste pas tenu pendant un appel externe. Le morceau d'une partie terminée n'a
    /// plus besoin d'extrait.
    /// </summary>
    public static async Task<StartPlayContext> LoadAsync(
        string code, ICurrentPlayer current, IChallengeStore challenges, IPlaySessionStore sessions, IPlaylistSource source, IPoolAdditionStore pool, ITrackSubstitutions substitutions, ITrackReleaseYears years, TimeProvider time, CancellationToken ct)
    {
        var playerId = current.PlayerId!.Value;
        var challenge = await GetPlaylistChallengeEndpoint.LoadAsync(code, challenges, ct);
        if (challenge is null)
            return new StartPlayContext(playerId, null, null, null);

        var session = await sessions.FindAsync(playerId, challenge.Id, ct);
        // Avant la partie (qui fige les morceaux) et avant les extraits : un remplacement refusé ou changé depuis le tirage se voit dès ce démarrage. Une partie terminée ne réécrit rien.
        if (session is not { IsOver: true })
            await ChallengeRealignment.RealignAsync(challenge, challenges, substitutions, ct);
        var previews = session is { IsOver: true }
            ? null
            : await source.GetPreviewUrlsAsync([.. challenge.Tracks.Select(t => t.DeezerTrackId)], ct);

        if (previews is not null)
            await SilentPreviews.NoteAsync(challenge, previews, pool, challenges, substitutions, time, ct);

        // Rattrape les défis tirés avant la recherche des années, les morceaux échangés depuis et les réponses manquées.
        // Jamais avant un 503 : le message ne partirait pas, et les morceaux seraient quand même notés comme mis en file.
        if (previews is { Unavailable.Count: 0 })
            await years.QueueAsync([.. challenge.Tracks.SelectMany(PlaylistTrackYears.IdsOf)], ct);

        await sessions.LockPlayerStartAsync(playerId, ct);
        session = await sessions.FindAsync(playerId, challenge.Id, ct);
        // Seul le créateur a une suite à voir (ses morceaux vus, son record) ; un ami n'en reçoit rien.
        var progress = challenge.CreatorId == playerId ? await challenges.ProgressOfCreatorAsync(playerId, challenge.PlaylistId, challenge.Id, ct) : null;
        return new StartPlayContext(playerId, challenge, session, previews, progress);
    }

    /// <summary>Un morceau sur lequel Deezer n'a pas répondu n'est pas « sans extrait » (piège 16) : 503, le front redemande.</summary>
    public static ProblemDetails Validate(StartPlayContext context) => context switch
    {
        { Challenge: null } => PlayChallenge.NotFound(),
        { Previews.Unavailable.Count: > 0 } => PlaylistsProblems.DeezerUnavailable(),
        _ => WolverineContinue.NoProblems,
    };

    /// <summary>
    /// <c>POST /api/playlists/{code}/sessions</c> : démarre la partie de ce défi, ou la reprend (le front l'appelle au clic « Commencer » ou « Reprendre »).
    /// Le navigateur a d'abord une identité (<c>POST /api/players/guest</c>) : 401 sinon. Une partie terminée se rend avec ses réponses révélées. 404
    /// <c>playlists.challenge_not_found</c> pour un code inconnu, 503 <c>playlists.deezer_unavailable</c> si Deezer ne répond pas.
    /// </summary>
    [Authorize]
    [WolverinePost("/api/playlists/{code}/sessions", OperationId = "startPlaylistSession")]
    [EnableRateLimiting(RateLimitPolicies.PlaylistsPlay)]
    [IpCap(IpCaps.Start)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status503ServiceUnavailable)]
    public static async Task<StartPlaylistSessionResponse> Post(
        [NotBody] StartPlayContext context, IPlaySessionStore sessions, IPlaylistPlayQueries queries, [NotBody] PlaylistsRules rules, TimeProvider time, CancellationToken ct)
    {
        var challenge = context.Challenge!;
        var resuming = context.Session is not null;
        var session = context.Session ?? PlaySession.Start(context.PlayerId, challenge.Id, time.GetUtcNow());
        if (!resuming)
            await sessions.AddAsync(session, ct);

        var tracks = challenge.Tracks.OrderBy(t => t.Position).ToList();
        var slots = context.Previews is null
            ? []
            : tracks.Select(t => new PlaylistTrackSlot(t.Position, context.Previews.Urls.GetValueOrDefault(t.DeezerTrackId, string.Empty))).ToList();
        var completed = session.Answers.OrderBy(a => a.Position).Select(a =>
        {
            var track = tracks.First(t => t.Position == a.Position);
            return new ResumedPlaylistAnswer(
                a.Position, a.ArtistCorrect, a.TitleCorrect, a.Score, a.ListenedSeconds, track.Artist, track.DisplayTitle, track.DeezerTrackId, track.CoverUrl);
        }).ToList();

        var standing = session.Status == PlayStatus.Completed ? await queries.StandingAsync(challenge.Id, session.Id, session.TotalScore, ct) : null;
        return new StartPlaylistSessionResponse(
            session.Id, slots, resuming, session.IsOver, session.NextPosition, session.TotalScore, completed,
            CurrentTrackOf(session, tracks, rules), Math.Max(0, rules.HintsPerChallenge - session.HintsUsed),
            challenge.CreatorId == context.PlayerId,
            context.Progress is { } progress ? new PlaylistProgressResponse(progress.SeenTracks, challenge.PlayableTracks, progress.PreviousBest) : null,
            standing);
    }

    private static CurrentPlaylistTrack? CurrentTrackOf(PlaySession session, IReadOnlyList<ChallengeTrack> tracks, PlaylistsRules rules)
    {
        if (session.IsOver || session.CurrentPosition != session.NextPosition)
            return null;

        var retry = session.FailedAttemptsOfCurrentTrack > 0;
        // Jamais l'indice d'un morceau que le joueur n'a pas pris (piège 31).
        var track = tracks.FirstOrDefault(t => t.Position == session.NextPosition);
        var hint = session.HintLevelOfCurrentTrack is > 0 and var level && track is not null
            ? PlaylistHintResponse.Of(level, track, session.CurrentHintYear, rules.HintsPerChallenge - session.HintsUsed)
            : null;
        return new CurrentPlaylistTrack(
            session.NextPosition, session.RoundOfCurrentTrack().ListenedSeconds, session.FailedAttemptsOfCurrentTrack,
            retry && session.CurrentArtistFound, retry && session.CurrentTitleFound, hint, retry ? session.CurrentFailedSeconds : null);
    }
}

/// <summary>Le joueur a écouté ce palier sur ce morceau.</summary>
public sealed record UpdatePlaylistListening(int Position, decimal ListenedSeconds);

public sealed class UpdatePlaylistListeningValidator : AbstractValidator<UpdatePlaylistListening>
{
    public UpdatePlaylistListeningValidator() => RuleFor(x => x.Position).GreaterThan(0);
}

public static class UpdatePlaylistListeningEndpoint
{
    public static Task<PlayableSession?> LoadAsync(int id, ICurrentPlayer current, IPlaySessionStore sessions, IChallengeStore challenges, CancellationToken ct) =>
        PlaySessionAccess.LoadAsync(id, current, sessions, challenges, ct);

    public static ProblemDetails Validate(UpdatePlaylistListening request, PlayableSession? loaded, PlaylistsRules rules)
    {
        var problem = PlaySessionAccess.Check(loaded, request.Position);
        if (!ReferenceEquals(problem, WolverineContinue.NoProblems))
            return problem;
        return rules.IsAllowedDuration(request.ListenedSeconds) ? WolverineContinue.NoProblems : PlaylistsProblems.InvalidAnswer();
    }

    /// <summary>
    /// <c>PATCH /api/playlists/sessions/{id}/listening</c> : note le palier écouté sur le morceau en cours. C'est ce qui pose le plancher d'écoute (le
    /// serveur garde le maximum, jamais ce que le client annonce plus tard, piège 35).
    /// </summary>
    [Authorize]
    [WolverinePatch("/api/playlists/sessions/{id}/listening", OperationId = "updatePlaylistListening")]
    [EnableRateLimiting(RateLimitPolicies.PlaylistsPlay)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    [EmptyResponse]
    public static void Patch(UpdatePlaylistListening request, PlayableSession loaded)
    {
        var session = loaded.Session;
        session.KeepRound(session.RoundOfCurrentTrack().Listen(request.ListenedSeconds));
    }
}

public static class AbandonPlaylistSessionEndpoint
{
    public static Task<PlayableSession?> LoadAsync(int id, ICurrentPlayer current, IPlaySessionStore sessions, IChallengeStore challenges, CancellationToken ct) =>
        PlaySessionAccess.LoadAsync(id, current, sessions, challenges, ct);

    /// <summary>Inconnue (ou d'un autre joueur) : 404 ; déjà terminée ou abandonnée : 409 <c>playlists.already_played</c>.</summary>
    public static ProblemDetails Validate(PlayableSession? loaded) =>
        loaded is null ? PlaylistsProblems.SessionNotFound()
        : loaded.Session.IsOver ? PlaylistsProblems.AlreadyPlayed()
        : WolverineContinue.NoProblems;

    /// <summary>
    /// <c>POST /api/playlists/sessions/{id}/abandon</c> : le clic explicite sur « Abandonner », comme au défi du jour. La partie est close avec le score des
    /// morceaux répondus et ne se reprend plus par le lien (« Tirer 5 autres » en lance une autre).
    /// </summary>
    [Authorize]
    [WolverinePost("/api/playlists/sessions/{id}/abandon", OperationId = "abandonPlaylistSession")]
    [EnableRateLimiting(RateLimitPolicies.PlaylistsPlay)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    [EmptyResponse]
    public static void Post([NotBody] PlayableSession loaded, TimeProvider time) => loaded.Session.Abandon(time.GetUtcNow());
}

/// <summary>Le joueur prend l'indice du morceau en cours. Aucun niveau dans la requête : le serveur le déduit de l'écoute qu'il a vue (piège 35).</summary>
public sealed record RequestPlaylistHint(int Position);

public sealed class RequestPlaylistHintValidator : AbstractValidator<RequestPlaylistHint>
{
    public RequestPlaylistHintValidator() => RuleFor(x => x.Position).GreaterThan(0);
}

public static class RequestPlaylistHintEndpoint
{
    public static Task<PlayableSession?> LoadAsync(int id, ICurrentPlayer current, IPlaySessionStore sessions, IChallengeStore challenges, CancellationToken ct) =>
        PlaySessionAccess.LoadAsync(id, current, sessions, challenges, ct);

    /// <summary>
    /// Refus : un autre morceau que le morceau en cours (piège 35), une écoute sous le premier seuil (409 <c>playlists.hint_locked</c>), ou tous les
    /// indices du défi pris (409 <c>playlists.hint_limit_reached</c>). Un indice déjà pris sur ce morceau n'est jamais refusé : il est rendu tel quel.
    /// </summary>
    public static ProblemDetails Validate(RequestPlaylistHint request, PlayableSession? loaded, PlaylistsRules rules)
    {
        var problem = PlaySessionAccess.Check(loaded, request.Position);
        if (!ReferenceEquals(problem, WolverineContinue.NoProblems))
            return problem;

        var session = loaded!.Session;
        if (session.HintLevelOfCurrentTrack > 0)
            return WolverineContinue.NoProblems;
        if (rules.HintLevelAt(session.RoundOfCurrentTrack().ListenedSeconds) == 0)
            return PlaylistsProblems.HintLocked();
        return session.CanTakeHint(rules.HintsPerChallenge) ? WolverineContinue.NoProblems : PlaylistsProblems.HintLimitReached();
    }

    /// <summary>
    /// <c>POST /api/playlists/sessions/{id}/hints</c> : prend l'indice du morceau en cours. Le niveau est celui que l'écoute vue par le serveur ouvre, et
    /// il est figé : rappeler la route rend le même indice sans entamer le stock. Le stock est celui du défi entier, comme au défi du jour.
    /// </summary>
    [Authorize]
    [WolverinePost("/api/playlists/sessions/{id}/hints", OperationId = "requestPlaylistHint")]
    [EnableRateLimiting(RateLimitPolicies.PlaylistsPlay)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    public static async Task<PlaylistHintResponse> Post(
        RequestPlaylistHint request, PlayableSession loaded, ITrackReleaseYears years, PlaylistsRules rules, CancellationToken ct)
    {
        var session = loaded.Session;
        var track = loaded.TrackAt(request.Position)!;
        if (session.HintLevelOfCurrentTrack == 0)
            session.TakeHint(rules.HintLevelAt(session.RoundOfCurrentTrack().ListenedSeconds), rules.HintsPerChallenge, await years.YearOfAsync(track, ct));

        return PlaylistHintResponse.Of(session.HintLevelOfCurrentTrack, track, session.CurrentHintYear, rules.HintsPerChallenge - session.HintsUsed);
    }
}

/// <summary>
/// La réponse du joueur au morceau en cours. <paramref name="ListenedSeconds"/> est le palier **annoncé** (0 pour un morceau sans extrait que le joueur
/// passe) : le serveur le compare à ce qu'il a vu écouter, il ne le croit pas.
/// </summary>
/// <param name="KeepFound">À la seconde tentative : le joueur garde ce que la première avait trouvé, à son palier, sans retenter (comme au défi du jour).</param>
public sealed record SubmitPlaylistAnswer(int Position, decimal ListenedSeconds, string? Artist, string? Title, bool KeepFound = false);

public sealed class SubmitPlaylistAnswerValidator : AbstractValidator<SubmitPlaylistAnswer>
{
    public SubmitPlaylistAnswerValidator()
    {
        RuleFor(x => x.Position).GreaterThan(0);
        RuleFor(x => x.Artist).MaximumLength(200);
        RuleFor(x => x.Title).MaximumLength(300);
    }
}

/// <summary>Ce que la réponse révèle une fois donnée : la correction, les points, le morceau (nom, lien Deezer et pochette, jamais envoyés avant, piège 31).</summary>
/// <param name="Retry">
/// La réponse n'est pas complète et le joueur a droit à **une** seconde tentative, définitive : rien n'est enregistré ni révélé. Seuls
/// <c>ArtistCorrect</c> et <c>TitleCorrect</c> disent ce qui est trouvé (piège 51) ; tous les autres champs sont neutres.
/// </param>
/// <param name="Completed">C'était le dernier morceau : la partie est terminée.</param>
/// <param name="Standing">Sa place parmi les parties terminées du lien, quand cette réponse la termine ; sinon <c>null</c>.</param>
public sealed record PlaylistAnswerResponse(
    bool ArtistCorrect, bool TitleCorrect, int Score, string CorrectArtist, string CorrectTitle, long DeezerTrackId, string? CoverUrl,
    decimal ListenedSeconds, bool Completed, int TotalScore, bool Retry = false, LinkStanding? Standing = null)
{
    /// <summary>La réponse « retente » : ce qui est trouvé, aucun morceau, aucun point (piège 51).</summary>
    public static PlaylistAnswerResponse RetryOffered(decimal listenedSeconds, bool artistCorrect, bool titleCorrect) =>
        new(artistCorrect, titleCorrect, 0, string.Empty, string.Empty, 0, null, listenedSeconds, false, 0, true);
}

public static class SubmitPlaylistAnswerEndpoint
{
    public static Task<PlayableSession?> LoadAsync(
        int id, SubmitPlaylistAnswer request, ICurrentPlayer current, IPlaySessionStore sessions, IChallengeStore challenges, CancellationToken ct) =>
        PlaySessionAccess.LoadAsync(id, current, sessions, challenges, ct);

    public static ProblemDetails Validate(SubmitPlaylistAnswer request, PlayableSession? loaded, PlaylistsRules rules, IAnswerMatcher matcher)
    {
        var problem = PlaySessionAccess.Check(loaded, request.Position);
        if (!ReferenceEquals(problem, WolverineContinue.NoProblems))
            return problem;
        if (request.ListenedSeconds != 0 && !rules.IsAllowedDuration(request.ListenedSeconds))
            return PlaylistsProblems.InvalidAnswer();
        if (request.KeepFound && !loaded!.Session.CanKeepFound)
            return PlaylistsProblems.NothingToKeep();

        // Anti-triche (piège 35) : écouter longuement puis annoncer un palier court pour gagner plus.
        return Answer(request, loaded!, matcher).IsAccepted ? WolverineContinue.NoProblems : PlaylistsProblems.ListenedBelowMinimum();
    }

    /// <summary>
    /// <c>POST /api/playlists/sessions/{id}/answers</c> : répond au morceau en cours. Une seule transaction : la réponse, le score et, si c'était le dernier
    /// morceau, la fin de la partie. Une réponse incomplète ouvre une seule seconde tentative, comme au défi du jour (piège 51). Rien n'est écrit pour la
    /// série, le classement ni les groupes.
    /// </summary>
    [Authorize]
    [WolverinePost("/api/playlists/sessions/{id}/answers", OperationId = "submitPlaylistAnswer")]
    [EnableRateLimiting(RateLimitPolicies.PlaylistsPlay)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    public static async Task<PlaylistAnswerResponse> Post(
        SubmitPlaylistAnswer request, PlayableSession loaded, PlaylistsRules rules, IAnswerMatcher matcher, TimeProvider time, IPlaylistPlayQueries queries, CancellationToken ct)
    {
        var session = loaded.Session;
        var track = loaded.TrackAt(request.Position)!;
        var outcome = Answer(request, loaded, matcher).Outcome!;

        // Piège 51 : une réponse non complète n'est ni notée ni révélée : une seconde tentative, et ce qui est trouvé (jamais la bonne réponse).
        if (session.CanOfferRetry(rules.RetryEnabled, request.ListenedSeconds, string.IsNullOrWhiteSpace(request.Artist) && string.IsNullOrWhiteSpace(request.Title), outcome.FoundBoth))
        {
            session.RecordFailedAttempt(request.ListenedSeconds, outcome.ArtistCorrect, outcome.TitleCorrect);
            return PlaylistAnswerResponse.RetryOffered(request.ListenedSeconds, outcome.ArtistCorrect, outcome.TitleCorrect);
        }

        var isRetry = !request.KeepFound && rules.RetryEnabled && session.FailedAttemptsOfCurrentTrack > 0;
        var score = rules.Scoring.Score(outcome, isRetry);
        var now = time.GetUtcNow();
        var completed = session.Answer(outcome, score, loaded.Challenge.Tracks.Count, now);
        loaded.Challenge.MarkPlayed(now);

        var standing = completed ? await queries.StandingAsync(loaded.Challenge.Id, session.Id, session.TotalScore, ct) : null;
        return new PlaylistAnswerResponse(
            outcome.ArtistCorrect, outcome.TitleCorrect, score, track.Artist, track.DisplayTitle, track.DeezerTrackId, track.CoverUrl, outcome.ListenedSeconds,
            completed, session.TotalScore, Standing: standing);
    }

    private static AnswerResult Answer(SubmitPlaylistAnswer request, PlayableSession loaded, IAnswerMatcher matcher)
    {
        var session = loaded.Session;
        if (request.KeepFound)
            return AnswerResult.Accepted(session.KeptOutcome());
        var track = loaded.TrackAt(request.Position)!;
        return session.RoundOfCurrentTrack().Answer(
            request.ListenedSeconds, request.Artist, request.Title, new TrackNames(track.Artist, track.Title, [track.DisplayTitle]), matcher);
    }
}
