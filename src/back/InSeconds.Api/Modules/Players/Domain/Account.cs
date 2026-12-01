namespace InSeconds.Api.Modules.Players.Domain;

/// <summary>
/// Le compte d'un joueur : email vérifié, pseudo. Créé par la
/// connexion par lien magique : conversion de l'invité du navigateur, ou nouveau joueur. Un compte
/// déjà lié n'est jamais converti (piège 30). <see cref="LinkedAt"/> est vide pour les plus anciens
/// comptes, dont la date de création du compte est inconnue. Le rôle admin est le droit <c>players.admin</c> de la table des droits, jamais une colonne du compte.
/// </summary>
public sealed class Account
{
    private Account()
    {
    }

    public Guid PlayerId { get; private set; }

    public string Email { get; private set; } = null!;

    public string Pseudo { get; private set; } = null!;

    public DateTimeOffset? LinkedAt { get; private set; }

    /// <param name="email">Adresse vérifiée (lien magique), déjà normalisée.</param>
    public static Account Create(Guid playerId, string email, string pseudo, DateTimeOffset now) =>
        new() { PlayerId = playerId, Email = email, Pseudo = pseudo, LinkedAt = now };

    public void Rename(string pseudo) => Pseudo = pseudo;

    /// <param name="email">Nouvelle adresse, confirmée par le lien envoyé à cette adresse, déjà normalisée.</param>
    public void ChangeEmail(string email) => Email = email;
}
