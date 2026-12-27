using InSeconds.Api.Modules.Live.Domain;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Api.Modules.Social.Contracts;

namespace InSeconds.Api.Modules.Live.Application;

/// <summary>Qui peut entrer dans le live.</summary>
public enum LiveAccess
{
    Open,

    /// <summary>Le mode est fermé.</summary>
    Closed,

    /// <summary>Le joueur n'a pas le droit testeur.</summary>
    NotAllowed,
}

/// <summary>Ce qu'a donné la demande d'un joueur : l'accès, puis le refus du train s'il y en a un.</summary>
public sealed record LiveTurn(LiveAccess Access, LiveRefusal Refusal = LiveRefusal.None);

/// <summary>La porte du live, commune à ses routes : le mode ouvert, puis le droit testeur (les deux relus à chaque demande).</summary>
public sealed class LiveGate(LiveRules rules, ICurrentPlayer current, IPlayerPermissions permissions, IPlayerDirectory players, LiveFriends friends, IGroupMemberships groups, ILiveResultStore results, LiveStation station)
{
    public Task<LiveAccess> CheckAsync(CancellationToken ct) => CheckAsync(current.PlayerId, ct);

    /// <summary>La même porte pour un joueur qu'on connaît autrement que par la demande (le hub du direct).</summary>
    public async Task<LiveAccess> CheckAsync(Guid? playerId, CancellationToken ct)
    {
        if (!rules.Enabled)
            return LiveAccess.Closed;
        return playerId is { } id && await permissions.HasAsync(id, PlayerPermissionKeys.Tester, ct) ? LiveAccess.Open : LiveAccess.NotAllowed;
    }

    /// <summary>Le joueur monte, sous son pseudo du moment (lu avant le verrou du train). Un testeur a toujours un compte ; effacé à l'instant même, il ne monte pas.</summary>
    public async Task<LiveTurn> BoardAsync(CancellationToken ct)
    {
        var access = await CheckAsync(ct);
        if (access != LiveAccess.Open)
            return new LiveTurn(access);
        var playerId = current.PlayerId!.Value;
        if ((await players.GetPseudosAsync([playerId], ct)).GetValueOrDefault(playerId) is not { } pseudo)
            return new LiveTurn(LiveAccess.NotAllowed);
        await friends.RefreshAsync(playerId, groups, ct);
        var best = await results.FindRecordAsync(playerId, ct) ?? 0;
        return new LiveTurn(access, station.Visit((train, now) =>
        {
            train.Board(playerId, pseudo, now, rules.RevealTogether, best);
            return LiveRefusal.None;
        }));
    }

    /// <summary>
    /// Le joueur relit l'état : son signe de présence, et le moment où ses amis de groupe se relisent. Ses actions (écouter, répondre…) n'attendent pas cette
    /// lecture : une demande de l'état passe toutes les deux secondes.
    /// </summary>
    public async Task<LiveTurn> WatchAsync(CancellationToken ct)
    {
        var turn = await EnterAsync((_, _, _) => LiveRefusal.None, ct);
        if (turn.Access == LiveAccess.Open)
            await friends.RefreshAsync(current.PlayerId!.Value, groups, ct);
        return turn;
    }

    /// <summary>Fait faire quelque chose au joueur dans le train, si la porte est ouverte. Un seul passage sous le verrou : ni la vérification ni l'action ne peuvent être doublées.</summary>
    public async Task<LiveTurn> EnterAsync(Func<LiveTrain, Guid, DateTimeOffset, LiveRefusal> action, CancellationToken ct)
    {
        var access = await CheckAsync(ct);
        if (access != LiveAccess.Open)
            return new LiveTurn(access);
        var playerId = current.PlayerId!.Value;
        return new LiveTurn(access, station.Visit((train, now) =>
        {
            train.See(playerId, now);
            return action(train, playerId, now);
        }));
    }

    /// <summary>Le joueur descend : son trajet et la liste de ses amis sont oubliés.</summary>
    public async Task<LiveTurn> LeaveAsync(CancellationToken ct)
    {
        var turn = await EnterAsync((train, playerId, _) =>
        {
            train.Leave(playerId);
            return LiveRefusal.None;
        }, ct);
        if (turn.Access == LiveAccess.Open)
            friends.Forget(current.PlayerId!.Value);
        return turn;
    }
}

/// <summary>Qui joue, pour l'accueil.</summary>
public sealed class LiveEntryReader(LiveGate gate, ICurrentPlayer current, LiveFriends friends, IGroupMemberships groups, LiveStation station)
{
    /// <summary>
    /// Combien de vrais joueurs (jamais un faux adversaire : l'accueil n'annonce pas du monde qui n'existe pas), et lesquels sont de ses groupes. Ne compte
    /// pas comme une présence.
    /// </summary>
    public async Task<LiveAccessResponse> ReadAsync(CancellationToken ct)
    {
        if (await gate.CheckAsync(ct) != LiveAccess.Open)
            return new LiveAccessResponse(false, 0, []);
        var playerId = current.PlayerId!.Value;
        await friends.RefreshAsync(playerId, groups, ct);
        var known = friends.Of(playerId);
        var riders = station.Look((train, now, timings) => train.RidersFor(playerId, now, timings).Where(r => r.PlayerId is not null).ToList());
        return new LiveAccessResponse(true, riders.Count, [.. riders.Where(r => known.Contains(r.PlayerId!.Value)).Select(r => r.Pseudo)]);
    }
}
