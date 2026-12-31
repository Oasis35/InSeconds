using InSeconds.Api.Modules.Gameplay.Contracts;

namespace InSeconds.Api.Modules.Live.Domain;

/// <summary>Où en est le train.</summary>
public enum LivePhase
{
    /// <summary>Personne à emmener : rien ne part, rien n'est demandé à Deezer.</summary>
    Parked,

    /// <summary>Un morceau va partir.</summary>
    Countdown,

    /// <summary>Un morceau se joue.</summary>
    Playing,
}

/// <summary>Pourquoi une action du joueur est refusée.</summary>
public enum LiveRefusal
{
    None,

    /// <summary>Il n'est pas à bord, ou ce n'est pas le morceau qu'il joue.</summary>
    NotPlaying,

    /// <summary>Le temps de ce morceau est écoulé.</summary>
    TrackOver,

    AlreadyAnswered,

    /// <summary>Le palier annoncé est sous ce que le serveur a vu écouter (piège 35).</summary>
    BelowFloor,

    /// <summary>L'écoute vue par le serveur n'ouvre encore aucun indice (piège 55).</summary>
    HintLocked,

    /// <summary>Tous les indices de la partie sont pris.</summary>
    HintLimitReached,
}

/// <summary>
/// Le train du live : le même morceau pour tous ceux qui sont à bord, l'un après l'autre. Un morceau dure le temps réglé au plus ; dès que plus
/// personne n'est attendu, le suivant part après un court compte à rebours. Qui monte en cours de morceau attend le suivant.
/// <para>
/// Aucune horloge ni tâche de fond : le train avance quand un téléphone demande où il en est (<see cref="Advance"/>), avec l'heure qu'on lui donne.
/// Sans joueur il s'arrête. **Pas protégé contre les accès simultanés** : l'appelant tient le verrou (<c>LiveStation</c>).
/// </para>
/// </summary>
/// <param name="crowd">Les faux adversaires ; vide : jamais aucun.</param>
public sealed class LiveTrain(ISimulatedCrowd? crowd = null)
{
    /// <summary>Le nombre de morceaux d'un trajet : le record se compare à nombre égal.</summary>
    public const int StopsPerTrip = 5;

    /// <summary>Une réponse envoyée à la dernière seconde met un instant à arriver : elle est encore acceptée.</summary>
    public static readonly TimeSpan AnswerGrace = TimeSpan.FromSeconds(2);

    /// <summary>Au-delà, le trajet d'un joueur sans signe de vie est oublié.</summary>
    public static readonly TimeSpan ForgottenAfter = TimeSpan.FromMinutes(10);

    /// <summary>Après un échec (Deezer ne répond pas), le prochain essai attend ce délai.</summary>
    public static readonly TimeSpan PreparationRetry = TimeSpan.FromSeconds(3);

    /// <summary>Un morceau préparé qui n'est pas parti dans ce délai est jeté : l'adresse de son extrait expire (piège 14).</summary>
    public static readonly TimeSpan PreparedTrackLifetime = TimeSpan.FromMinutes(2);

    private readonly Dictionary<Guid, LivePassenger> _passengers = [];
    private readonly HashSet<int> _played = [];
    private readonly List<PlayedTrack> _finished = [];
    private readonly Dictionary<string, LiveTally> _simulatedTallies = [];
    private LiveTrack? _nextTrack;
    private DateTimeOffset _loadedAt;
    private bool _preparing;
    private DateTimeOffset _prepareFrom = DateTimeOffset.MinValue;
    private int _stopCount;

    /// <summary>L'arrêt en cours, ou le dernier : son résultat reste lisible pendant le compte à rebours.</summary>
    public LiveStop? Stop { get; private set; }

    /// <summary>Le départ prévu du prochain morceau ; vide pendant un morceau, ou train à l'arrêt.</summary>
    public DateTimeOffset? NextStartsAt { get; private set; }

    public LivePhase Phase =>
        Stop is { IsOpen: true } ? LivePhase.Playing : NextStartsAt is not null ? LivePhase.Countdown : LivePhase.Parked;

    /// <summary>Les morceaux à ne pas tirer : déjà partis, ou sans extrait chez Deezer, depuis le dernier tour du pool.</summary>
    public IReadOnlySet<int> SetAside => _played;

