using FluentValidation;
using InSeconds.Api.Modules.Gameplay.Contracts;
using InSeconds.Api.Modules.Live.Domain;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Infrastructure.RateLimiting;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Wolverine.Attributes;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Live.Application;

// Les routes du live. Le train est en mémoire : l'action se fait dans LoadAsync, vérification et changement sous le même verrou, Validate traduit le refus et Post
// rend l'état. Seul un vote s'écrit en base pendant la demande (une seule instruction, hors du verrou), d'où NonTransactional ; les morceaux joués s'écrivent à part (LiveResultWriter).

/// <summary>Le joueur a écouté ce palier sur ce morceau.</summary>
public sealed record ListenLive(int StopNumber, decimal ListenedSeconds);

public sealed class ListenLiveValidator : AbstractValidator<ListenLive>
{
    public ListenLiveValidator(IRoundRules rules)
    {
        RuleFor(x => x.StopNumber).GreaterThan(0);
        RuleFor(x => x.ListenedSeconds)
            .Must(seconds => RoundRuleChecks.IsAllowedDuration(rules, seconds))
            .WithMessage("La durée doit être l'un des paliers autorisés.");
    }
}

/// <summary>La réponse au morceau en cours, définitive. <paramref name="ListenedSeconds"/> : le palier annoncé, 0 pour qui n'a rien écouté.</summary>
public sealed record AnswerLive(int StopNumber, decimal ListenedSeconds, string? Artist, string? Title);

public sealed class AnswerLiveValidator : AbstractValidator<AnswerLive>
{
    public AnswerLiveValidator(IRoundRules rules)
    {
        RuleFor(x => x.StopNumber).GreaterThan(0);
        RuleFor(x => x.ListenedSeconds)
            .Must(seconds => seconds == 0 || RoundRuleChecks.IsAllowedDuration(rules, seconds))
            .WithMessage("La durée doit être 0 ou l'un des paliers autorisés.");
        RuleFor(x => x.Artist).MaximumLength(200);
        RuleFor(x => x.Title).MaximumLength(300);
    }
}

/// <summary>Le joueur prend l'indice du morceau en cours. Aucun niveau dans la demande : le serveur le déduit de l'écoute qu'il a vue (piège 35).</summary>
public sealed record HintLive(int StopNumber);

public sealed class HintLiveValidator : AbstractValidator<HintLive>
{
    public HintLiveValidator() => RuleFor(x => x.StopNumber).GreaterThan(0);
}

/// <summary>Une réaction au morceau, choisie parmi <see cref="LiveReactions.All"/>.</summary>
public sealed record ReactLive(int StopNumber, string Reaction);

public sealed class ReactLiveValidator : AbstractValidator<ReactLive>
{
    public ReactLiveValidator()
    {
        RuleFor(x => x.StopNumber).GreaterThan(0);
        RuleFor(x => x.Reaction).Must(r => LiveReactions.All.Contains(r)).WithMessage("Réaction inconnue.");
    }
}

/// <summary>Le vote du joueur sur le morceau qu'il vient d'entendre : <c>more</c> (encore) ou <c>less</c> (moins souvent).</summary>
public sealed record VoteLive(int StopNumber, string Vote);

public sealed class VoteLiveValidator : AbstractValidator<VoteLive>
{
    public VoteLiveValidator()
    {
        RuleFor(x => x.StopNumber).GreaterThan(0);
        RuleFor(x => x.Vote).Must(v => LiveVotes.All.Contains(v)).WithMessage("Vote inconnu.");
    }
}

/// <summary>Le live est-il ouvert à ce joueur ? Sans erreur ni signe de présence : c'est l'accueil qui demande, pour montrer son bouton.</summary>
/// <param name="Players">Combien d'autres joueurs y sont, amis compris ; 0 si le mode est fermé pour lui.</param>
/// <param name="Friends">Les pseudos de ceux qui partagent un groupe avec lui, les seuls que l'accueil nomme.</param>
public sealed record LiveAccessResponse(bool Open, int Players, IReadOnlyList<string> Friends);

public static class GetLiveAccessEndpoint
{
    /// <summary><c>GET /api/live/access</c> : ouvert à ce joueur ou non (mode fermé, pas testeur), toujours en 200.</summary>
    [NonTransactional]
    [Authorize]
    [WolverineGet("/api/live/access", OperationId = "getLiveAccess")]
    [EnableRateLimiting(RateLimitPolicies.LivePlay)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    public static Task<LiveAccessResponse> Get(LiveEntryReader entry, CancellationToken ct) => entry.ReadAsync(ct);
}

public static class GetLiveEndpoint
{
    public static Task<LiveTurn> LoadAsync(LiveGate gate, CancellationToken ct) => gate.WatchAsync(ct);

