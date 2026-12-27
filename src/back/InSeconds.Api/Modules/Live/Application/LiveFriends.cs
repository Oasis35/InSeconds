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
    private readonly ILogger<LiveFriends> _logger;
    private readonly ITimer _sweep;

    public LiveFriends(TimeProvider time, ILogger<LiveFriends> logger)
    {
        (_time, _logger) = (time, logger);
        // Même sans plus aucune demande, rien ne reste d'un joueur parti ou d'un compte supprimé.
        _sweep = time.CreateTimer(_ => Forget(), null, Freshness, Freshness);
    }

    /// <summary>Les joueurs qui partagent un groupe avec lui, tels que lus à sa dernière demande.</summary>
    public IReadOnlySet<Guid> Of(Guid playerId) => _known.TryGetValue(playerId, out var known) ? known.Friends : None;

    /// <summary>Une base qui ne répond pas ne ferme pas le live pour autant : la dernière liste connue reste, sinon personne n'est distingué.</summary>
    public async Task RefreshAsync(Guid playerId, IGroupMemberships groups, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(groups);
        var now = _time.GetUtcNow();
        if (_known.TryGetValue(playerId, out var known) && now - known.ReadAt < Freshness)
            return;
        try
        {
            var friends = (await groups.ListOfAsync(playerId, ct)).SelectMany(g => g.MemberIds).Where(id => id != playerId).ToHashSet();
            _known[playerId] = new Known(friends, now);
        }
        catch (Exception exception) when (!ct.IsCancellationRequested)
        {
            LiveLog.FriendsUnavailable(_logger, exception);
        }
    }

    /// <summary>Le joueur quitte le live : sa liste ne sert plus.</summary>
    public void Forget(Guid playerId) => _known.TryRemove(playerId, out _);

    public void Dispose() => _sweep.Dispose();

    private void Forget()
    {
        var limit = _time.GetUtcNow() - LiveTrain.ForgottenAfter;
        foreach (var entry in _known)
        {
            // La paire entière : une liste relue à l'instant n'est pas emportée avec l'ancienne.
            if (entry.Value.ReadAt <= limit)
                _known.TryRemove(entry);
        }
    }

    private sealed record Known(IReadOnlySet<Guid> Friends, DateTimeOffset ReadAt);
}