    /// <summary>Écarte un morceau que Deezer dit sans extrait, jusqu'au prochain tour du pool.</summary>
    public void Exclude(int trackId) => _played.Add(trackId);

    /// <summary>Le pool a fait le tour : tout peut repasser, sauf ceux qui sautent ce tour-ci (<see cref="LiveOdds"/>).</summary>
    public void StartNewRound(IEnumerable<int> skipping)
    {
        _played.Clear();
        _played.UnionWith(skipping);
    }

    public LivePassenger? Find(Guid playerId) => _passengers.GetValueOrDefault(playerId);

    /// <summary>Les joueurs à bord qui donnent signe de vie : ceux à qui le direct envoie leur état.</summary>
    public IReadOnlyList<Guid> PresentPlayers(DateTimeOffset now, LiveTimings timings)
    {
        ArgumentNullException.ThrowIfNull(timings);
        return [.. _passengers.Values.Where(p => p.IsPresent(now, timings.Absence)).Select(p => p.PlayerId)];
    }

    /// <summary>
    /// L'arrêt dont personne ne connaît encore le résultat : en révélation ensemble, celui qui se joue. Ni résultat, ni autres joueurs, ni réaction, ni
    /// points de trajet ne s'en montrent (piège 31).
    /// </summary>
    public int? WithheldStop(bool together) => together && Stop is { IsOpen: true } stop ? stop.Number : null;

    /// <summary>Les morceaux joués depuis la dernière fois, à garder en base : rendus une seule fois. Les faux adversaires n'y sont jamais.</summary>
    public IReadOnlyList<PlayedTrack> TakeFinished()
    {
        if (_finished.Count == 0)
            return [];
        List<PlayedTrack> taken = [.. _finished];
        _finished.Clear();
        return taken;
    }

    /// <summary>Le trajet que ce joueur vient de finir, une fois son dernier résultat montré ; vide s'il n'est pas à bord ou s'il joue encore.</summary>
    public BestTrip? FinishedTrip(Guid playerId, bool together) =>
        Find(playerId) is { } passenger && passenger.TripShown(WithheldStop(together)) is { Completed: true } trip
            ? new BestTrip(playerId, trip.TotalScore, passenger.LastResultAt)
            : null;

    /// <summary>Combien de joueurs ont pris cet arrêt.</summary>
    public int PlayersAt(int stopNumber) => _passengers.Values.Count(p => p.StopNumber == stopNumber);

    /// <summary>
    /// Qui d'autre est à bord : les joueurs qui donnent signe de vie et les faux adversaires, par ordre alphabétique. Donné aussi à qui n'est pas
    /// encore monté ; train à l'arrêt, il ne voit que les faux adversaires : les joueurs qui restent ont fini leur trajet, personne ne joue. Un pseudo
    /// seul ne dit rien du morceau (piège 31).
    /// </summary>
    public IReadOnlyList<LiveRider> RidersFor(Guid playerId, DateTimeOffset now, LiveTimings timings)
    {
        ArgumentNullException.ThrowIfNull(timings);
        // Pendant un morceau, ceux qui le jouent ; sinon ceux qui joueront le prochain.
        var simulated = Stop is { IsOpen: true } stop ? stop.Simulated.Select(s => s.Rider) : (crowd?.Names(NextPlayers(playerId, now, timings)) ?? []).Select(n => new LiveRider(null, n));
        var players = Phase == LivePhase.Parked && Find(playerId) is null
            ? []
            : _passengers.Values.Where(p => p.PlayerId != playerId && p.IsPresent(now, timings.Absence)).Select(p => p.Rider);
        return [.. players
            .Concat(simulated)
            .OrderBy(r => r.Pseudo, StringComparer.OrdinalIgnoreCase)];
    }

    /// <summary>
    /// Les vrais joueurs du prochain morceau, celui qui regarde compris, à bord ou pas encore ; il n'en est pas s'il a fini sa partie et que
    /// d'autres jouent.
    /// </summary>
    private int NextPlayers(Guid viewer, DateTimeOffset now, LiveTimings timings) =>
        Math.Max(1, Riders(now, timings).Count(p => p.PlayerId != viewer) + (Find(viewer) is { TripCompleted: true } ? 0 : 1));

