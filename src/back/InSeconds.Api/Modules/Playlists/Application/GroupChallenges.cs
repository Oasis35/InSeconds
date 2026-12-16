using InSeconds.Api.Infrastructure.Time;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.Api.Modules.Social.Contracts;
using InSeconds.Infrastructure.RateLimiting;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Wolverine;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Playlists.Application;

/// <summary>Le défi de groupe ouvert : le groupe et sa fin (minuit UTC). Rien d'autre : ni membre, ni classement.</summary>
public sealed record GroupChallengeResponse(int GroupId, string GroupName, DateTimeOffset ExpiresAt);

/// <summary>
/// Ce que « Défier ce groupe » a trouvé : le droit du joueur, son défi, son groupe (rien si le groupe n'existe pas ou s'il n'en est pas membre : un groupe
/// reste privé, même refus) et si ce groupe a déjà un défi actif.
/// </summary>
public sealed record GroupChallengeOpening(Guid PlayerId, bool Allowed, Challenge? Challenge, MemberGroup? Group, bool GroupBusy);

public static class OpenGroupChallengeEndpoint
{
    /// <summary>
    /// Dans la transaction de Wolverine : le verrou du groupe est pris avant de lire, les défis périmés du groupe sont marqués clos tout de suite, puis on
    /// regarde s'il en reste un actif. Deux ouvertures simultanées se suivent : la seconde voit la première validée.
    /// </summary>
    public static async Task<GroupChallengeOpening> LoadAsync(
        string code, int groupId, ICurrentPlayer current, IPlayerPermissions permissions, IChallengeStore challenges, IGroupMemberships groups,
        IGroupChallengeStore store, TimeProvider time, CancellationToken ct)
    {
        var playerId = current.PlayerId!.Value;
        // Le droit testeur est relu en base : tant que le mode est en test, proposer un défi à un groupe lui est réservé.
        if (!await permissions.HasAsync(playerId, PlayerPermissionKeys.Tester, ct))
            return new GroupChallengeOpening(playerId, false, null, null, false);
        var challenge = ChallengeCode.Normalize(code) is { } normalized ? await challenges.FindByCodeAsync(normalized, ct) : null;
        if (challenge is null || challenge.CreatorId != playerId)
            return new GroupChallengeOpening(playerId, true, null, null, false);
        var group = await groups.FindForMemberAsync(groupId, playerId, ct);
        if (group is null)
            return new GroupChallengeOpening(playerId, true, challenge, null, false);
        await store.LockGroupAsync(group.GroupId, ct);
        var now = time.GetUtcNow();
        await store.CloseExpiredAsync(now, group.GroupId, ct);
        var busy = await store.FindActiveOfGroupAsync(group.GroupId, now, ct) is not null;
        return new GroupChallengeOpening(playerId, true, challenge, group, busy);
    }

    public static ProblemDetails Validate(GroupChallengeOpening opening) => opening switch
    {
        { Allowed: false } => PlaylistsProblems.NotAllowed(),
        { Challenge: null } => PlaylistsProblems.ChallengeNotFound(),
        { Group: null } => PlaylistsProblems.GroupNotFound(),
        { GroupBusy: true } => PlaylistsProblems.GroupChallengeActive(),
        _ => WolverineContinue.NoProblems,
    };

