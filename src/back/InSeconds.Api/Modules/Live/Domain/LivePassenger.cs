using InSeconds.Api.Modules.Gameplay.Contracts;

namespace InSeconds.Api.Modules.Live.Domain;

/// <summary>Ce qu'un joueur a fait à un arrêt : la correction et les points, jamais le texte qu'il a tapé.</summary>
/// <param name="ListenedSeconds">Le palier écouté (0 : jamais écouté).</param>
/// <param name="Answered">Faux si le temps s'est écoulé sans réponse.</param>
public sealed record StopResult(int StopNumber, bool ArtistCorrect, bool TitleCorrect, int Score, decimal ListenedSeconds, bool Answered)
{
    /// <summary>Le temps écoulé sans réponse : rien de trouvé, aucun point.</summary>
    public static StopResult Missed(int stopNumber, decimal listenedSeconds) => new(stopNumber, false, false, 0, listenedSeconds, false);
}

/// <summary>Un autre joueur du même morceau, tel qu'on le montre.</summary>
/// <param name="Result">Vide : il cherche encore.</param>
public sealed record OtherPlayer(string Pseudo, StopResult? Result);

/// <summary>Un joueur à bord et son trajet, en mémoire seulement (rien n'est écrit en base).</summary>
public sealed class LivePassenger
{
    private readonly List<StopResult> _results = [];

    internal LivePassenger(Guid playerId, string pseudo, DateTimeOffset now)
    {
        PlayerId = playerId;
        Pseudo = pseudo;
        LastSeenAt = now;
    }

    public Guid PlayerId { get; }

    /// <summary>Son pseudo, tel qu'il était quand il est monté ; montré aux autres joueurs du même morceau, jamais dans un journal.</summary>
    public string Pseudo { get; internal set; }

    /// <summary>Le dernier signe de vie (le téléphone relit l'état toutes les deux secondes).</summary>
    public DateTimeOffset LastSeenAt { get; internal set; }

    /// <summary>Les arrêts de son trajet, dans l'ordre ; ceux partis pendant son absence n'y figurent pas.</summary>
    public IReadOnlyList<StopResult> Results => _results;

    public int TotalScore => _results.Sum(r => r.Score);

    public bool TripCompleted => _results.Count >= LiveTrain.StopsPerTrip;

    /// <summary>L'arrêt qu'il joue ou vient de jouer ; vide s'il est monté depuis et attend le prochain.</summary>
    public int? StopNumber { get; private set; }

    /// <summary>Le dernier arrêt qu'il a joué, tel que les autres le voient : il survit à un nouveau trajet, eux sont peut-être encore sur ce morceau.</summary>
    internal int? LastStopNumber { get; private set; }

    /// <summary>Son résultat à <see cref="LastStopNumber"/> ; vide tant qu'il cherche.</summary>
    internal StopResult? LastResult { get; private set; }

    /// <summary>Ce que le serveur l'a vu écouter à cet arrêt : le plancher (piège 35).</summary>
    public TrackRound Round { get; private set; } = TrackRound.Start;

    /// <summary>Son résultat à cet arrêt ; vide tant qu'il n'a pas répondu.</summary>
    public StopResult? ResultAt(int stopNumber) => _results.LastOrDefault(r => r.StopNumber == stopNumber);

    internal bool IsPresent(DateTimeOffset now, TimeSpan absence) => now - LastSeenAt < absence;

    /// <summary>Il joue cet arrêt et n'a pas encore répondu.</summary>
    internal bool IsPlaying(LiveStop stop) => StopNumber == stop.Number && ResultAt(stop.Number) is null;

    internal void NewTrip()
    {
        _results.Clear();
        StopNumber = null;
    }

    internal void Enter(LiveStop stop)
    {
        StopNumber = LastStopNumber = stop.Number;
        LastResult = null;
        Round = TrackRound.Start;
    }

    internal void Listen(decimal seconds) => Round = Round.Listen(seconds);

    internal void Record(StopResult result)
    {
        _results.Add(result);
        LastResult = result;
    }
}
