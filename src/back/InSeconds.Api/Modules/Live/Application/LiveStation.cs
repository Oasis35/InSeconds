using InSeconds.Api.Modules.Live.Domain;

namespace InSeconds.Api.Modules.Live.Application;

/// <summary>
/// Le seul train de l'API, en mémoire, et le verrou qui le protège : chaque demande d'un téléphone y passe seule, le temps d'un calcul (jamais pendant un
/// appel à la base ou à Deezer). Un redéploiement repart de zéro.
/// </summary>
public sealed class LiveStation(LiveRules rules, TimeProvider time, ILogger<LiveStation> logger)
{
    private readonly Lock _gate = new();
    private readonly LiveTrain _train = new();
    private readonly HashSet<int> _played = [];

    /// <summary>Lit ou change le train, puis le fait avancer jusqu'à maintenant.</summary>
    public T Visit<T>(Func<LiveTrain, DateTimeOffset, T> action)
    {
        ArgumentNullException.ThrowIfNull(action);
        lock (_gate)
        {
            var now = time.GetUtcNow();
            var result = action(_train, now);
            Advance(now);
            return result;
        }
    }

    /// <summary>Ce que voit ce joueur, une fois le train avancé jusqu'à maintenant.</summary>
    public T Look<T>(Func<LiveTrain, DateTimeOffset, LiveTimings, T> read)
    {
        ArgumentNullException.ThrowIfNull(read);
        lock (_gate)
        {
            var now = time.GetUtcNow();
            Advance(now);
            return read(_train, now, rules.Timings);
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
            train.Load(track);
        return true;
    });

    /// <summary>Les morceaux déjà partis depuis le démarrage de l'API : on ne les rejoue pas tant que le pool en a d'autres.</summary>
    public IReadOnlySet<int> Played()
    {
        lock (_gate)
            return _played.ToHashSet();
    }

    /// <summary>Le pool a fait le tour : tout peut repasser.</summary>
    public void ForgetPlayed()
    {
        lock (_gate)
            _played.Clear();
    }

    private void Advance(DateTimeOffset now)
    {
        var before = _train.Stop?.Number;
        _train.Advance(now, rules.Timings);
        if (_train.Stop is not { } stop || stop.Number == before)
            return;
        _played.Add(stop.Track.TrackId);
        LiveLog.StopStarted(logger, stop.Track.TrackId, _train.PlayersAt(stop.Number), stop.Number);
    }
}