    /// <summary>
    /// Les autres qui ont répondu au morceau en cours, par ordre alphabétique : le fait seul, jamais ce qu'ils ont trouvé. C'est tout ce qu'un joueur
    /// qui cherche encore apprend des autres. Qui a déjà relancé une partie y reste, comme dans <see cref="CountAt"/>.
    /// </summary>
    public IReadOnlyList<LiveRider> AnsweredAt(LiveStop stop, Guid playerId, DateTimeOffset now)
    {
        ArgumentNullException.ThrowIfNull(stop);
        return [.. _passengers.Values
            .Where(p => p.PlayerId != playerId && p.LastStopNumber == stop.Number && p.LastResult is { Answered: true })
            .Select(p => p.Rider)
            .Concat(stop.Simulated.Where(s => s.HasAnswered(stop, now)).Select(s => s.Rider))
            .OrderBy(r => r.Pseudo, StringComparer.OrdinalIgnoreCase)];
    }

    /// <summary>Combien jouent ce morceau, tous compris : ceux d'<see cref="OthersAt"/> et ce joueur lui-même. Le « sur 8 » de l'écran.</summary>
    public int CountAt(LiveStop stop, Guid playerId, DateTimeOffset now, LiveTimings timings)
    {
        ArgumentNullException.ThrowIfNull(stop);
        ArgumentNullException.ThrowIfNull(timings);
        return 1 + OthersOf(stop, playerId, now, timings).Count() + stop.Simulated.Count;
    }

    /// <summary>
    /// Les autres joueurs de l'arrêt en cours, et où ils en sont : **personne tant que ce joueur n'a pas son propre résultat** (savoir qu'un autre a trouvé
    /// en 0,5 s est déjà un indice). Un absent qui n'a pas répondu n'y est pas : on ne l'attend plus. Les faux adversaires y sont comme les autres.
    /// Par ordre alphabétique : le classement du morceau se fait à l'écran, sur les points.
    /// </summary>
    public IReadOnlyList<OtherPlayer> OthersAt(LiveStop stop, Guid playerId, DateTimeOffset now, LiveTimings timings, bool together = false)
    {
        ArgumentNullException.ThrowIfNull(stop);
        ArgumentNullException.ThrowIfNull(timings);
        if (Find(playerId)?.ResultAt(stop.Number) is null || WithheldStop(together) == stop.Number)
            return [];
        return [.. OthersOf(stop, playerId, now, timings)
            .Select(p => new OtherPlayer(p.Rider, p.LastResult, p.Reaction))
            .Concat(stop.Simulated.Select(s => s.ResultAt(stop, now) is { } result
                ? new OtherPlayer(s.Rider, result, s.Reaction)
                : new OtherPlayer(s.Rider, null, null)))
            .OrderBy(p => p.Rider.Pseudo, StringComparer.OrdinalIgnoreCase)];
    }

    /// <summary>
    /// Le classement de la partie de ce joueur : les autres du morceau en cours (ceux de <see cref="CountAt"/>) et leurs points sur les morceaux d'avant.
    /// Donné aussi à qui cherche encore : les points de ce morceau-ci n'y sont jamais (piège 31), ils arrivent par <see cref="OthersAt"/>.
    /// </summary>
    public IReadOnlyList<BoardPlayer> BoardAt(LiveStop stop, Guid playerId, DateTimeOffset now, LiveTimings timings)
    {
        ArgumentNullException.ThrowIfNull(stop);
        ArgumentNullException.ThrowIfNull(timings);
        if (Find(playerId) is not { } viewer || viewer.StopNumber != stop.Number)
            return [];
        List<int> before = [.. viewer.Results.Select(r => r.StopNumber).Where(n => n != stop.Number)];
        return [.. OthersOf(stop, playerId, now, timings)
            .Select(p => Line(p.Rider, p.LastResult is { Answered: true }, p.Tally))
            .Concat(stop.Simulated.Select(s => Line(s.Rider, s.HasAnswered(stop, now), _simulatedTallies.GetValueOrDefault(s.Pseudo))))
            .OrderBy(p => p.Rider.Pseudo, StringComparer.OrdinalIgnoreCase)];

        BoardPlayer Line(LiveRider rider, bool answered, LiveTally? tally)
        {
            var (points, since) = (tally ?? new LiveTally()).Over(before);
            return new BoardPlayer(rider, answered, points, since);
        }
    }

