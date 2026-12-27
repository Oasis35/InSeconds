using InSeconds.Api.Modules.Live.Domain;

namespace InSeconds.Api.Modules.Live.Application;

/// <summary>
/// Le seul train de l'API, en mémoire, et le verrou qui le protège : chaque demande d'un téléphone y passe seule, le temps d'un calcul (jamais pendant un
/// appel à la base ou à Deezer). Un redéploiement repart de zéro.
/// </summary>
public sealed class LiveStation : IDisposable
{
    private static readonly TimeSpan MinDelay = TimeSpan.FromMilliseconds(10);

    private readonly LiveRules _rules;
    private readonly TimeProvider _time;
    private readonly LiveResultQueue _results;
    private readonly ILogger<LiveStation> _logger;
    private readonly Lock _gate = new();
    private readonly LiveTrain _train;
    private readonly ITimer _wake;
    private long _sequence;
    /// <summary>L'empreinte du dernier changement signalé. Comparer à elle, et non à celle d'avant l'avance : le temps seul (un absent, un faux adversaire) change
    /// ce que voient les joueurs sans rien changer dans le train.</summary>
    private int _signalled;

    public LiveStation(LiveRules rules, LiveResultQueue results, TimeProvider time, ILogger<LiveStation> logger)
    {
        (_rules, _results, _time, _logger) = (rules, results, time, logger);
        _train = new LiveTrain(new SimulatedCrowd(() => rules.Crowd, Random.Shared));
        _sequence = time.GetUtcNow().ToUnixTimeMilliseconds();
        _wake = time.CreateTimer(_ => Wake(), null, Timeout.InfiniteTimeSpan, Timeout.InfiniteTimeSpan);
    }

    /// <summary>
    /// En direct (<c>Live:PushEnabled</c>), le serveur mène le train : ce signal suit chaque réveil, et chaque demande qui a changé quelque chose.
    /// Vrai : ce que voient les joueurs a changé. Levé hors du verrou.
    /// </summary>
    public event Action<bool>? Moved;

    /// <summary>Lit ou change le train, puis le fait avancer jusqu'à maintenant.</summary>
    public T Visit<T>(Func<LiveTrain, DateTimeOffset, T> action)
    {
        ArgumentNullException.ThrowIfNull(action);
        T result;
        bool changed;
        lock (_gate)
        {
            var now = _time.GetUtcNow();
            result = action(_train, now);
            Advance(now);
            changed = Changed(now);
            Arm(now);
        }

        if (changed)
            Moved?.Invoke(true);
        return result;
    }

    /// <summary>Ce que voit ce joueur, une fois le train avancé jusqu'à maintenant.</summary>
    public T Look<T>(Func<LiveTrain, DateTimeOffset, LiveTimings, T> read)
    {
        ArgumentNullException.ThrowIfNull(read);
        T result;
        bool changed;
        lock (_gate)
        {
            var now = _time.GetUtcNow();
            Advance(now);
            changed = Changed(now);
            result = read(_train, now, _rules.Timings);
            if (_rules.PushEnabled)
                Arm(now);
        }

        if (changed)
            Moved?.Invoke(true);
        return result;
    }

    /// <summary>Lit le train tel qu'il est, sans le faire avancer ni signaler quoi que ce soit : pour l'envoi qui suit un changement.</summary>
    public T Read<T>(Func<LiveTrain, DateTimeOffset, LiveTimings, T> read)
    {
        ArgumentNullException.ThrowIfNull(read);
        lock (_gate)
            return read(_train, _time.GetUtcNow(), _rules.Timings);
    }

    /// <summary>
    /// Le rang d'un état montré à un joueur, pris sous le verrou : un téléphone qui reçoit par deux chemins écarte le plus ancien. Il part de l'heure, pour
    /// continuer de monter après un redéploiement.
    /// </summary>
    public long NextSequence() => Interlocked.Increment(ref _sequence);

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

    public void Dispose() => _wake.Dispose();

    private bool Changed(DateTimeOffset now)
    {
        var print = Fingerprint(now);
        if (print == _signalled)
            return false;
        _signalled = print;
        return true;
    }

    private int Fingerprint(DateTimeOffset now) => _rules.PushEnabled ? _train.Fingerprint(now, _rules.Timings) : 0;

    private void Wake()
    {
        bool changed;
        bool push;
        lock (_gate)
        {
            var now = _time.GetUtcNow();
            Advance(now);
            changed = Changed(now);
            push = _rules.PushEnabled;
            Arm(now);
        }

        if (push)
            Moved?.Invoke(changed);
    }

    /// <summary>
    /// Sans direct, le train n'avance que quand on le regarde : sans plus aucune demande (tous partis, mode fermé), c'est ce réveil qui oublie les joueurs, chacun à son heure.
    /// En direct, il sonne à la prochaine échéance.
    /// </summary>
    private void Arm(DateTimeOffset now)
    {
        var next = _rules.PushEnabled ? _train.NextDeadline(now, _rules.Timings) : _train.NextOblivion(now);
        var delay = next - now ?? Timeout.InfiniteTimeSpan;
        _wake.Change(delay > TimeSpan.Zero && delay < MinDelay ? MinDelay : delay, Timeout.InfiniteTimeSpan);
    }

    private void Advance(DateTimeOffset now)
    {
        var before = _train.Stop?.Number;
        _train.Advance(now, _rules.Timings);
        // Tout changement finit par ici : une réponse, comme un morceau que le temps seul a fermé.
        _results.Add(_train.TakeFinished());
        if (_train.Stop is not { } stop || stop.Number == before)
            return;
        LiveLog.StopStarted(_logger, stop.Track.TrackId, _train.PlayersAt(stop.Number), stop.Number);
    }
}
