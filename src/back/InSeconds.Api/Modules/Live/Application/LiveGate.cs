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
public sealed class LiveGate(LiveRules rules, ICurrentPlayer current, IPlayerPermissions permissions, LiveStation station)
{
    public async Task<LiveAccess> CheckAsync(CancellationToken ct)
    {
        if (!rules.Enabled)
            return LiveAccess.Closed;
        return current.PlayerId is { } playerId && await permissions.HasAsync(playerId, PlayerPermissionKeys.Tester, ct) ? LiveAccess.Open : LiveAccess.NotAllowed;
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