    public static ProblemDetails Validate(LiveTurn turn) => LiveProblems.For(turn);

    /// <summary><c>GET /api/live</c> : où en est le train, relu toutes les deux secondes. Pour un joueur à bord, c'est aussi son signe de présence.</summary>
    [NonTransactional]
    [Authorize]
    [WolverineGet("/api/live", OperationId = "getLive")]
    [EnableRateLimiting(RateLimitPolicies.LivePlay)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    public static LiveStateResponse Get(LiveStateReader reader) => reader.Read();
}

/// <summary>Le meilleur total d'une partie, gardé avec le compte.</summary>
/// <param name="Score">Vide sans aucun point.</param>
public sealed record LiveRecordResponse(int? Score);

public static class GetLiveRecordEndpoint
{
    public static async Task<LiveTurn> LoadAsync(LiveGate gate, CancellationToken ct) => new(await gate.CheckAsync(ct));

    public static ProblemDetails Validate(LiveTurn turn) => LiveProblems.For(turn);

    /// <summary><c>GET /api/live/record</c> : son record, lu à l'ouverture de l'écran.</summary>
    [NonTransactional]
    [Authorize]
    [WolverineGet("/api/live/record", OperationId = "getLiveRecord")]
    [EnableRateLimiting(RateLimitPolicies.LivePlay)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    public static async Task<LiveRecordResponse> Get(ILiveResultStore results, ICurrentPlayer current, CancellationToken ct) =>
        new(await results.FindRecordAsync(current.PlayerId!.Value, ct));
}

public static class GetLiveStandingsEndpoint
{
    public static async Task<LiveTurn> LoadAsync(LiveGate gate, CancellationToken ct) => new(await gate.CheckAsync(ct));

    public static ProblemDetails Validate(LiveTurn turn) => LiveProblems.For(turn);

    /// <summary><c>GET /api/live/standings</c> : les classements de fin de partie ; vides pour qui n'a pas de partie finie.</summary>
    [NonTransactional]
    [Authorize]
    [WolverineGet("/api/live/standings", OperationId = "getLiveStandings")]
    [EnableRateLimiting(RateLimitPolicies.LivePlay)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    public static Task<LiveStandingsResponse> Get(LiveStandingsReader standings, CancellationToken ct) => standings.ReadAsync(ct);
}

public static class BoardLiveEndpoint
{
    public static Task<LiveTurn> LoadAsync(LiveGate gate, CancellationToken ct) => gate.BoardAsync(ct);

    public static ProblemDetails Validate(LiveTurn turn) => LiveProblems.For(turn);

    /// <summary><c>POST /api/live/board</c> : monter. Déjà à bord, le trajet continue ; trajet terminé, un nouveau commence. Un morceau en cours se joue sans lui : il part au suivant.</summary>
    [NonTransactional]
    [Authorize]
    [WolverinePost("/api/live/board", OperationId = "boardLive")]
    [EnableRateLimiting(RateLimitPolicies.LivePlay)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    public static LiveStateResponse Post(LiveStateReader reader) => reader.Read();
}

public static class ListenLiveEndpoint
{
    public static Task<LiveTurn> LoadAsync(ListenLive request, LiveGate gate, CancellationToken ct) =>
        gate.EnterAsync((train, playerId, now) => train.Listen(playerId, request.StopNumber, request.ListenedSeconds, now), ct);

    public static ProblemDetails Validate(LiveTurn turn) => LiveProblems.For(turn);

    /// <summary><c>POST /api/live/listening</c> : note le palier écouté, le plancher d'écoute du morceau (piège 35).</summary>
    [NonTransactional]
    [Authorize]
    [WolverinePost("/api/live/listening", OperationId = "listenLive")]
    [EnableRateLimiting(RateLimitPolicies.LivePlay)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    [EmptyResponse]
    public static void Post(ListenLive request)
    {
        // Déjà noté par LoadAsync, sous le verrou du train.
    }
}

public static class AnswerLiveEndpoint
{
    public static Task<LiveTurn> LoadAsync(AnswerLive request, LiveGate gate, IAnswerMatcher matcher, IRoundRules rules, CancellationToken ct) =>
        gate.EnterAsync(
            (train, playerId, now) => train.Answer(playerId, request.StopNumber, request.ListenedSeconds, request.Artist, request.Title, matcher, rules.Scoring, now), ct);