    /// <summary>
    /// Le joueur monte. Déjà en route (page rechargée, double toucher) : son trajet continue ; trajet terminé : il en commence un nouveau.
    /// </summary>
    /// <param name="pseudo">Montré à tout testeur qui ouvre le live, à bord ou non (<see cref="RidersFor"/>) ; jamais dans un journal.</param>
    /// <param name="best">Son record en base ; ne sert qu'à qui n'est pas déjà à bord (le sien suit alors ses trajets).</param>
    public void Board(Guid playerId, string pseudo, DateTimeOffset now, bool together = false, int best = 0)
    {
        ForgetIfGone(playerId, now);
        if (!_passengers.TryGetValue(playerId, out var passenger))
            _passengers[playerId] = new LivePassenger(playerId, pseudo, best, now);
        else
        {
            passenger.Pseudo = pseudo;
            // En révélation ensemble, le dernier résultat n'est pas encore montré : remonter (page rechargée) garde le trajet.
            if (passenger.TripCompleted && (WithheldStop(together) is not { } withheld || passenger.StopNumber != withheld))
                passenger.NewTrip();
        }
        See(playerId, now);
    }

    public void Leave(Guid playerId) => _passengers.Remove(playerId);

    /// <summary>Un signe de vie du joueur ; sans effet s'il n'est pas à bord, ou s'il revient après <see cref="ForgottenAfter"/> : son trajet est oublié.</summary>
    public void See(Guid playerId, DateTimeOffset now)
    {
        ForgetIfGone(playerId, now);
        if (_passengers.TryGetValue(playerId, out var passenger))
            passenger.LastSeenAt = now;
    }

    /// <summary>Note un palier écouté : le plancher d'écoute du morceau en cours (piège 35).</summary>
    public LiveRefusal Listen(Guid playerId, int stopNumber, decimal seconds, DateTimeOffset now)
    {
        var refusal = RefusalFor(playerId, stopNumber, now);
        if (refusal == LiveRefusal.None)
            _passengers[playerId].Listen(seconds);
        return refusal;
    }

    /// <summary>
    /// Prend l'indice du morceau en cours, comme au Défi du jour (piège 55) : un stock pour toute la partie, un niveau déduit de l'écoute vue par le
    /// serveur et figé à la prise. Redemandé sur le même morceau, rien ne change et le stock n'est pas entamé.
    /// </summary>
    public LiveRefusal TakeHint(Guid playerId, int stopNumber, IReadOnlyList<decimal> unlockSeconds, int hintsPerTrip, DateTimeOffset now)
    {
        var refusal = RefusalFor(playerId, stopNumber, now);
        if (refusal != LiveRefusal.None)
            return refusal;

        var passenger = _passengers[playerId];
        if (passenger.HintLevel > 0)
            return LiveRefusal.None;
        var level = RoundRuleChecks.HintLevelAt(unlockSeconds, passenger.Round.ListenedSeconds);
        if (level == 0)
            return LiveRefusal.HintLocked;
        if (!RoundRuleChecks.CanTakeHint(passenger.HintLevel, passenger.HintsUsed, hintsPerTrip))
            return LiveRefusal.HintLimitReached;
        passenger.TakeHint(level);
        return LiveRefusal.None;
    }

    /// <summary>Corrige et note la réponse du joueur, définitive : pas de seconde tentative dans le live.</summary>
    /// <param name="claimedSeconds">Le palier annoncé, comparé à ce que le serveur a vu (piège 35).</param>
    public LiveRefusal Answer(
        Guid playerId, int stopNumber, decimal claimedSeconds, string? artist, string? title, IAnswerMatcher matcher, IScoringPolicy scoring, DateTimeOffset now)
    {
        ArgumentNullException.ThrowIfNull(scoring);

        var refusal = RefusalFor(playerId, stopNumber, now);
        if (refusal != LiveRefusal.None)
            return refusal;

        var passenger = _passengers[playerId];
        if (passenger.Round.Answer(claimedSeconds, artist, title, Stop!.Track.Names, matcher).Outcome is not { } outcome)
            return LiveRefusal.BelowFloor;

        Finish(passenger, Stop, new StopResult(stopNumber, outcome.ArtistCorrect, outcome.TitleCorrect, scoring.Score(outcome), outcome.ListenedSeconds, true, now - Stop.StartsAt), now);
        return LiveRefusal.None;
    }

