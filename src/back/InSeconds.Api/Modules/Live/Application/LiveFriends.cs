using System.Collections.Concurrent;
using InSeconds.Api.Modules.Live.Domain;
using InSeconds.Api.Modules.Social.Contracts;

namespace InSeconds.Api.Modules.Live.Application;

/// <summary>
/// Les amis de groupe de chaque joueur du live, gardés en mémoire : relus en base une fois par minute au plus, **avant** le verrou du train, puis lisibles
/// sans attendre (l'état d'un joueur se compose sous ce verrou, et le direct le compose sans demande). Des identifiants seulement, jamais un pseudo.
/// </summary>
public sealed class LiveFriends : IDisposable
{
    /// <summary>Un groupe rejoint ou quitté se voit au plus tard après ce délai.</summary>
    public static readonly TimeSpan Freshness = TimeSpan.FromMinutes(1);

    private static readonly IReadOnlySet<Guid> None = new HashSet<Guid>();

    private readonly ConcurrentDictionary<Guid, Known> _known = new();
    private readonly TimeProvider _time;
    private readonly ITimer _sweep;

    public LiveFriends(TimeProvider time)
    {
        _time = time;
        // Même sans plus aucune demande, rien ne reste d'un joueur parti ou d'un compte supprimé.
        _sweep = time.CreateTimer(_ => Forget(), null, Freshness, Freshness);
    }

    /// <summary>Les joueurs qui partagent un groupe avec lui, tels que lus à sa dernière demande.</summary>
    public IReadOnlySet<Guid> Of(Guid playerId) => _known.TryGetValue(playerId, out var known) ? known.Friends : None;

    public async Task RefreshAsync(Guid playerId, IGroupMemberships groups, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(groups);
        var now = _time.GetUtcNow();
        if (_known.TryGetValue(playerId, out var known) && now - known.ReadAt < Freshness)
            return;
        var friends = (await groups.ListOfAsync(playerId, ct)).SelectMany(g => g.MemberIds).Where(id => id != playerId).ToHashSet();
        _known[playerId] = new Known(friends, now);
    }

    public void Dispose() => _sweep.Dispose();

    private void Forget()
    {
        var limit = _time.GetUtcNow() - LiveTrain.ForgottenAfter;
        foreach (var (playerId, known) in _known)
        {
            if (known.ReadAt <= limit)
                _known.TryRemove(playerId, out _);
        }
    }

    private sealed record Known(IReadOnlySet<Guid> Friends, DateTimeOffset ReadAt);
}
