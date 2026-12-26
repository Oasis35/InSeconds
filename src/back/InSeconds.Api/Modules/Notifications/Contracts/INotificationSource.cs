namespace InSeconds.Api.Modules.Notifications.Contracts;

/// <summary>Le créneau d'envoi d'une notification, à l'heure de Paris.</summary>
public enum NotificationSlot
{
    /// <summary>9 h.</summary>
    Morning,

    /// <summary>20 h.</summary>
    Evening,
}

/// <summary>Une sorte de notification.</summary>
/// <param name="Key">
/// Clé stable <c>mode.nom</c>, en minuscules (<c>daily.reminder</c>) : le profil du joueur en fait une ligne (libellé
/// <c>account.notifications.types.mode_nom</c>) et l'abonnement garde les clés coupées. Ne jamais la renommer.
/// </param>
public sealed record NotificationType(string Key, NotificationSlot Slot);

/// <summary>Le texte d'une notification, et la page du site qu'un toucher ouvre.</summary>
public sealed record NotificationMessage(string Title, string Body, string Path);

/// <summary>
/// Les notifications d'un mode. Chaque mode **ajoute** son implémentation au conteneur, comme ses autres contrats : le module
/// Notifications les lit toutes sans connaître aucun mode.
/// </summary>
public interface INotificationSource
{
    IReadOnlyList<NotificationType> Types { get; }

    /// <summary>
    /// Le message de cette sorte, maintenant, pour ces joueurs. Un joueur absent de la réponse n'est pas prévenu (rien à lui dire : il a déjà
    /// joué, ou le mode n'a rien aujourd'hui).
    /// </summary>
    /// <param name="language"><c>fr</c> ou <c>en</c>.</param>
    Task<IReadOnlyDictionary<Guid, NotificationMessage>> ComposeAsync(
        string typeKey, string language, IReadOnlyCollection<Guid> playerIds, CancellationToken ct);
}