    /// <summary>
    /// Pose sa réaction au morceau en cours, ou au dernier pendant le compte à rebours : une seule, la dernière gagne. Seulement une fois son propre
    /// résultat connu (<see cref="OthersAt"/> : c'est aussi ce qui permet de voir celles des autres).
    /// </summary>
    public LiveRefusal React(Guid playerId, int stopNumber, string reaction, bool afterClose)
    {
        if (KnowingResult(playerId, stopNumber, afterClose) is not { } passenger)
            return LiveRefusal.NotPlaying;
        passenger.Reaction = reaction;
        return LiveRefusal.None;
    }

    /// <summary>
    /// Pose ou change son vote sur ce morceau, aux mêmes conditions que <see cref="React"/>. À l'appelant de reporter le changement sur les compteurs, hors
    /// du verrou ; s'il n'y arrive pas, <see cref="UndoVote"/>.
    /// </summary>
    /// <returns>Le changement à reporter ; vide si le vote est déjà celui-là, ou refusé.</returns>
    public (LiveRefusal Refusal, VoteChange? Change) Vote(Guid playerId, int stopNumber, string vote, bool afterClose)
    {
        if (KnowingResult(playerId, stopNumber, afterClose) is not { } passenger)
            return (LiveRefusal.NotPlaying, null);
        if (passenger.Vote == vote)
            return (LiveRefusal.None, null);
        var change = new VoteChange(Stop!.Track.TrackId, passenger.Vote, vote);
        passenger.Vote = vote;
        return (LiveRefusal.None, change);
    }

    /// <summary>Le vote n'a pas pu être compté : le joueur retrouve celui d'avant, sauf s'il en a posé un autre depuis.</summary>
    public void UndoVote(Guid playerId, int stopNumber, VoteChange change)
    {
        ArgumentNullException.ThrowIfNull(change);
        if (Find(playerId) is { } passenger && passenger.LastStopNumber == stopNumber && passenger.Vote == change.Next)
            passenger.Vote = change.Previous;
    }

    /// <summary>Combien d'autres joueurs cherchent encore le morceau en cours, faux adversaires compris.</summary>
    public int WaitingForOthers(Guid playerId, DateTimeOffset now, LiveTimings timings) =>
        Awaited(now, timings).Count(p => p.PlayerId != playerId) + SimulatedAwaited(now, timings);

    /// <summary>
    /// Le prochain moment où le temps seul change quelque chose : départ, fin du morceau, réponse d'un faux adversaire, joueur qui n'est plus attendu,
    /// trajet oublié, nouvel essai de préparation. Vide : rien ne bougera sans une demande. Toujours après <paramref name="now"/>.
    /// </summary>
    public DateTimeOffset? NextDeadline(DateTimeOffset now, LiveTimings timings)
    {
        ArgumentNullException.ThrowIfNull(timings);
        var moments = new List<DateTimeOffset?>
        {
            NextStartsAt,
            _nextTrack is null && !_preparing && NextStartsAt is not null ? _prepareFrom : null,
            Stop?.ClosedAt + ForgottenAfter,
        };
        foreach (var passenger in _passengers.Values)
        {
            moments.Add(passenger.LastSeenAt + timings.Absence);
            moments.Add(passenger.LastSeenAt + ForgottenAfter);
        }

        if (Stop is { IsOpen: true } stop)
        {
            moments.Add(stop.EndsAt + AnswerGrace);
            moments.AddRange(stop.Simulated.Select(s => (DateTimeOffset?)(stop.StartsAt + s.AnswerTime)));
        }

        return moments.Where(m => m > now).Min();
    }

    /// <summary>Le prochain moment où un joueur, puis le dernier morceau, est à oublier ; vide sans rien à oublier.</summary>
    public DateTimeOffset? NextOblivion(DateTimeOffset now) =>
        _passengers.Values.Select(p => (DateTimeOffset?)p.LastSeenAt).Append(Stop?.ClosedAt).Select(m => m + ForgottenAfter).Where(m => m > now).Min();

