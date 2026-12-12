namespace InSeconds.Api.Modules.Catalogue.Domain;

/// <summary>
/// Un morceau connu de l'autocomplétion du jeu : artiste et titre (nettoyés), tels que Deezer les a renvoyés à une recherche. L'index n'est
/// jamais rempli depuis le pool (les suggestions diraient alors quels morceaux sont à trouver, piège 31) ni depuis ce qu'un joueur a tapé
/// (piège 36) : une ligne ne vient que d'un résultat de recherche chez Deezer. Aucun <c>player_id</c>, aucun audio, aucune image, aucun identifiant
/// Deezer (pièges 47 et 57). Le sens des colonnes est écrit par <c>PostgresSuggestionIndex</c> ; cette classe ne sert qu'à EF (schéma, migration).
/// </summary>
public sealed class AnswerSuggestion
{
    public const int MaxTextLength = 200;

    /// <summary>Longueur du texte de recherche : artiste, espace, titre, normalisés.</summary>
    public const int MaxSearchTextLength = 2 * MaxTextLength + 1;

    private AnswerSuggestion()
    {
    }

    /// <summary>Artiste et titre normalisés, séparés par <c>|</c> : un morceau n'a qu'une ligne.</summary>
    public string Key { get; private set; } = null!;

    public string Artist { get; private set; } = null!;

    public string Title { get; private set; } = null!;

    /// <summary>Artiste et titre normalisés (minuscules, sans accents, mots séparés par une espace) : ce que cherche l'autocomplétion.</summary>
    public string SearchText { get; private set; } = null!;

    /// <summary>Rang Deezer (popularité), qui ordonne les suggestions ; vide quand Deezer ne le donnait pas.</summary>
    public int? Rank { get; private set; }

    /// <summary>Dernière fois que Deezer a renvoyé ce morceau, mise à jour au plus une fois par jour : la purge se règle dessus.</summary>
    public DateTimeOffset LastSeenAt { get; private set; }
}
