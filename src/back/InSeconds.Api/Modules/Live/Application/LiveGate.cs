using InSeconds.Api.Modules.Live.Domain;
using InSeconds.Api.Modules.Players.Contracts;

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
public sealed class LiveGate(LiveRules rules, ICurrentPlayer current, IPlayerPermissions permissions, IPlayerDirectory players, LiveStation station)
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
        return new LiveTurn(access, station.Visit((train, now) =>
        {
            train.Board(playerId, pseudo, now, rules.RevealTogether);
            return LiveRefusal.None;
        }));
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
}
