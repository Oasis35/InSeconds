namespace InSeconds.Api.Modules.Catalogue.Contracts;

/// <summary>Ce que donne un morceau dans un mode, à lire comme sa difficulté : des totaux, sans aucun joueur.</summary>
/// <param name="Answers">Combien de fois un joueur l'a entendu.</param>
/// <param name="Found">Parmi elles, celles où il a trouvé l'artiste ou le titre.</param>
/// <param name="ListenedSeconds">Les secondes écoutées, additionnées.</param>
public sealed record TrackTotals(int Answers, int Found, decimal ListenedSeconds)
{
    public static readonly TrackTotals None = new(0, 0, 0);

    public TrackTotals Plus(TrackTotals other)
    {
        ArgumentNullException.ThrowIfNull(other);
        return new TrackTotals(Answers + other.Answers, Found + other.Found, ListenedSeconds + other.ListenedSeconds);
    }
}

/// <summary>
/// La difficulté des morceaux mesurée **par un mode** qui en garde lui-même les totaux : le mode l'implémente et l'**ajoute** au conteneur. L'admin la lit dans
/// Morceaux, à part du taux des modes qui décrivent leur usage du pool (<see cref="ITrackUsage"/>).
/// </summary>
public interface ITrackDifficulty
{
    /// <summary>Ce que donnent les morceaux entendus dans ce mode ; un morceau que personne n'a entendu est absent.</summary>
    Task<IReadOnlyDictionary<int, TrackTotals>> ListTotalsAsync(CancellationToken ct);
}
