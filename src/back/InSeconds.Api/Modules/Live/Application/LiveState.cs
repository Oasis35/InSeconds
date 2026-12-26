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
/// <param name="Riders">Les pseudos des autres joueurs à bord ; vide pour qui n'y est pas.</param>
public sealed record LiveStateResponse(
    string Phase, bool Aboard, double? NextInSeconds, int PauseSeconds, int WaitingForOthers, LiveStopResponse? Stop, LiveTripResponse? Trip, IReadOnlyList<DurationScore> Durations, bool Push,
    long Sequence, IReadOnlyList<string> Riders);

/// <summary>Un morceau du train. Rien ne l'identifie avant que ce joueur ait répondu, ou que son temps soit écoulé (piège 31).</summary>
/// <param name="Number">À citer pour écouter et répondre.</param>
/// <param name="RemainingSeconds">Le temps qui reste pour répondre.</param>
/// <param name="TotalSeconds">Le temps donné à ce morceau, figé à son départ.</param>
/// <param name="Playing">Le joueur était à bord à son départ : c'est aussi son morceau.</param>
/// <param name="PreviewUrl">L'extrait, donné au départ du morceau et seulement à ceux qui le jouent.</param>
/// <param name="Waveform">La forme de l'extrait, en base64 ; vide si elle n'est pas calculée.</param>
/// <param name="ListenedSeconds">Ce que le serveur l'a vu écouter : le plancher, retrouvé après un rechargement (piège 35).</param>
/// <param name="Reveal">Son résultat, une fois répondu ou le temps écoulé.</param>
/// <param name="Others">Les autres joueurs de ce morceau, seulement une fois son propre résultat connu.</param>
/// <param name="Answered">Les pseudos des autres qui ont répondu : le fait seul, donné même avant son propre résultat.</param>
/// <param name="Reaction">La réaction qu'il a envoyée à ce morceau.</param>
/// <param name="Sent">Il a répondu et son résultat est retenu jusqu'à la fin du morceau (révélation ensemble).</param>
public sealed record LiveStopResponse(
    int Number, double RemainingSeconds, int TotalSeconds, bool Playing, string? PreviewUrl, string? Waveform, decimal ListenedSeconds, LiveRevealResponse? Reveal,
    IReadOnlyList<LiveOtherResponse> Others, IReadOnlyList<string> Answered, string? Reaction, bool Sent);

/// <summary>Un autre joueur du même morceau : ce qu'il a trouvé et en combien d'écoute, jamais ce qu'il a tapé ni son score.</summary>
/// <param name="Done">Faux : il cherche encore (le reste est alors vide).</param>
public sealed record LiveOtherResponse(string Pseudo, bool Done, bool ArtistCorrect, bool TitleCorrect, decimal ListenedSeconds, string? Reaction);

/// <summary>Le morceau et ce que le joueur en a trouvé.</summary>
/// <param name="Answered">Faux : le temps s'est écoulé sans réponse.</param>
public sealed record LiveRevealResponse(
    bool ArtistCorrect, bool TitleCorrect, int Score, decimal ListenedSeconds, bool Answered,
    string CorrectArtist, string CorrectTitle, string? CoverUrl, long DeezerTrackId);

/// <summary>Le trajet du joueur : ses morceaux dans l'ordre et son total.</summary>
/// <param name="Length">Le nombre de morceaux d'un trajet.</param>
/// <param name="AverageAnswerSeconds">Le temps moyen mis à répondre, en secondes entières ; vide avant le premier résultat.</param>
/// <param name="AverageWaitSeconds">Le temps moyen passé à attendre les autres après sa réponse, en secondes entières.</param>
public sealed record LiveTripResponse(int Length, int TotalScore, bool Completed, double? AverageAnswerSeconds, double? AverageWaitSeconds, IReadOnlyList<LiveTripStopResponse> Stops);

public sealed record LiveTripStopResponse(int StopNumber, bool ArtistCorrect, bool TitleCorrect, int Score, decimal ListenedSeconds, bool Answered);

