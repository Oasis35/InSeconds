using InSeconds.Api.Modules.Gameplay.Contracts;
using InSeconds.Api.Modules.Live.Domain;
using InSeconds.Api.Modules.Players.Contracts;

namespace InSeconds.Api.Modules.Live.Application;

/// <summary>
/// Le train vu par un joueur, relu toutes les deux secondes. Les moments sont des **durées** (« dans 3 s »), jamais des heures : l'horloge d'un téléphone
/// peut être décalée.
/// </summary>
/// <param name="Phase"><c>parked</c> (à l'arrêt), <c>countdown</c> (un morceau va partir) ou <c>playing</c>.</param>
/// <param name="Aboard">Le joueur est à bord (il a appuyé sur « Monter »).</param>
/// <param name="NextInSeconds">Avant le départ du prochain morceau ; vide hors compte à rebours. À 0, le morceau se fait attendre (Deezer).</param>
/// <param name="PauseSeconds">La durée du compte à rebours entre deux morceaux.</param>
/// <param name="WaitingForOthers">Les autres joueurs qui cherchent encore : un nombre, sans dire lesquels.</param>
/// <param name="Stop">Le morceau en cours, ou le dernier pendant le compte à rebours.</param>
/// <param name="Trip">Le trajet du joueur ; vide s'il n'est pas à bord.</param>
/// <param name="Durations">Les paliers d'écoute et leurs points.</param>
/// <param name="Push">Le direct est ouvert : le téléphone peut se connecter au hub.</param>
/// <param name="Sequence">Monte à chaque état rendu : de deux états reçus, le plus petit est le plus ancien.</param>
/// <param name="Riders">Les autres joueurs à bord, amis de groupe d'abord, donnés aussi à qui n'est pas encore monté.</param>
/// <param name="Hints">Les indices de sa partie.</param>
public sealed record LiveStateResponse(
    string Phase, bool Aboard, double? NextInSeconds, int PauseSeconds, int WaitingForOthers, LiveStopResponse? Stop, LiveTripResponse? Trip, IReadOnlyList<DurationScore> Durations, bool Push,
    long Sequence, IReadOnlyList<LiveRiderResponse> Riders, LiveHintStockResponse Hints);

/// <summary>Le stock d'indices d'une partie, comme au Défi du jour.</summary>
/// <param name="PerTrip">Les indices accordés pour les cinq morceaux (0 : aucun).</param>
/// <param name="Remaining">Ceux qu'il lui reste.</param>
/// <param name="UnlockSeconds">Les durées d'écoute qui ouvrent les niveaux 1, 2, 3 puis 4.</param>
public sealed record LiveHintStockResponse(int PerTrip, int Remaining, IReadOnlyList<decimal> UnlockSeconds);

/// <summary>Un élément révélé par un indice, comme au Défi du jour.</summary>
public sealed record LiveHintFactResponse(string Kind, string Value);

/// <summary>L'indice qu'il a pris sur un morceau.</summary>
/// <param name="Level">Le niveau, figé à la prise (1 à 4).</param>
public sealed record LiveHintResponse(int Level, IReadOnlyList<LiveHintFactResponse> Facts);

/// <summary>Un autre joueur du live : tous les testeurs se voient.</summary>
/// <param name="Friend">Ils ont un groupe en commun.</param>
public sealed record LiveRiderResponse(string Pseudo, bool Friend);

/// <summary>Un morceau du train. Rien ne l'identifie avant que ce joueur ait répondu, ou que son temps soit écoulé (piège 31).</summary>
/// <param name="Number">À citer pour écouter et répondre.</param>
/// <param name="RemainingSeconds">Le temps qui reste pour répondre.</param>
/// <param name="TotalSeconds">Le temps donné à ce morceau, figé à son départ.</param>
/// <param name="Playing">Le joueur était à bord à son départ : c'est aussi son morceau.</param>
/// <param name="PreviewUrl">L'extrait, donné au départ du morceau et seulement à ceux qui le jouent.</param>
/// <param name="Waveform">La forme de l'extrait, en base64 ; vide si elle n'est pas calculée.</param>
/// <param name="ListenedSeconds">Ce que le serveur l'a vu écouter : le plancher, retrouvé après un rechargement (piège 35).</param>
/// <param name="Reveal">Son résultat, une fois répondu ou le temps écoulé.</param>
/// <param name="Players">Combien jouent ce morceau, lui compris ; 0 si ce n'est pas le sien.</param>
/// <param name="Others">Les autres joueurs de ce morceau, seulement une fois son propre résultat connu.</param>
/// <param name="Answered">Les autres qui ont répondu : le fait seul, donné même avant son propre résultat.</param>
/// <param name="Board">Le classement de sa partie avant ce morceau : les autres joueurs de ce morceau, amis d'abord ; jamais un point de ce morceau-ci.</param>
/// <param name="Reaction">La réaction qu'il a envoyée à ce morceau.</param>
/// <param name="Sent">Il a répondu et son résultat est retenu jusqu'à la fin du morceau (révélation ensemble).</param>
/// <param name="Vote">Son vote sur ce morceau (<c>more</c> ou <c>less</c>), vu de lui seul.</param>
/// <param name="Hint">L'indice qu'il a pris sur ce morceau, vu de lui seul.</param>
public sealed record LiveStopResponse(
    int Number, double RemainingSeconds, int TotalSeconds, bool Playing, string? PreviewUrl, string? Waveform, decimal ListenedSeconds, LiveRevealResponse? Reveal,
    int Players, IReadOnlyList<LiveOtherResponse> Others, IReadOnlyList<LiveRiderResponse> Answered, IReadOnlyList<LiveBoardResponse> Board, string? Reaction, bool Sent, string? Vote,
    LiveHintResponse? Hint = null);

