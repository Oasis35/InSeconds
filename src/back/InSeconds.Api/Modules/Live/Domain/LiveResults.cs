namespace InSeconds.Api.Modules.Live.Domain;

/// <summary>Un morceau joué par un vrai joueur, à garder en base : sa réponse, ou le temps écoulé sans elle. Jamais le texte saisi.</summary>
/// <param name="TripId">Le trajet dont il fait partie : ses cinq morceaux font une partie.</param>
/// <param name="TripScore">Le total du trajet, quand ce morceau le termine ; vide sinon.</param>
public sealed record PlayedTrack(Guid PlayerId, Guid TripId, int TrackId, StopResult Result, DateTimeOffset PlayedAt, int? TripScore)
{
    /// <summary>L'artiste ou le titre, comme au Défi du jour.</summary>
    public bool Found => Result.ArtistCorrect || Result.TitleCorrect;

    /// <summary>Qui n'a rien écouté (téléphone en veille, page quittée) ne dit rien de la difficulté du morceau.</summary>
    public bool CountsForDifficulty => Result.ListenedSeconds > 0;

    /// <summary>Le total à comparer au record ; vide en cours de trajet, ou sans aucun point.</summary>
    public int? RecordCandidate => TripScore is > 0 ? TripScore : null;
}

/// <summary>Une réponse gardée, le temps de <see cref="LiveRetention.Answers"/>.</summary>
public sealed class LiveAnswer
{
    public long Id { get; private init; }

    public Guid PlayerId { get; private init; }

    public Guid TripId { get; private init; }

    /// <summary>Vide : le morceau a été supprimé du pool depuis, le trajet garde ses points.</summary>
    public int? TrackId { get; private init; }

    public bool ArtistCorrect { get; private init; }

    public bool TitleCorrect { get; private init; }

    public int Score { get; private init; }

    public decimal ListenedSeconds { get; private init; }

    /// <summary>Faux : le temps s'est écoulé sans réponse.</summary>
    public bool Answered { get; private init; }

    public DateTimeOffset PlayedAt { get; private init; }
}

/// <summary>Le meilleur trajet d'un joueur, gardé tant que son compte existe.</summary>
public sealed class LiveRecord
{
    public Guid PlayerId { get; private init; }

    public int Score { get; private init; }

    public DateTimeOffset SetAt { get; private init; }
}

/// <summary>Ce que donne un morceau au live, tous joueurs réunis : des totaux, jamais qui. Ils restent quand une réponse est purgée ou un compte effacé.</summary>
public sealed class TrackTally
{
    public int TrackId { get; private init; }

    public int Answers { get; private init; }

    public int Found { get; private init; }

    public decimal ListenedSeconds { get; private init; }
}

/// <summary>Durée de conservation des réponses, annoncée sur la page confidentialité : la changer, c'est aussi changer ce texte.</summary>
public static class LiveRetention
{
    public static readonly TimeSpan Answers = TimeSpan.FromDays(90);
}

/// <summary>Les résultats du live en base.</summary>
public interface ILiveResultStore
{
    /// <summary>Garde un morceau joué, l'ajoute aux totaux du morceau, et améliore le record du joueur s'il termine un meilleur trajet. D'un compte effacé entre-temps, seul le total du morceau garde trace, sans lui.</summary>
    Task SaveAsync(PlayedTrack played, CancellationToken ct);

    /// <summary>Le meilleur trajet du joueur ; vide sans aucun point.</summary>
    Task<int?> FindRecordAsync(Guid playerId, CancellationToken ct);

    /// <summary>La meilleure partie entière de chaque joueur, parmi celles finies depuis ce moment ; un joueur qui n'en a pas est absent.</summary>
    /// <param name="players">Ces joueurs seulement ; <c>null</c> : tous.</param>
    Task<IReadOnlyList<BestTrip>> ListBestTripsAsync(DateTimeOffset since, IReadOnlyCollection<Guid>? players, CancellationToken ct);

    /// <summary>Supprime les réponses d'avant ce moment ; rend leur nombre.</summary>
    Task<int> DeleteAnswersBeforeAsync(DateTimeOffset before, CancellationToken ct);
}
