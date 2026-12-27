namespace InSeconds.Api.Modules.Players.Contracts;

/// <summary>Un joueur a joué ce jour-là (UTC) dans un mode ; « a joué » est la règle du mode, celle de ses propres chiffres par jour (une partie commencée au Défi et sur les playlists, une écoute ou une réponse au Live).</summary>
public sealed record PlayerActiveDay(Guid PlayerId, DateOnly Day);

/// <summary>
/// Les jours où un joueur a joué dans un mode, pour compter chaque joueur une seule fois quel que soit le mode. Chaque mode **ajoute** son implémentation au conteneur
/// (<c>services.AddScoped&lt;IPlayerActivitySource, …&gt;()</c>) ; Players les réunit (<c>PlayerActivity</c>) et n'en connaît aucun.
/// </summary>
public interface IPlayerActivitySource
{
    /// <summary>Le nom du mode (<c>daily</c>), en minuscules, unique parmi les modes.</summary>
    string Mode { get; }

    /// <summary>Depuis combien de jours toutes ses parties sont encore en base ; vide s'il ne les purge jamais. Plus loin, une période ne se compare pas à une autre.</summary>
    int? KeptDays { get; }

    /// <summary>
    /// Qui arrive sur le jeu arrive pour ce mode (celui de l'accueil) : toutes les arrivées comptent dans son audience. Sinon, seulement celles des joueurs qui
    /// ont joué ce mode le jour de leur arrivée.
    /// </summary>
    bool CountsEveryArrival { get; }

    /// <summary>Le premier jour du mode, parmi ce qui est encore en base (le premier défi, la première partie) : aucun jour d'avant ne compte dans une moyenne ; vide si personne n'a pu y jouer.</summary>
    Task<DateOnly?> FindFirstDayAsync(CancellationToken ct);

    /// <summary>Les jours joués entre <paramref name="first"/> et <paramref name="last"/> compris, chacun une seule fois par joueur ; seulement ce qui est encore en base : un mode qui purge ses parties (90 jours au Live) ne dit rien des jours d'avant.</summary>
    Task<IReadOnlyList<PlayerActiveDay>> ListActiveDaysAsync(DateOnly first, DateOnly last, CancellationToken ct);

    /// <summary>Ceux de <paramref name="players"/> qui ont joué avant <paramref name="day"/> (exclu), parmi ce qui est encore en base : les autres y sont nouveaux.</summary>
    Task<IReadOnlyCollection<Guid>> ListPlayersBeforeAsync(IReadOnlyCollection<Guid> players, DateOnly day, CancellationToken ct);

    /// <summary>Les joueurs différents de ce jour dans ce mode ; pour un jour déjà compté par la nuit, le chiffre gardé : il reste vrai une fois les parties purgées.</summary>
    Task<int> CountPlayersAsync(DateOnly day, CancellationToken ct);
}