/// <summary>Un autre joueur du même morceau : ce qu'il a trouvé, en combien d'écoute et ses points sur ce morceau, jamais ce qu'il a tapé.</summary>
/// <param name="Done">Faux : il cherche encore (le reste est alors vide).</param>
public sealed record LiveOtherResponse(string Pseudo, bool Friend, bool Done, bool ArtistCorrect, bool TitleCorrect, int Score, decimal ListenedSeconds, string? Reaction);

/// <summary>Un autre joueur dans le classement de la partie de celui qui regarde.</summary>
/// <param name="Answered">Il a répondu au morceau en cours : le fait seul.</param>
/// <param name="Points">Ses points sur les morceaux d'avant que celui qui regarde a joués dans cette partie.</param>
/// <param name="Since">Le rang, dans cette partie, du premier morceau joué ensemble ; 1 : depuis le début.</param>
public sealed record LiveBoardResponse(string Pseudo, bool Friend, bool Answered, int Points, int Since);

/// <summary>Le morceau et ce que le joueur en a trouvé.</summary>
/// <param name="Answered">Faux : le temps s'est écoulé sans réponse.</param>
public sealed record LiveRevealResponse(
    bool ArtistCorrect, bool TitleCorrect, int Score, decimal ListenedSeconds, bool Answered,
    string CorrectArtist, string CorrectTitle, string? CoverUrl, long DeezerTrackId);

/// <summary>Le trajet du joueur : ses morceaux dans l'ordre et son total.</summary>
/// <param name="Length">Le nombre de morceaux d'un trajet.</param>
/// <param name="AverageAnswerSeconds">Le temps moyen mis à répondre, en secondes entières ; vide avant le premier résultat.</param>
/// <param name="AverageWaitSeconds">Le temps moyen passé à attendre les autres après sa réponse, en secondes entières.</param>
/// <param name="RecordBefore">Son meilleur total avant cette partie, à comparer à la fin ; vide sans record.</param>
public sealed record LiveTripResponse(int Length, int TotalScore, bool Completed, double? AverageAnswerSeconds, double? AverageWaitSeconds, int? RecordBefore, IReadOnlyList<LiveTripStopResponse> Stops);

public sealed record LiveTripStopResponse(int StopNumber, bool ArtistCorrect, bool TitleCorrect, int Score, decimal ListenedSeconds, bool Answered);

/// <summary>Compose l'état du train pour le joueur de la requête ; lance au passage la préparation du morceau suivant s'il manque, sans l'attendre.</summary>
public sealed class LiveStateReader(LiveStation station, LiveDispatcher dispatcher, LiveRules rules, LiveFriends friends, ICurrentPlayer current)
{
    public LiveStateResponse Read()
    {
        dispatcher.PrepareNext();
        var playerId = current.PlayerId!.Value;
        return station.Look((train, now, timings) => Compose(train, playerId, now, timings, rules, friends.Of(playerId), rules.PushEnabled, station.NextSequence()));
    }

    internal static LiveStateResponse Compose(
        LiveTrain train, Guid playerId, DateTimeOffset now, LiveTimings timings, LiveRules rules, IReadOnlySet<Guid> friends, bool push, long sequence)
    {
        var passenger = train.Find(playerId);
        var together = rules.RevealTogether;
        return new LiveStateResponse(
            train.Phase switch { LivePhase.Playing => "playing", LivePhase.Countdown => "countdown", _ => "parked" },
            passenger is not null,
            train.NextStartsAt is { } next ? Until(next, now) : null,
            (int)timings.Pause.TotalSeconds,
            train.WaitingForOthers(playerId, now, timings),
            train.Stop is { } stop ? Stop(train, stop, playerId, now, timings, friends, together) : null,
            passenger is null ? null : Trip(passenger, train.WithheldStop(together)),
            rules.DurationScores,
            push,
            sequence,
            Riders(train.RidersFor(playerId, now, timings), friends),
            new LiveHintStockResponse(rules.HintsPerTrip, Math.Max(0, rules.HintsPerTrip - (passenger?.HintsUsed ?? 0)), rules.HintUnlockSeconds));
    }

