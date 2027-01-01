using InSeconds.Api.Modules.Gameplay.Contracts;

namespace InSeconds.Api.Modules.Live.Domain;

/// <summary>Ce qu'un joueur a fait à un arrêt : la correction et les points, jamais le texte qu'il a tapé.</summary>
/// <param name="ListenedSeconds">Le palier écouté (0 : jamais écouté).</param>
/// <param name="AnswerTime">Entre le départ du morceau et sa réponse ; tout le temps donné, sans réponse.</param>
/// <param name="Answered">Faux si le temps s'est écoulé sans réponse.</param>
public sealed record StopResult(int StopNumber, bool ArtistCorrect, bool TitleCorrect, int Score, decimal ListenedSeconds, bool Answered, TimeSpan AnswerTime)
{
    /// <summary>Ce qu'il a attendu les autres après sa réponse ; vide tant que le morceau n'est pas fini pour tous, ou s'il n'a pas répondu.</summary>
    public TimeSpan? WaitTime { get; init; }

    /// <summary>Le temps écoulé sans réponse : rien de trouvé, aucun point.</summary>
    public static StopResult Missed(int stopNumber, decimal listenedSeconds, TimeSpan time) => new(stopNumber, false, false, 0, listenedSeconds, false, time);
}

/// <summary>Un joueur du live vu par un autre.</summary>
/// <param name="PlayerId">De quoi reconnaître un ami de groupe, jamais rendu à un téléphone ; vide : un faux adversaire.</param>
public sealed record LiveRider(Guid? PlayerId, string Pseudo);

/// <summary>Un autre joueur du même morceau, tel qu'on le montre.</summary>
/// <param name="Result">Vide : il cherche encore.</param>
/// <param name="Reaction">Sa réaction à ce morceau (<see cref="LiveReactions"/>) ; vide s'il n'en a pas envoyé.</param>
public sealed record OtherPlayer(LiveRider Rider, StopResult? Result, string? Reaction);

/// <summary>Un joueur à bord et son trajet, en mémoire ; ses morceaux joués et son record s'écrivent à part (<see cref="ILiveResultStore"/>).</summary>
public sealed class LivePassenger
{
    private readonly List<StopResult> _results = [];

    internal LivePassenger(Guid playerId, string pseudo, int best, DateTimeOffset now)
    {
        PlayerId = playerId;
        Pseudo = pseudo;
        BestBefore = best;
        LastSeenAt = now;
    }

    public Guid PlayerId { get; }

    /// <summary>Son pseudo, tel qu'il était quand il est monté ; montré à tout testeur qui ouvre le live (<see cref="LiveTrain.RidersFor"/>), jamais dans un journal.</summary>
    public string Pseudo { get; internal set; }

    /// <summary>Le dernier signe de vie (le téléphone relit l'état toutes les deux secondes).</summary>
    public DateTimeOffset LastSeenAt { get; internal set; }

    /// <summary>Son trajet en cours, sous lequel ses réponses sont gardées.</summary>
    public Guid TripId { get; private set; } = Guid.NewGuid();

    /// <summary>Son meilleur total **avant** ce trajet ; 0 sans record.</summary>
    public int BestBefore { get; private set; }

    /// <summary>Les arrêts de son trajet, dans l'ordre ; ceux partis pendant son absence n'y figurent pas.</summary>
    public IReadOnlyList<StopResult> Results => _results;

    public int TotalScore => _results.Sum(r => r.Score);

    /// <summary>
    /// Le trajet tel qu'il se montre : sans le morceau dont le résultat est retenu, ni ses points ni sa ligne ne disent ce qui a été trouvé.
    /// </summary>
    /// <param name="withheld">L'arrêt retenu (<see cref="LiveTrain.WithheldStop"/>) ; vide : tout se montre.</param>
    public (IReadOnlyList<StopResult> Results, int TotalScore, bool Completed) TripShown(int? withheld)
    {
        var shown = _results.Where(r => r.StopNumber != withheld).ToList();
        return (shown, shown.Sum(r => r.Score), shown.Count >= LiveTrain.StopsPerTrip);
    }

    /// <summary>Le temps moyen mis à répondre sur ce trajet ; vide avant le premier résultat. Avec <see cref="AverageWait"/>, de quoi régler les durées du mode.</summary>
    public TimeSpan? AverageAnswer => Average(_results.Select(r => r.AnswerTime));