    /// <summary>
    /// <c>POST /api/playlists/{code}/groups/{groupId}</c> : « Défier ce groupe » : propose ce défi à un groupe dont le joueur est membre, par son créateur seulement (droit
    /// testeur). Le défi dure jusqu'à minuit UTC à la fin du jour d'ouverture plus <c>Playlists:GroupChallengeDays</c> jours ; un groupe n'a qu'un défi actif à la fois
    /// (409 <c>playlists.group_challenge_active</c>). 404 <c>playlists.challenge_not_found</c> (défi inconnu ou d'un autre) ou <c>playlists.group_not_found</c> (groupe
    /// inconnu ou dont le joueur n'est pas membre, sans distinction). Rien n'est envoyé aux membres : ils le voient dans l'appli.
    /// </summary>
    [Authorize]
    [WolverinePost("/api/playlists/{code}/groups/{groupId}", OperationId = "openPlaylistGroupChallenge")]
    [EnableRateLimiting(RateLimitPolicies.PlaylistsWrite)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    public static GroupChallengeResponse Post([NotBody] GroupChallengeOpening opening, IGroupChallengeStore store, PlaylistsRules rules, IGameCalendar calendar)
    {
        var now = calendar.Now;
        // Minuit UTC à la fin du dernier jour : le jour d'ouverture compte pour un, puis GroupChallengeDays jours pleins.
        var expiresAt = calendar.StartOf(calendar.Today.AddDays(rules.GroupChallengeDays + 1));
        store.Add(GroupChallenge.Create(opening.Challenge!.Id, opening.Group!.GroupId, now, expiresAt));
        return new GroupChallengeResponse(opening.Group.GroupId, opening.Group.Name, expiresAt);
    }
}

/// <summary>Ce que « Clore » a trouvé : le défi (à ce joueur ou non) et son défi de groupe pour ce groupe.</summary>
public sealed record GroupChallengeClosing(Challenge? Challenge, GroupChallenge? GroupChallenge);

public static class EndGroupChallengeEndpoint
{
    public static async Task<GroupChallengeClosing> LoadAsync(
        string code, int groupId, ICurrentPlayer current, IChallengeStore challenges, IGroupChallengeStore store, CancellationToken ct)
    {
        var playerId = current.PlayerId!.Value;
        var challenge = ChallengeCode.Normalize(code) is { } normalized ? await challenges.FindByCodeAsync(normalized, ct) : null;
        // Seul le créateur du défi clôt : un autre code, ou le code d'un autre, répond pareil (404).
        if (challenge is null || challenge.CreatorId != playerId)
            return new GroupChallengeClosing(null, null);
        return new GroupChallengeClosing(challenge, await store.FindAsync(challenge.Id, groupId, ct));
    }

    public static ProblemDetails Validate(GroupChallengeClosing closing) => closing switch
    {
        { Challenge: null } => PlaylistsProblems.ChallengeNotFound(),
        { GroupChallenge: null } => PlaylistsProblems.GroupChallengeNotFound(),
        _ => WolverineContinue.NoProblems,
    };

    /// <summary>
    /// <c>POST /api/playlists/{code}/groups/{groupId}/end</c> : le créateur clôt le défi de son groupe avant la fin prévue : les scores restent lisibles, plus aucune
    /// partie n'entre dans le classement du groupe. Sans effet (204) sur un défi déjà clos ou terminé. 404 <c>playlists.challenge_not_found</c> ou
    /// <c>playlists.group_challenge_not_found</c>.
    /// </summary>
    [Authorize]
    [WolverinePost("/api/playlists/{code}/groups/{groupId}/end", OperationId = "endPlaylistGroupChallenge")]
    [EnableRateLimiting(RateLimitPolicies.PlaylistsWrite)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    [EmptyResponse]
    public static void Post([NotBody] GroupChallengeClosing closing, TimeProvider time) => closing.GroupChallenge!.End(time.GetUtcNow());
}

/// <summary>Marque comme clos les défis de groupe arrivés à leur date de fin (tâche de nuit des défis sur playlist). Rend leur nombre.</summary>
public sealed record CloseExpiredGroupChallenges;

public static class CloseExpiredGroupChallengesHandler
{
    public static async Task<int> Handle(CloseExpiredGroupChallenges command, IGroupChallengeStore store, TimeProvider time, ILogger<CloseExpiredGroupChallenges> logger, CancellationToken ct)
    {
        var count = await store.CloseExpiredAsync(time.GetUtcNow(), null, ct);
        PlaylistsLog.GroupChallengesClosed(logger, count);
        return count;
    }
}
