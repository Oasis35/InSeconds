using InSeconds.Api.Modules.Live.Domain;

namespace InSeconds.Api.Modules.Live.Application;

/// <summary>
/// Le seul train de l'API, en mémoire, et le verrou qui le protège : chaque demande d'un téléphone y passe seule, le temps d'un calcul (jamais pendant un
/// appel à la base ou à Deezer). Un redéploiement repart de zéro.
/// </summary>
public sealed class LiveStation : IDisposable
{
    private readonly LiveRules _rules;
    private readonly TimeProvider _time;
    private readonly ILogger<LiveStation> _logger;
    private readonly Lock _gate = new();
    private readonly LiveTrain _train;
    private readonly ITimer _idle;

    public LiveStation(LiveRules rules, TimeProvider time, ILogger<LiveStation> logger)
    {
        (_rules, _time, _logger) = (rules, time, logger);
        _train = new LiveTrain(rules.DrawBots);
        _idle = time.CreateTimer(_ => Empty(), null, Timeout.InfiniteTimeSpan, Timeout.InfiniteTimeSpan);
    }

    /// <summary>Lit ou change le train, puis le fait avancer jusqu'à maintenant.</summary>
    public T Visit<T>(Func<LiveTrain, DateTimeOffset, T> action)
    {
        ArgumentNullException.ThrowIfNull(action);
        lock (_gate)
        {
            var now = _time.GetUtcNow();
            var result = action(_train, now);
            Advance(now);
            // Le train n'avance que quand on le regarde : sans plus aucune demande (tous partis, mode fermé), c'est ce réveil qui oublie les joueurs.
            _idle.Change(LiveTrain.ForgottenAfter, Timeout.InfiniteTimeSpan);
            return result;
        }
    }

    /// <summary>Ce que voit ce joueur, une fois le train avancé jusqu'à maintenant.</summary>
    public T Look<T>(Func<LiveTrain, DateTimeOffset, LiveTimings, T> read)
    {
        ArgumentNullException.ThrowIfNull(read);
        lock (_gate)
        {
            var now = _time.GetUtcNow();
            Advance(now);
            return read(_train, now, _rules.Timings);
        }
    }

    /// <summary>Vrai si c'est à l'appelant de préparer le prochain morceau : il finit alors par <see cref="Load"/>, quoi qu'il arrive.</summary>
    public bool TryBeginPreparation() => Visit((train, now) => train.TryBeginPreparation(now));

    /// <summary>Le morceau préparé, ou rien si aucun n'a pu l'être (le train réessaiera).</summary>
    public void Load(LiveTrack? track) => Visit((train, now) =>
    {
        if (track is null)
            train.PreparationFailed(now);
        else
            train.Load(track, now);
        return true;
    });

    public void Dispose() => _idle.Dispose();

    private void Empty()
    {
        lock (_gate)
            Advance(_time.GetUtcNow());
    }

    private void Advance(DateTimeOffset now)
    {
        var before = _train.Stop?.Number;
        _train.Advance(now, _rules.Timings);
        if (_train.Stop is not { } stop || stop.Number == before)
            return;
        LiveLog.StopStarted(_logger, stop.Track.TrackId, _train.PlayersAt(stop.Number), stop.Number);
    }
}