    /// <summary>Les amis d'abord, chacun de son côté dans l'ordre alphabétique : ceux qui ne tiennent pas à l'écran sont les moins connus.</summary>
    private static IReadOnlyList<LiveRiderResponse> Riders(IReadOnlyList<LiveRider> riders, IReadOnlySet<Guid> friends) =>
        [.. riders.Select(r => new LiveRiderResponse(r.Pseudo, IsFriend(r, friends))).OrderByDescending(r => r.Friend)];

    private static bool IsFriend(LiveRider rider, IReadOnlySet<Guid> friends) => rider.PlayerId is { } id && friends.Contains(id);

    private static LiveStopResponse Stop(LiveTrain train, LiveStop stop, Guid playerId, DateTimeOffset now, LiveTimings timings, IReadOnlySet<Guid> friends, bool together)
    {
        var passenger = train.Find(playerId);
        var remaining = stop.IsOpen ? Until(stop.EndsAt, now) : 0;
        var total = (int)(stop.EndsAt - stop.StartsAt).TotalSeconds;
        if (passenger?.StopNumber != stop.Number)
            return new LiveStopResponse(stop.Number, remaining, total, false, null, null, 0, null, 0, [], [], [], null, false, null);

        var track = stop.Track;
        var withheld = train.WithheldStop(together) == stop.Number;
        var own = passenger!.ResultAt(stop.Number);
        var reveal = !withheld && own is { } result
            ? new LiveRevealResponse(
                result.ArtistCorrect, result.TitleCorrect, result.Score, result.ListenedSeconds, result.Answered,
                track.Names.Artist, track.DisplayTitle, track.CoverUrl, track.DeezerTrackId)
            : null;
        return new LiveStopResponse(
            stop.Number, remaining, total, true, track.PreviewUrl, track.Waveform is { } shape ? Convert.ToBase64String(shape) : null, passenger.Round.ListenedSeconds, reveal,
            train.CountAt(stop, playerId, now, timings),
            [.. train.OthersAt(stop, playerId, now, timings, together).Select(o => Other(o, friends))],
            Riders(train.AnsweredAt(stop, playerId, now), friends),
            [.. train.BoardAt(stop, playerId, now, timings).Select(b => new LiveBoardResponse(b.Rider.Pseudo, IsFriend(b.Rider, friends), b.Answered, b.Points, b.Since)).OrderByDescending(b => b.Friend)],
            passenger.Reaction,
            withheld && own is not null,
            passenger.Vote,
            passenger.HintLevel > 0 ? Hint(passenger.HintLevel, track) : null);
    }

    private static LiveHintResponse Hint(int level, LiveTrack track) =>
        new(level, [.. TrackHints.Reveal(level, new HintSubject(track.Names.Artist, track.DisplayTitle, track.ReleaseYear, track.ArtistCountry))
            .Select(f => new LiveHintFactResponse(f.Kind.WireName(), f.Value))]);

    private static LiveOtherResponse Other(OtherPlayer other, IReadOnlySet<Guid> friends) => other.Result is { } result
        ? new LiveOtherResponse(other.Rider.Pseudo, IsFriend(other.Rider, friends), true, result.ArtistCorrect, result.TitleCorrect, result.Score, result.ListenedSeconds, other.Reaction)
        : new LiveOtherResponse(other.Rider.Pseudo, IsFriend(other.Rider, friends), false, false, false, 0, 0, null);

    private static LiveTripResponse Trip(LivePassenger passenger, int? withheld)
    {
        var (shown, score, completed) = passenger.TripShown(withheld);
        return new LiveTripResponse(LiveTrain.StopsPerTrip, score, completed, Whole(passenger.AverageAnswer), Whole(passenger.AverageWait),
            passenger.BestBefore > 0 ? passenger.BestBefore : null,
            [.. shown.Select(r => new LiveTripStopResponse(r.StopNumber, r.ArtistCorrect, r.TitleCorrect, r.Score, r.ListenedSeconds, r.Answered))]);
    }

    private static double? Whole(TimeSpan? time) => time is { } t ? Math.Round(t.TotalSeconds) : null;

    private static double Until(DateTimeOffset moment, DateTimeOffset now) => Math.Max(0, Math.Round((moment - now).TotalSeconds, 1));
}