    /// <summary>
    /// Une empreinte de ce que les joueurs voient du train, hors les durées qui s'écoulent : elle change quand il faut le leur redire.
    /// </summary>
    public int Fingerprint(DateTimeOffset now, LiveTimings timings)
    {
        ArgumentNullException.ThrowIfNull(timings);
        var hash = new HashCode();
        hash.Add(Stop?.Number);
        hash.Add(Stop?.ClosedAt);
        hash.Add(NextStartsAt);
        foreach (var passenger in _passengers.Values)
        {
            hash.Add(passenger.PlayerId);
            hash.Add(passenger.StopNumber);
            hash.Add(passenger.Results.Count);
            hash.Add(passenger.Reaction);
            hash.Add(passenger.IsPresent(now, timings.Absence));
        }

        if (Stop is { } stop)
            hash.Add(stop.Simulated.Count(s => s.ResultAt(stop, now) is not null));
        return hash.ToHashCode();
    }

    /// <summary>Fait avancer le train jusqu'à maintenant : fin d'un morceau, compte à rebours, départ du suivant, ou arrêt sans joueur.</summary>
    public void Advance(DateTimeOffset now, LiveTimings timings)
    {
        ArgumentNullException.ThrowIfNull(timings);

        foreach (var playerId in _passengers.Keys.ToList())
            ForgetIfGone(playerId, now);
        if (Stop?.ClosedAt is { } closedAt && now - closedAt >= ForgottenAfter)
        {
            Stop = null;
            crowd?.Renew();
            _simulatedTallies.Clear();
        }

        if (_nextTrack is not null && IsStale(now))
            _nextTrack = null;

        if (Stop is { IsOpen: true } stop)
        {
            var deadline = stop.EndsAt + AnswerGrace;
            if (now >= deadline)
                Close(stop, deadline);
            else if (!Awaited(now, timings).Any() && SimulatedAwaited(now, timings) == 0)
                Close(stop, now);
            else
                return;

            // Personne n'a regardé depuis la fin (tous en veille) : le compte à rebours repart du retour du premier.
            var next = stop.ClosedAt!.Value + timings.Pause;
            NextStartsAt = next > now ? next : now + timings.Pause;
        }

        if (!Riders(now, timings).Any())
        {
            // L'extrait préparé expire (piège 14) : on ne le garde pas pour un départ sans date.
            NextStartsAt = null;
            _nextTrack = null;
            return;
        }

        // Personne n'a regardé pendant le compte à rebours (tous en veille) : il repart, plutôt qu'un morceau qui part au nez du premier revenu.
        if (NextStartsAt is not { } planned || (!_preparing && now - planned >= timings.Absence))
            NextStartsAt = now + timings.Pause;
        if (now >= NextStartsAt && _nextTrack is { } track)
            Start(track, now, timings);
    }

    /// <summary>
    /// Un morceau est à préparer, et c'est à l'appelant de le faire (un seul à la fois) : il rend ensuite <see cref="Load"/> ou
    /// <see cref="PreparationFailed"/>, quoi qu'il arrive.
    /// </summary>
    public bool TryBeginPreparation(DateTimeOffset now)
    {
        if (_preparing || Phase != LivePhase.Countdown || _nextTrack is not null || now < _prepareFrom)
            return false;
        _preparing = true;
        return true;
    }

    /// <summary>Le morceau préparé pour le prochain départ.</summary>
    public void Load(LiveTrack track, DateTimeOffset now)
    {
        _loadedAt = now;
        _preparing = false;
        _nextTrack = track;
    }

    /// <summary>Aucun morceau n'a pu être préparé : on réessaiera un peu plus tard, le train attend.</summary>
    public void PreparationFailed(DateTimeOffset now)
    {
        _preparing = false;
        _prepareFrom = now + PreparationRetry;
    }

    private void ForgetIfGone(Guid playerId, DateTimeOffset now)
    {
        if (_passengers.TryGetValue(playerId, out var passenger) && now - passenger.LastSeenAt >= ForgottenAfter)
            _passengers.Remove(playerId);
    }

    /// <summary>Préparé il y a trop longtemps, ou la veille : à minuit UTC il a pu entrer dans le nouveau Défi du jour (piège 31).</summary>
    private bool IsStale(DateTimeOffset now) => now - _loadedAt >= PreparedTrackLifetime || now.UtcDateTime.Date != _loadedAt.UtcDateTime.Date;

