namespace InSeconds.Api.Modules.Playlists.Domain;

/// <summary>
/// Ce qu'un jour (UTC) a donné sur les défis sur playlist : des totaux, sans aucun identifiant. Écrits une fois, la nuit suivante, avant la purge des défis : ils restent quand les
/// parties s'effacent. Un jour compté ne se recompte jamais, et ce qu'un joueur a supprimé avant la nuit n'y est pas.
/// </summary>
public sealed class PlaylistDayStats
{
    private PlaylistDayStats()
    {
    }

    public DateOnly Date { get; private set; }

    /// <summary>Les défis créés ce jour-là, nouveaux tirages compris.</summary>
    public int ChallengesCreated { get; private set; }

    public int SessionsStarted { get; private set; }

    /// <summary>Les parties terminées ce jour-là (leur dernière réponse), quel que soit le jour où elles ont commencé ; pas les abandons.</summary>
    public int SessionsFinished { get; private set; }

    /// <summary>Les joueurs différents qui ont commencé une partie ou répondu ce jour-là.</summary>
    public int Players { get; private set; }
}

/// <summary>Les compteurs par jour des défis sur playlist.</summary>
public interface IPlaylistDayStatsStore
{
    /// <summary>Compte chaque jour qui ne l'est pas encore, du premier jour connu à <paramref name="lastDay"/> compris (un jour sans rien s'écrit à zéro) ; rend le nombre de jours ajoutés.</summary>
    Task<int> CountUntilAsync(DateOnly lastDay, CancellationToken ct);

    /// <summary>Tous les jours connus jusqu'à <paramref name="today"/> compris, du plus ancien au plus récent : ceux déjà comptés, puis ceux que la nuit n'a pas encore comptés, calculés sans rien écrire.</summary>
    Task<IReadOnlyList<PlaylistDayStats>> ListUntilAsync(DateOnly today, CancellationToken ct);
}
