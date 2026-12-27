namespace InSeconds.Api.Modules.Catalogue.Contracts;

/// <summary>Ce que les joueurs disent d'un morceau après l'avoir entendu : deux compteurs, sans aucun joueur.</summary>
/// <param name="More">Combien veulent l'entendre encore.</param>
/// <param name="Less">Combien veulent l'entendre moins souvent.</param>
public sealed record TrackFeedback(int More, int Less)
{
    public static readonly TrackFeedback None = new(0, 0);

    public TrackFeedback Plus(TrackFeedback other)
    {
        ArgumentNullException.ThrowIfNull(other);
        return new TrackFeedback(More + other.More, Less + other.Less);
    }
}

/// <summary>
/// L'avis des joueurs recueilli **par un mode** : le mode l'implémente et l'**ajoute** au conteneur (Catalogue ne connaît aucun mode). L'admin le lit dans
/// Morceaux ; rien d'autre n'en découle dans Catalogue (ni retrait, ni effet sur le tirage d'un autre mode).
/// </summary>
public interface ITrackFeedback
{
    /// <summary>Les morceaux qui ont un avis ; les autres sont absents.</summary>
    Task<IReadOnlyDictionary<int, TrackFeedback>> ListAsync(CancellationToken ct);
}