/// <summary>Compose l'état du train pour le joueur de la requête ; lance au passage la préparation du morceau suivant s'il manque, sans l'attendre.</summary>
public sealed class LiveStateReader(LiveStation station, LiveDispatcher dispatcher, LiveRules rules, ICurrentPlayer current)
{
    public LiveStateResponse Read()
    {
        dispatcher.PrepareNext();
        var playerId = current.PlayerId!.Value;
        return station.Look((train, now, timings) => Compose(train, playerId, now, timings, rules.DurationScores, rules.PushEnabled, rules.RevealTogether, station.NextSequence()));
    }

    internal static LiveStateResponse Compose(
        LiveTrain train, Guid playerId, DateTimeOffset now, LiveTimings timings, IReadOnlyList<DurationScore> durations, bool push, bool together, long sequence)
    {
        var passenger = train.Find(playerId);
        return new LiveStateResponse(
            train.Phase switch { LivePhase.Playing => "playing", LivePhase.Countdown => "countdown", _ => "parked" },
            passenger is not null,
            train.NextStartsAt is { } next ? Until(next, now) : null,
            (int)timings.Pause.TotalSeconds,
            train.WaitingForOthers(playerId, now, timings),
            train.Stop is { } stop ? Stop(train, stop, playerId, now, timings, together) : null,
            passenger is null ? null : Trip(passenger, Withheld(train, together)),
            durations,
            push,
            sequence,
            train.RidersFor(playerId, now, timings));
    }

    /// <summary>L'arrêt dont personne ne connaît encore le résultat : en révélation ensemble, celui qui se joue.</summary>
    private static int? Withheld(LiveTrain train, bool together) => together && train.Stop is { IsOpen: true } stop ? stop.Number : null;

    private static LiveStopResponse Stop(LiveTrain train, LiveStop stop, Guid playerId, DateTimeOffset now, LiveTimings timings, bool together)
    {
        var passenger = train.Find(playerId);
        var remaining = stop.IsOpen ? Until(stop.EndsAt, now) : 0;
        var total = (int)(stop.EndsAt - stop.StartsAt).TotalSeconds;
        if (passenger?.StopNumber != stop.Number)
            return new LiveStopResponse(stop.Number, remaining, total, false, null, null, 0, null, [], [], null, false);

        var track = stop.Track;
        var withheld = Withheld(train, together) == stop.Number;
        var own = passenger!.ResultAt(stop.Number);
        var reveal = !withheld && own is { } result
            ? new LiveRevealResponse(
                result.ArtistCorrect, result.TitleCorrect, result.Score, result.ListenedSeconds, result.Answered,
                track.Names.Artist, track.DisplayTitle, track.CoverUrl, track.DeezerTrackId)
            : null;
        return new LiveStopResponse(
            stop.Number, remaining, total, true, track.PreviewUrl, track.Waveform is { } shape ? Convert.ToBase64String(shape) : null, passenger.Round.ListenedSeconds, reveal,
            withheld ? [] : [.. train.OthersAt(stop, playerId, now, timings).Select(Other)],
            train.AnsweredAt(stop, playerId, now),
            passenger.Reaction,
            withheld && own is not null);
    }

    private static LiveOtherResponse Other(OtherPlayer other) => other.Result is { } result
        ? new LiveOtherResponse(other.Pseudo, true, result.ArtistCorrect, result.TitleCorrect, result.ListenedSeconds, other.Reaction)
        : new LiveOtherResponse(other.Pseudo, false, false, false, 0, null);

    /// <summary>Le trajet sans le morceau dont le résultat est retenu : ni ses points ni sa ligne ne disent ce qui a été trouvé.</summary>
    private static LiveTripResponse Trip(LivePassenger passenger, int? withheld)
    {
        var shown = passenger.Results.Where(r => r.StopNumber != withheld).ToList();
        return new LiveTripResponse(LiveTrain.StopsPerTrip, shown.Sum(r => r.Score), shown.Count >= LiveTrain.StopsPerTrip, Whole(passenger.AverageAnswer), Whole(passenger.AverageWait),
            [.. shown.Select(r => new LiveTripStopResponse(r.StopNumber, r.ArtistCorrect, r.TitleCorrect, r.Score, r.ListenedSeconds, r.Answered))]);
    }

    private static double? Whole(TimeSpan? time) => time is { } t ? Math.Round(t.TotalSeconds) : null;

    private static double Until(DateTimeOffset moment, DateTimeOffset now) => Math.Max(0, Math.Round((moment - now).TotalSeconds, 1));
}