    /// <summary>Le joueur, s'il a pris ce morceau, encore celui du train, et qu'il en connaît le résultat ; sinon vide.</summary>
    /// <param name="afterClose">Révélation ensemble : le résultat n'est connu qu'une fois le morceau fini pour tous.</param>
    private LivePassenger? KnowingResult(Guid playerId, int stopNumber, bool afterClose) =>
        Find(playerId) is { } passenger && Stop?.Number == stopNumber && passenger.StopNumber == stopNumber && passenger.ResultAt(stopNumber) is not null && !(afterClose && Stop.IsOpen)
            ? passenger
            : null;

    private LiveRefusal RefusalFor(Guid playerId, int stopNumber, DateTimeOffset now)
    {
        if (Find(playerId) is not { } passenger || Stop is not { } stop || stop.Number != stopNumber || passenger.StopNumber != stopNumber)
            return LiveRefusal.NotPlaying;
        if (passenger.ResultAt(stopNumber) is { } result)
            return result.Answered ? LiveRefusal.AlreadyAnswered : LiveRefusal.TrackOver;
        return stop.IsOpen && now < stop.EndsAt + AnswerGrace ? LiveRefusal.None : LiveRefusal.TrackOver;
    }

    /// <summary>Les autres passagers de cet arrêt : ils ont leur résultat, ou cherchent encore et donnent signe de vie.</summary>
    private IEnumerable<LivePassenger> OthersOf(LiveStop stop, Guid playerId, DateTimeOffset now, LiveTimings timings) =>
        _passengers.Values.Where(p => p.PlayerId != playerId && p.LastStopNumber == stop.Number && (p.LastResult is not null || p.IsPresent(now, timings.Absence)));

    /// <summary>Ceux qu'on attend : ils jouent le morceau, n'ont pas répondu et donnent signe de vie.</summary>
    private IEnumerable<LivePassenger> Awaited(DateTimeOffset now, LiveTimings timings) =>
        Stop is { IsOpen: true } stop ? _passengers.Values.Where(p => p.IsPlaying(stop) && p.IsPresent(now, timings.Absence)) : [];

    /// <summary>Les faux adversaires qui cherchent encore ; aucun si plus aucun vrai joueur de ce morceau n'est là pour les attendre.</summary>
    private int SimulatedAwaited(DateTimeOffset now, LiveTimings timings) =>
        Stop is { IsOpen: true } stop && _passengers.Values.Any(p => p.LastStopNumber == stop.Number && p.IsPresent(now, timings.Absence))
            ? stop.Simulated.Count(s => s.ResultAt(stop, now) is null)
            : 0;

    /// <summary>Ceux que le prochain morceau emmène : présents, et leur trajet n'est pas terminé.</summary>
    private IEnumerable<LivePassenger> Riders(DateTimeOffset now, LiveTimings timings) =>
        _passengers.Values.Where(p => p.IsPresent(now, timings.Absence) && !p.TripCompleted);

    private void Finish(LivePassenger passenger, LiveStop stop, StopResult result, DateTimeOffset at)
    {
        passenger.Record(result, at);
        _finished.Add(new PlayedTrack(passenger.PlayerId, passenger.TripId, stop.Track.TrackId, result, at, passenger.TripCompleted ? passenger.TotalScore : null));
    }

    private void Close(LiveStop stop, DateTimeOffset at)
    {
        stop.ClosedAt = at;
        foreach (var simulated in stop.Simulated)
        {
            if (!_simulatedTallies.TryGetValue(simulated.Pseudo, out var tally))
                _simulatedTallies[simulated.Pseudo] = tally = new LiveTally();
            tally.Add(stop.Number, simulated.Score);
        }

        foreach (var passenger in _passengers.Values)
        {
            if (passenger.IsPlaying(stop))
                Finish(passenger, stop, StopResult.Missed(stop.Number, passenger.Round.ListenedSeconds, stop.EndsAt - stop.StartsAt), at);
            else
                passenger.Close(stop, at);
        }
    }

    /// <summary>Le morceau part maintenant, pas à l'heure prévue : personne ne perd les secondes d'un extrait arrivé en retard.</summary>
    private void Start(LiveTrack track, DateTimeOffset now, LiveTimings timings)
    {
        _played.Add(track.TrackId);
        Stop = new LiveStop(++_stopCount, track, now, timings.Track, crowd?.Play(timings.Track, Riders(now, timings).Count(), track.FoundRate) ?? []);
        _nextTrack = null;
        NextStartsAt = null;
        foreach (var rider in Riders(now, timings).ToList())
            rider.Enter(Stop);
    }
}
