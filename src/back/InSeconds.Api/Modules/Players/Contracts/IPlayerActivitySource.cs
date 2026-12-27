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

    /// <summary>Le premier jour où quelqu'un a joué, parmi ce qui est encore en base ; vide si personne.</summary>
    Task<DateOnly?> FindFirstDayAsync(CancellationToken ct);

    /// <summary>Les jours joués entre <paramref name="first"/> et <paramref name="last"/> compris, chacun une seule fois par joueur ; seulement ce qui est encore en base : un mode qui purge ses parties (90 jours au Live) ne dit rien des jours d'avant.</summary>
    Task<IReadOnlyList<PlayerActiveDay>> ListActiveDaysAsync(DateOnly first, DateOnly last, CancellationToken ct);

    /// <summary>Les joueurs différents de ce jour dans ce mode ; pour un jour déjà compté par la nuit, le chiffre gardé : il reste vrai une fois les parties purgées.</summary>
    Task<int> CountPlayersAsync(DateOnly day, CancellationToken ct);
}