    /// <summary>Le temps moyen passé à attendre les autres après sa réponse, compte à rebours non compris ; vide si aucun morceau répondu n'est fini.</summary>
    public TimeSpan? AverageWait => Average(_results.Where(r => r.WaitTime is not null).Select(r => r.WaitTime!.Value));

    public bool TripCompleted => _results.Count >= LiveTrain.StopsPerTrip;

    /// <summary>Quand son dernier résultat a été connu : trajet fini, l'heure de sa fin.</summary>
    public DateTimeOffset LastResultAt { get; private set; }

    /// <summary>Il a commencé un trajet : un morceau joué, ou en train de se jouer.</summary>
    public bool HasStartedTrip => _results.Count > 0 || StopNumber is not null;

    /// <summary>L'arrêt qu'il joue ou vient de jouer ; vide s'il est monté depuis et attend le prochain.</summary>
    public int? StopNumber { get; private set; }

    /// <summary>Le dernier arrêt qu'il a joué, tel que les autres le voient : il survit à un nouveau trajet, eux sont peut-être encore sur ce morceau.</summary>
    internal int? LastStopNumber { get; private set; }

    /// <summary>Son résultat à <see cref="LastStopNumber"/> ; vide tant qu'il cherche.</summary>
    internal StopResult? LastResult { get; private set; }

    /// <summary>Sa réaction au dernier arrêt qu'il a joué.</summary>
    public string? Reaction { get; internal set; }

    /// <summary>Son vote sur ce même morceau (<see cref="LiveVotes"/>) ; vu de lui seul, seul le compteur du morceau est gardé.</summary>
    public string? Vote { get; internal set; }

    /// <summary>Ce que le serveur l'a vu écouter à cet arrêt : le plancher (piège 35).</summary>
    public TrackRound Round { get; private set; } = TrackRound.Start;

    /// <summary>Le niveau de l'indice pris à cet arrêt (0 : aucun), figé à la prise ; vu de lui seul.</summary>
    public int HintLevel { get; private set; }

    /// <summary>Les indices pris dans cette partie, morceaux manqués compris.</summary>
    public int HintsUsed { get; private set; }

    /// <summary>Son résultat à cet arrêt ; vide tant qu'il n'a pas répondu.</summary>
    public StopResult? ResultAt(int stopNumber) => _results.LastOrDefault(r => r.StopNumber == stopNumber);

    /// <summary>Ses points de tous les morceaux joués depuis qu'il est à bord, trajets précédents compris ; partent avec lui.</summary>
    internal LiveTally Tally { get; } = new();

    internal LiveRider Rider => new(PlayerId, Pseudo);

    internal bool IsPresent(DateTimeOffset now, TimeSpan absence) => now - LastSeenAt < absence;

    /// <summary>Il joue cet arrêt et n'a pas encore répondu.</summary>
    internal bool IsPlaying(LiveStop stop) => StopNumber == stop.Number && ResultAt(stop.Number) is null;

    internal void NewTrip()
    {
        BestBefore = Math.Max(BestBefore, TotalScore);
        TripId = Guid.NewGuid();
        _results.Clear();
        StopNumber = null;
        HintLevel = HintsUsed = 0;
    }

    internal void Enter(LiveStop stop)
    {
        StopNumber = LastStopNumber = stop.Number;
        LastResult = null;
        Reaction = Vote = null;
        Round = TrackRound.Start;
        HintLevel = 0;
    }

    internal void Listen(decimal seconds) => Round = Round.Listen(seconds);

    internal void TakeHint(int level)
    {
        HintLevel = level;
        HintsUsed++;
    }

    /// <summary>L'arrêt est fini pour tous : ce qu'il a attendu depuis sa réponse est connu.</summary>
    internal void Close(LiveStop stop, DateTimeOffset at)
    {
        var index = _results.FindLastIndex(r => r.StopNumber == stop.Number && r.Answered);
        if (index < 0)
            return;
        var wait = at - stop.StartsAt - _results[index].AnswerTime;
        _results[index] = _results[index] with { WaitTime = wait > TimeSpan.Zero ? wait : TimeSpan.Zero };
    }

    private static TimeSpan? Average(IEnumerable<TimeSpan> times)
    {
        var all = times.ToList();
        return all.Count == 0 ? null : TimeSpan.FromSeconds(all.Average(t => t.TotalSeconds));
    }

    internal void Record(StopResult result, DateTimeOffset at)
    {
        LastResultAt = at;
        _results.Add(result);
        Tally.Add(result.StopNumber, result.Score);
        LastResult = result;
    }
}