    public static ProblemDetails Validate(LiveTurn turn) => LiveProblems.For(turn);

    /// <summary><c>POST /api/live/answers</c> : répond au morceau en cours, une seule fois. La réponse rend l'état, résultat compris ; le texte saisi n'est ni gardé ni journalisé.</summary>
    [NonTransactional]
    [Authorize]
    [WolverinePost("/api/live/answers", OperationId = "answerLive")]
    [EnableRateLimiting(RateLimitPolicies.LivePlay)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    public static LiveStateResponse Post(AnswerLive request, LiveStateReader reader) => reader.Read();
}

public static class HintLiveEndpoint
{
    public static Task<LiveTurn> LoadAsync(HintLive request, LiveGate gate, LiveRules rules, CancellationToken ct) =>
        gate.EnterAsync((train, playerId, now) => train.TakeHint(playerId, request.StopNumber, rules.HintUnlockSeconds, rules.HintsPerTrip, now), ct);

    public static ProblemDetails Validate(LiveTurn turn) => LiveProblems.For(turn);

    /// <summary>
    /// <c>POST /api/live/hints</c> : prend l'indice du morceau en cours (piège 55). La réponse rend l'état, indice compris ; les autres joueurs n'en savent rien
    /// et aucun point n'est retiré.
    /// </summary>
    [NonTransactional]
    [Authorize]
    [WolverinePost("/api/live/hints", OperationId = "hintLive")]
    [EnableRateLimiting(RateLimitPolicies.LivePlay)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    public static LiveStateResponse Post(HintLive request, LiveStateReader reader) => reader.Read();
}

public static class ReactLiveEndpoint
{
    public static Task<LiveTurn> LoadAsync(ReactLive request, LiveGate gate, LiveRules rules, CancellationToken ct) =>
        gate.EnterAsync((train, playerId, _) => train.React(playerId, request.StopNumber, request.Reaction, rules.RevealTogether), ct);

    public static ProblemDetails Validate(LiveTurn turn) => LiveProblems.For(turn);

    /// <summary><c>POST /api/live/reactions</c> : réagit au morceau, une fois son résultat connu ; les autres la voient. Ni gardée en base, ni journalisée.</summary>
    [NonTransactional]
    [Authorize]
    [WolverinePost("/api/live/reactions", OperationId = "reactLive")]
    [EnableRateLimiting(RateLimitPolicies.LivePlay)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    public static LiveStateResponse Post(ReactLive request, LiveStateReader reader) => reader.Read();
}

public static class VoteLiveEndpoint
{
    public static Task<LiveTurn> LoadAsync(VoteLive request, LiveBallot ballot, CancellationToken ct) => ballot.VoteAsync(request.StopNumber, request.Vote, ct);

    public static ProblemDetails Validate(LiveTurn turn) => LiveProblems.For(turn);

    /// <summary><c>POST /api/live/votes</c> : vote sur le morceau une fois son résultat connu, et peut changer d'avis tant que ce morceau est celui du train. Seul le compteur du morceau est gardé.</summary>
    [NonTransactional]
    [Authorize]
    [WolverinePost("/api/live/votes", OperationId = "voteLive")]
    [EnableRateLimiting(RateLimitPolicies.LivePlay)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    public static LiveStateResponse Post(VoteLive request, LiveStateReader reader) => reader.Read();
}

public static class LeaveLiveEndpoint
{
    public static Task<LiveTurn> LoadAsync(LiveGate gate, CancellationToken ct) => gate.LeaveAsync(ct);

    public static ProblemDetails Validate(LiveTurn turn) => LiveProblems.For(turn);

    /// <summary><c>POST /api/live/leave</c> : descendre. Le trajet est oublié et plus personne ne l'attend ; sans effet s'il n'était pas à bord.</summary>
    [NonTransactional]
    [Authorize]
    [WolverinePost("/api/live/leave", OperationId = "leaveLive")]
    [EnableRateLimiting(RateLimitPolicies.LivePlay)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    [EmptyResponse]
    public static void Post()
    {
        // Déjà fait par LoadAsync, sous le verrou du train.
    }
}
