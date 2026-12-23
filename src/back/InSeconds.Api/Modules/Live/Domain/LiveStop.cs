namespace InSeconds.Api.Modules.Live.Domain;

/// <summary>Un arrêt du train : un morceau joué par tous ceux qui étaient à bord à son départ.</summary>
public sealed class LiveStop
{
    internal LiveStop(int number, LiveTrack track, DateTimeOffset startsAt, TimeSpan duration)
    {
        Number = number;
        Track = track;
        StartsAt = startsAt;
        EndsAt = startsAt + duration;
    }

    /// <summary>Le numéro de l'arrêt depuis le démarrage de l'API : c'est lui que le téléphone cite pour écouter et répondre.</summary>
    public int Number { get; }

    public LiveTrack Track { get; }

    public DateTimeOffset StartsAt { get; }

    /// <summary>La fin du temps, fixée au départ : un réglage changé en route ne raccourcit pas le morceau en cours.</summary>
    public DateTimeOffset EndsAt { get; }

    /// <summary>Le moment où plus personne n'était attendu ; vide tant que le morceau se joue.</summary>
    public DateTimeOffset? ClosedAt { get; internal set; }

    public bool IsOpen => ClosedAt is null;
}
