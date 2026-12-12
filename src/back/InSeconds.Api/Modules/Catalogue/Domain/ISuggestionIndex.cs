namespace InSeconds.Api.Modules.Catalogue.Domain;

/// <summary>Un morceau à retenir ou retrouvé : artiste et titre déjà nettoyés pour l'affichage.</summary>
public sealed record SuggestionEntry(string Artist, string Title, int? Rank);

/// <summary>Ce que la purge a retiré : les lignes pas revues depuis la durée de conservation, puis celles au-delà du plafond.</summary>
public sealed record SuggestionPurgeResult(int Expired, int Overflow);

/// <summary>
/// L'index local des suggestions de réponse : les morceaux que Deezer a déjà renvoyés à l'autocomplétion, gardés en base pour répondre sans lui
/// (et survivre aux redéploiements, au contraire du cache mémoire). Chaque appel prend son propre contexte : une écriture ne partage jamais la
/// transaction d'une route, ni ne la fait échouer. Une panne est journalisée et ignorée : l'index n'est qu'un raccourci (jamais une erreur au joueur).
/// </summary>
public interface ISuggestionIndex
{
    /// <summary>
    /// Les morceaux dont chaque mot saisi commence un mot de l'artiste ou du titre, les plus populaires d'abord. Le texte saisi n'est jamais écrit ni
    /// journalisé (piège 36). Liste vide en cas de panne.
    /// </summary>
    Task<IReadOnlyList<SuggestionEntry>> SearchAsync(string query, int limit, CancellationToken ct);

    /// <summary>Ajoute ou rafraîchit ces morceaux (rang mis à jour, date de dernier passage au plus une fois par jour).</summary>
    Task RememberAsync(IReadOnlyList<SuggestionEntry> entries, CancellationToken ct);

    /// <summary>Supprime les lignes pas revues depuis <paramref name="keepDays"/> jours, puis les plus anciennes au-delà de <paramref name="maxEntries"/>.</summary>
    Task<SuggestionPurgeResult> PurgeAsync(int keepDays, int maxEntries, CancellationToken ct);
}
