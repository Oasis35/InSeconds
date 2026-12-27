namespace InSeconds.Api.Modules.Live.Domain;

/// <summary>
/// Ce qu'un jour (UTC) a donné au live : des totaux, sans aucun identifiant, et sans les joueurs simulés (ils n'écrivent aucune réponse). Écrits une fois, la nuit suivante, avant la
/// purge des réponses : ils restent quand elles s'effacent. Un jour compté ne se recompte jamais, et ce qu'un joueur a effacé avant la nuit n'y est
/// pas. Qui est à bord sans rien écouter ni répondre (téléphone en veille) ne compte ni comme joueur ni comme partie.
/// </summary>
public sealed class LiveDayStats
{
    private LiveDayStats()
    {
    }

    public DateOnly Date { get; private set; }

    /// <summary>Les joueurs différents qui ont écouté un morceau ou répondu ce jour-là.</summary>
    public int Players { get; private set; }

    /// <summary>Les parties commencées ce jour-là, à leur premier morceau joué.</summary>
    public int Trips { get; private set; }

    /// <summary>Les réponses données ; un temps écoulé sans réponse n'en est pas une.</summary>
    public int Answers { get; private set; }
}

/// <summary>Les compteurs par jour du live.</summary>
public interface ILiveDayStatsStore
{
    /// <summary>Compte chaque jour qui ne l'est pas encore, du premier jour connu à <paramref name="lastDay"/> compris (un jour sans rien s'écrit à zéro) ; rend le nombre de jours ajoutés.</summary>
    Task<int> CountUntilAsync(DateOnly lastDay, CancellationToken ct);

    /// <summary>Tous les jours connus jusqu'à <paramref name="today"/> compris, du plus ancien au plus récent : ceux déjà comptés, puis ceux que la nuit n'a pas encore comptés, calculés sans rien écrire.</summary>
    Task<IReadOnlyList<LiveDayStats>> ListUntilAsync(DateOnly today, CancellationToken ct);
}
