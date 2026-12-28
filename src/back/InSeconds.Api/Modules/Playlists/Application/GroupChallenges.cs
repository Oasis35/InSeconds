using InSeconds.Api.Infrastructure.Time;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.Api.Modules.Social.Contracts;
using InSeconds.Infrastructure.RateLimiting;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Playlists.Application;

/// <summary>Le défi de groupe ouvert : le groupe et sa fin (minuit UTC). Rien d'autre : ni membre, ni classement.</summary>
public sealed record GroupChallengeResponse(int GroupId, string GroupName, DateTimeOffset ExpiresAt);

/// <summary>
/// Ce que « Défier ce groupe » a trouvé : le droit du joueur, son défi, son groupe (rien si le groupe n'existe pas ou s'il n'en est pas membre : un groupe
/// reste privé, même refus) et si ce groupe a déjà un défi actif.
/// </summary>
public sealed record GroupChallengeOpening(Guid PlayerId, bool Allowed, Challenge? Challenge, MemberGroup? Group, bool GroupBusy, GroupChallenge? Completed = null);

public static class OpenGroupChallengeEndpoint
{
    /// <summary>
    /// Dans la transaction de Wolverine : le verrou du groupe est pris avant de lire, les défis périmés du groupe sont marqués clos tout de suite, puis on
    /// regarde s'il en reste un actif. Deux ouvertures simultanées se suivent : la seconde voit la première validée.
    /// </summary>
    public static async Task<GroupChallengeOpening> LoadAsync(
        string code, int groupId, ICurrentPlayer current, PlaylistsAccess playlistsAccess, IChallengeStore challenges, IGroupMemberships groups,
        IGroupChallengeStore store, IPlaylistPlayQueries plays, TimeProvider time, CancellationToken ct)
    {
        var playerId = current.PlayerId!.Value;
        // Le accès au mode est relu en base : tant que le mode est en test, proposer un défi à un groupe lui est réservé.
        if (!await playlistsAccess.AllowsAsync(playerId, ct))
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
        var active = await store.FindActiveOfGroupAsync(group.GroupId, now, ct);
        // Un défi que tout le groupe a joué est terminé : le groupe peut en recevoir un autre tout de suite, et celui-ci est clos à l'ouverture du suivant (Post).
        var complete = active is not null && (await plays.FinishedScoresAsync(active.ChallengeId, group.MemberIds, null, ct)).Count >= group.MemberIds.Count;
        return new GroupChallengeOpening(playerId, true, challenge, group, active is not null && !complete, complete ? active : null);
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
    /// <c>POST /api/playlists/{code}/groups/{groupId}</c> : « Défier ce groupe » : propose ce défi à un groupe dont le joueur est membre, par son créateur seulement (accès au
    /// mode). Le défi dure jusqu'à minuit UTC à la fin du jour d'ouverture plus <c>Playlists:GroupChallengeDays</c> jours ; un groupe n'a qu'un défi ouvert à la fois
    /// (409 <c>playlists.group_challenge_active</c>), mais un défi que tout le groupe a joué est terminé : le nouveau le remplace tout de suite. 404 <c>playlists.challenge_not_found</c> (défi inconnu ou d'un autre) ou <c>playlists.group_not_found</c> (groupe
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
        opening.Completed?.End(now);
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

/// <summary>Une ligne du classement du défi de groupe : le pseudo (les membres se connaissent), le score, la place (les égalités partagent la meilleure) et si c'est le joueur qui regarde.</summary>
public sealed record GroupRankEntry(string Pseudo, int Score, int Rank, bool IsMe);

/// <summary>
/// Le défi de groupe tel qu'un **membre** du groupe le voit sur le lien : le groupe, la fin, combien ont joué, et le classement avec les pseudos
/// **seulement une fois sa propre partie terminée** (<c>null</c> avant : comme « Aujourd'hui » du groupe, les scores des autres ne se lisent pas avant de
/// jouer). Rien de cela n'existe pour qui n'est pas membre : le lien reste le lien ordinaire.
/// </summary>
public sealed record GroupChallengeView(string GroupName, DateTimeOffset ExpiresAt, int MemberCount, int PlayedCount, IReadOnlyList<GroupRankEntry>? Ranking);

/// <summary>
/// Le serveur décide de ce que voit le spectateur : un groupe reste privé (piège 31 pour les scores, règle des groupes pour les pseudos). Pas de joueur
/// (invité sans groupe, déconnecté), un joueur hors du groupe, un défi non proposé ou un défi de groupe terminé : <c>null</c>, aucune trace du groupe.
/// </summary>
public sealed class GroupChallengeViewer(IGroupMemberships groups, IGroupChallengeStore store, IPlaylistPlayQueries plays, IPlayerDirectory players, TimeProvider time)
{
    public async Task<GroupChallengeView?> ForAsync(Challenge challenge, Guid? viewerId, CancellationToken ct)
    {
        if (viewerId is not { } viewer)
            return null;
        var mine = await groups.ListOfAsync(viewer, ct);
        if (mine.Count == 0)
            return null;
        var active = await store.ListActiveAsync(challenge.Id, [.. mine.Select(g => g.GroupId)], time.GetUtcNow(), ct);
        if (active.Count == 0)
            return null;
        // Plusieurs groupes du joueur ont reçu ce défi : le plus récemment proposé.
        var group = mine.Single(g => g.GroupId == active[0].GroupId);
        var scores = await plays.FinishedScoresAsync(challenge.Id, group.MemberIds, null, ct);
        IReadOnlyList<GroupRankEntry>? ranking = null;
        if (scores.ContainsKey(viewer))
        {
            var pseudos = await players.GetPseudosAsync([.. scores.Keys], ct);
            ranking = [.. scores.Where(s => pseudos.ContainsKey(s.Key)).OrderByDescending(s => s.Value).ThenBy(s => pseudos[s.Key], StringComparer.OrdinalIgnoreCase)
                .Select(s => new GroupRankEntry(pseudos[s.Key], s.Value, 1 + scores.Values.Count(v => v > s.Value), s.Key == viewer))];
        }
        return new GroupChallengeView(group.Name, active[0].ExpiresAt, group.MemberIds.Count, scores.Count, ranking);
    }
}

/// <summary>Un groupe du créateur, tel que « Défier un groupe » le propose : <c>Busy</c> si le groupe a déjà un défi en cours, <c>Proposed</c> si c'est justement celui-ci.</summary>
public sealed record CreatorGroup(int GroupId, string Name, bool Busy, bool Proposed);

public sealed record CreatorGroupsResponse(IReadOnlyList<CreatorGroup> Groups);

public sealed record CreatorGroupsLoad(bool Allowed, Challenge? Challenge, CreatorGroupsResponse? Groups);

public static class GetCreatorGroupsEndpoint
{
    public static async Task<CreatorGroupsLoad> LoadAsync(
        string code, ICurrentPlayer current, PlaylistsAccess playlistsAccess, IChallengeStore challenges, IGroupMemberships groups, IGroupChallengeStore store, IPlaylistPlayQueries plays,
        TimeProvider time, CancellationToken ct)
    {
        var playerId = current.PlayerId!.Value;
        if (!await playlistsAccess.AllowsAsync(playerId, ct))
            return new CreatorGroupsLoad(false, null, null);
        var challenge = ChallengeCode.Normalize(code) is { } normalized ? await challenges.FindByCodeAsync(normalized, ct) : null;
        if (challenge is null || challenge.CreatorId != playerId)
            return new CreatorGroupsLoad(true, null, null);
        var mine = await groups.ListOfAsync(playerId, ct);
        var active = mine.Count == 0 ? new Dictionary<int, int>() : await store.ActiveChallengeByGroupAsync([.. mine.Select(g => g.GroupId)], time.GetUtcNow(), ct);
        var groupsOut = new List<CreatorGroup>();
        foreach (var group in mine)
        {
            // « Occupé » : un défi ouvert dont quelqu'un n'a pas encore joué (si tout le groupe a joué, il est terminé).
            var busy = active.TryGetValue(group.GroupId, out var activeChallenge)
                && (await plays.FinishedScoresAsync(activeChallenge, group.MemberIds, null, ct)).Count < group.MemberIds.Count;
            groupsOut.Add(new CreatorGroup(group.GroupId, group.Name, busy, active.GetValueOrDefault(group.GroupId) == challenge.Id));
        }
        return new CreatorGroupsLoad(true, challenge, new CreatorGroupsResponse(groupsOut));
    }

    public static ProblemDetails Validate(CreatorGroupsLoad load) => load switch
    {
        { Allowed: false } => PlaylistsProblems.NotAllowed(),
        { Challenge: null } => PlaylistsProblems.ChallengeNotFound(),
        _ => WolverineContinue.NoProblems,
    };

    /// <summary>
    /// <c>GET /api/playlists/{code}/groups</c> : les groupes du créateur de ce défi (les siens seulement : un groupe reste privé), pour choisir à qui le proposer en fin de partie ;
    /// chacun dit s'il a déjà un défi en cours et si c'est celui-ci. Accès au mode ; défi inconnu ou d'un autre : 404.
    /// </summary>
    [Authorize]
    [WolverineGet("/api/playlists/{code}/groups", OperationId = "getPlaylistCreatorGroups")]
    [EnableRateLimiting(RateLimitPolicies.PlaylistsPlay)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    public static CreatorGroupsResponse Get([NotBody] CreatorGroupsLoad load) => load.Groups!;
}

/// <summary>
/// Un défi de groupe que ce joueur peut jouer ou suivre, tel que l'accueil le dit : le lien, le titre, qui défie (le pseudo du créateur), le groupe, combien ont
/// joué, la fin, et la partie du joueur (score et place parmi le groupe) une fois terminée. Sert aussi au suivi : <c>IsMine</c> (c'est le défi qu'il a envoyé), <c>GroupId</c> (pour
/// le détail et l'annulation), <c>EndedAt</c> (clos ou arrivé à sa date de fin : rendu seulement pour les <see cref="GroupChallenge.FollowedEndedDays"/> derniers jours) et <c>IsActive</c>.
/// <c>PlayedBy</c> : sur un défi qu'il a envoyé, une fois sa propre partie terminée (comme le détail), les pseudos des **autres** membres qui l'ont fini, par ordre alphabétique, sans aucun score
/// (la cloche de l'accueil) ; vide sinon.
/// </summary>
public sealed record GroupChallengeAlert(
    string Code, string Title, string? CreatorPseudo, string GroupName, int MemberCount, int PlayedCount, DateTimeOffset ExpiresAt, int? MyScore, int? MyRank,
    int GroupId, bool IsMine, bool IsActive, DateTimeOffset? EndedAt, IReadOnlyList<string> PlayedBy);

public sealed record GroupChallengeAlertsResponse(IReadOnlyList<GroupChallengeAlert> Challenges);

/// <summary>Droit du joueur et ses défis de groupe ouverts ou récemment terminés : vide pour un joueur sans groupe.</summary>
public sealed record GroupChallengeAlertsLoad(bool Allowed, IReadOnlyList<GroupChallengeAlert> Challenges);

public static class GetGroupChallengeAlertsEndpoint
{
    /// <summary>
    /// Les défis de groupe des groupes **de ce joueur** seulement (un groupe reste privé) : les ouverts, et ceux terminés ou clos depuis moins de
    /// <see cref="GroupChallenge.FollowedEndedDays"/> jours. Y compris ceux qu'il a envoyés (<c>IsMine</c>) : c'est son suivi. Accès au mode, comme tout le mode tant qu'il est en test.
    /// </summary>
    public static async Task<GroupChallengeAlertsLoad> LoadAsync(
        ICurrentPlayer current, PlaylistsAccess playlistsAccess, IGroupMemberships groups, IGroupChallengeStore store, IChallengeStore challenges, IPlaylistPlayQueries plays,
        IPlayerDirectory players, IPlaylistTitleMasks masks, TimeProvider time, CancellationToken ct)
    {
        var playerId = current.PlayerId!.Value;
        if (!await playlistsAccess.AllowsAsync(playerId, ct))
            return new GroupChallengeAlertsLoad(false, []);
        var mine = await groups.ListOfAsync(playerId, ct);
        if (mine.Count == 0)
            return new GroupChallengeAlertsLoad(true, []);
        var now = time.GetUtcNow();
        var open = await store.ListFollowedOfGroupsAsync([.. mine.Select(g => g.GroupId)], now, now.AddDays(-GroupChallenge.FollowedEndedDays), ct);
        var found = new List<(Challenge Challenge, GroupChallenge Open, MemberGroup Group)>();
        foreach (var groupChallenge in open)
        {
            var challenge = await challenges.FindAsync(groupChallenge.ChallengeId, ct);
            var group = mine.FirstOrDefault(g => g.GroupId == groupChallenge.GroupId);
            if (challenge is null || group is null)
                continue;
            found.Add((challenge, groupChallenge, group));
        }
        // Les créateurs, et les membres des groupes où ce joueur a envoyé un défi (leurs prénoms sont dits à lui seul).
        var pseudos = await players.GetPseudosAsync(
            [.. found.Select(f => f.Challenge.CreatorId).Concat(found.Where(f => f.Challenge.CreatorId == playerId).SelectMany(f => f.Group.MemberIds)).Distinct()], ct);
        var masked = await masks.AmongAsync([.. found.Select(f => f.Challenge.PlaylistId)], ct);
        var alerts = new List<GroupChallengeAlert>();
        foreach (var (challenge, groupChallenge, group) in found)
        {
            // Le classement d'un défi terminé est figé à sa fin : une partie jouée après n'y entre pas.
            var scores = await plays.FinishedScoresAsync(challenge.Id, group.MemberIds, groupChallenge.EndedOrExpiredAt(now), ct);
            int? myScore = scores.TryGetValue(playerId, out var score) ? score : null;
            int? myRank = myScore is { } mineScore ? 1 + scores.Values.Count(v => v > mineScore) : null;
            // Le pseudo du créateur n'est dit qu'au groupe dont il est encore membre.
            var pseudo = group.MemberIds.Contains(challenge.CreatorId) ? pseudos.GetValueOrDefault(challenge.CreatorId) : null;
            string[] playedBy = challenge.CreatorId == playerId && myScore is not null
                ? [.. scores.Keys.Where(id => id != playerId && pseudos.ContainsKey(id)).Select(id => pseudos[id]).Order(StringComparer.OrdinalIgnoreCase)]
                : [];
            alerts.Add(new GroupChallengeAlert(
                challenge.Code, ShownPlaylist.Of(challenge.PlaylistTitle, null, masked.Contains(challenge.PlaylistId)).Title, pseudo, group.Name, group.MemberIds.Count, scores.Count, groupChallenge.ExpiresAt, myScore, myRank,
                group.GroupId, challenge.CreatorId == playerId, groupChallenge.IsOpen(now, scores.Count, group.MemberIds.Count), groupChallenge.EndedOrExpiredAt(now), playedBy));
        }
        // Les défis ouverts, et les plus récents des terminés (l'historique) : le plus ancien au-delà du plafond n'est pas rendu.
        var endedKept = 0;
        return new GroupChallengeAlertsLoad(true, [.. alerts.Where(a => a.IsActive || ++endedKept <= GroupChallenge.MaxEndedFollowed)]);
    }

    public static ProblemDetails Validate(GroupChallengeAlertsLoad load) => load.Allowed ? WolverineContinue.NoProblems : PlaylistsProblems.NotAllowed();

    /// <summary>
    /// <c>GET /api/playlists/group-challenges</c> : les défis de groupe que ce joueur peut jouer ou suivre, du plus récent au plus ancien (« Tes défis » et la cloche de l'accueil,
    /// l'onglet « Défis de groupe » de « Tes playlists » et le point de l'onglet Groupes). Seuls ses groupes comptent ; rien n'est rendu d'un groupe dont il n'est pas membre.
    /// Accès au mode (403 sinon).
    /// </summary>
    [Authorize]
    [WolverineGet("/api/playlists/group-challenges", OperationId = "getPlaylistGroupChallenges")]
    [EnableRateLimiting(RateLimitPolicies.PlaylistsPlay)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    public static GroupChallengeAlertsResponse Get([NotBody] GroupChallengeAlertsLoad load) => new(load.Challenges);
}

/// <summary>Un membre du groupe dans le suivi du créateur : son pseudo (les membres se connaissent), s'il a fini sa partie et son score, et si c'est le créateur lui-même.</summary>
public sealed record GroupMemberProgress(string Pseudo, bool Played, int? Score, bool IsMe);

/// <summary>
/// Le suivi d'un défi de groupe, vu par n'importe quel membre du groupe (le créateur ou un joueur) : le groupe, les dates, combien ont joué et, **seulement une fois sa propre
/// partie terminée**, chaque membre avec son état (<c>null</c> avant : les scores des autres ne se lisent pas avant de jouer). <c>IsMine</c> : c'est le défi qu'il a envoyé
/// (lui seul peut l'annuler). Jamais « en cours » : on ne dit pas qu'un ami joue en ce moment.
/// </summary>
public sealed record GroupChallengeDetail(
    string GroupName, DateTimeOffset ExpiresAt, DateTimeOffset? EndedAt, bool IsActive, bool IsMine, int MemberCount, int PlayedCount, IReadOnlyList<GroupMemberProgress>? Members);

public sealed record GroupChallengeDetailLoad(bool Allowed, Challenge? Challenge, MemberGroup? Group, GroupChallenge? GroupChallenge, GroupChallengeDetail? Detail);

public static class GetGroupChallengeDetailEndpoint
{
    public static async Task<GroupChallengeDetailLoad> LoadAsync(
        string code, int groupId, ICurrentPlayer current, PlaylistsAccess playlistsAccess, IChallengeStore challenges, IGroupMemberships groups, IGroupChallengeStore store,
        IPlaylistPlayQueries plays, IPlayerDirectory players, TimeProvider time, CancellationToken ct)
    {
        var playerId = current.PlayerId!.Value;
        if (!await playlistsAccess.AllowsAsync(playerId, ct))
            return new GroupChallengeDetailLoad(false, null, null, null, null);
        var challenge = ChallengeCode.Normalize(code) is { } normalized ? await challenges.FindByCodeAsync(normalized, ct) : null;
        // Défi inconnu : 404. Un groupe reste privé : qui n'en est pas membre reçoit le même 404 que pour un groupe inconnu (plus bas).
        if (challenge is null)
            return new GroupChallengeDetailLoad(true, null, null, null, null);
        var group = await groups.FindForMemberAsync(groupId, playerId, ct);
        if (group is null)
            return new GroupChallengeDetailLoad(true, challenge, null, null, null);
        var groupChallenge = await store.FindAsync(challenge.Id, groupId, ct);
        if (groupChallenge is null)
            return new GroupChallengeDetailLoad(true, challenge, group, null, null);
        var now = time.GetUtcNow();
        var scores = await plays.FinishedScoresAsync(challenge.Id, group.MemberIds, groupChallenge.EndedOrExpiredAt(now), ct);
        IReadOnlyList<GroupMemberProgress>? members = null;
        if (scores.ContainsKey(playerId))
        {
            var pseudos = await players.GetPseudosAsync(group.MemberIds, ct);
            members = [.. group.MemberIds.Where(pseudos.ContainsKey).Select(id => new GroupMemberProgress(pseudos[id], scores.ContainsKey(id), scores.TryGetValue(id, out var score) ? score : null, id == playerId))
                .OrderByDescending(m => m.Played).ThenByDescending(m => m.Score).ThenBy(m => m.Pseudo, StringComparer.OrdinalIgnoreCase)];
        }
        var detail = new GroupChallengeDetail(group.Name, groupChallenge.ExpiresAt, groupChallenge.EndedOrExpiredAt(now), groupChallenge.IsOpen(now, scores.Count, group.MemberIds.Count), challenge.CreatorId == playerId, group.MemberIds.Count, scores.Count, members);
        return new GroupChallengeDetailLoad(true, challenge, group, groupChallenge, detail);
    }

    public static ProblemDetails Validate(GroupChallengeDetailLoad load) => load switch
    {
        { Allowed: false } => PlaylistsProblems.NotAllowed(),
        { Challenge: null } => PlaylistsProblems.ChallengeNotFound(),
        { Group: null } => PlaylistsProblems.GroupNotFound(),
        { GroupChallenge: null } => PlaylistsProblems.GroupChallengeNotFound(),
        _ => WolverineContinue.NoProblems,
    };

    /// <summary>
    /// <c>GET /api/playlists/{code}/groups/{groupId}</c> : le défi de ce groupe, pour tout membre du groupe (accès au mode, 403 sinon) : défi inconnu
    /// 404 <c>playlists.challenge_not_found</c> ; groupe inconnu ou dont il n'est pas (ou plus) membre 404 <c>playlists.group_not_found</c> (le même pour un groupe privé) ; défi jamais proposé à ce groupe 404
    /// <c>playlists.group_challenge_not_found</c>. Lecture seule, rien n'est stocké.
    /// </summary>
    [Authorize]
    [WolverineGet("/api/playlists/{code}/groups/{groupId}", OperationId = "getPlaylistGroupChallengeDetail")]
    [EnableRateLimiting(RateLimitPolicies.PlaylistsPlay)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    public static GroupChallengeDetail Get([NotBody] GroupChallengeDetailLoad load) => load.Detail!;
}
