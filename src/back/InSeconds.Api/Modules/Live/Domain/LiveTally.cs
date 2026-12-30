namespace InSeconds.Api.Modules.Live.Domain;

/// <summary>Un autre joueur du morceau en cours dans le classement de la partie : ce que voit aussi celui qui cherche encore, donc rien de ce morceau-ci.</summary>
/// <param name="Answered">Il a répondu à ce morceau : le fait seul.</param>
/// <param name="Points">Ses points sur les morceaux d'avant que celui qui regarde a joués dans sa partie en cours : tous partent de zéro en même temps que lui.</param>
/// <param name="Since">Le rang, dans cette partie, du premier morceau qu'ils ont joué ensemble ; 1 : depuis le début.</param>
public sealed record BoardPlayer(LiveRider Rider, bool Answered, int Points, int Since);

/// <summary>Les points d'un joueur, arrêt par arrêt : ils survivent à ses trajets, les autres sont peut-être au milieu du leur.</summary>
internal sealed class LiveTally
{
    /// <summary>Un trajet peut s'étaler (joueur en veille), sans dépasser <see cref="LiveTrain.ForgottenAfter"/> entre deux morceaux.</summary>
    private const int MaxStops = 60;

    private readonly SortedDictionary<int, int> _points = [];

    internal void Add(int stopNumber, int score)
    {
        _points[stopNumber] = score;
        if (_points.Count > MaxStops)
            _points.Remove(_points.Keys.First());
    }

    /// <param name="before">Les arrêts d'avant celui en cours, dans l'ordre.</param>
    internal (int Points, int Since) Over(IReadOnlyList<int> before)
    {
        var shared = before.Where(_points.ContainsKey).ToList();
        return (shared.Sum(n => _points[n]), 1 + (shared.Count > 0 ? before.TakeWhile(n => n != shared[0]).Count() : before.Count));
    }
}
