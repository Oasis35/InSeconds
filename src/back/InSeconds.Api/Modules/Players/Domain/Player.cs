namespace InSeconds.Api.Modules.Players.Domain;

/// <summary>
/// Un joueur. Invité tant qu'il n'a pas de compte (<see cref="Account"/>) : aucun indicateur
/// <c>is_guest</c>. Un joueur effacé disparaît pour de bon, avec ses données de jeu
/// (<c>AccountErasure</c>) : pas de suppression logique.
/// </summary>
public sealed class Player
{
    private Player()
    {
    }

    public Guid Id { get; private set; }

    public DateTimeOffset CreatedAt { get; private set; }

    /// <summary>Dernière visite, notée au plus toutes les 5 minutes par la validation du cookie.</summary>
    public DateTimeOffset? LastSeenAt { get; private set; }

    /// <summary>
    /// D'où vient le joueur, nettoyée par <see cref="Domain.AcquisitionSource"/> : notée à la création de l'invité, jamais changée
    /// ensuite. Vide pour un joueur créé par un lien de connexion, ou avant que la source ne soit notée.
    /// </summary>
    public string? AcquisitionSource { get; private set; }

    /// <summary>
    /// La classe de l'appareil de la première visite (<c>phone</c>, <c>tablet</c> ou <c>desktop</c>), déduite de l'en-tête du navigateur à la
    /// création de l'invité, jamais changée ensuite. Vide pour un joueur créé par un lien de connexion, ou avant qu'on la note.
    /// **Plus notée** : seules restent les valeurs d'avant, pour la copie des données du joueur.
    /// </summary>
    public string? DeviceClass { get; private set; }


    public static Player CreateGuest(Guid id, DateTimeOffset now, string? acquisitionSource = null) =>
        new() { Id = id, CreatedAt = now, LastSeenAt = now, AcquisitionSource = acquisitionSource };
}
