namespace InSeconds.Api.Modules.Notifications.Contracts;

/// <summary>Un texte de l'admin dans ses deux langues.</summary>
public sealed record LocalizedText(string Fr, string En);

/// <summary>Un passage de la tâche d'envoi : une heure ronde, à l'heure de Paris.</summary>
/// <param name="Key">Clé stable, en minuscules (<c>morning</c>) : elle reste dans l'historique des passages.</param>
/// <param name="Name">Son nom dans l'admin.</param>
public sealed record NotificationPass(string Key, int Hour, LocalizedText Name);

/// <summary>
/// Les passages de la journée, **la seule liste** : le planning de la tâche, la page Système, la relance à la main et l'alerte « passage
/// manqué » en sortent. En ajouter un = une ligne ici, et une notification d'un mode qui le vise.
/// </summary>
public static class NotificationPasses
{
    public static readonly NotificationPass Morning = new("morning", 9, new("Matin", "Morning"));

    public static readonly NotificationPass Evening = new("evening", 20, new("Soir", "Evening"));

    public static IReadOnlyList<NotificationPass> All { get; } = [Morning, Evening];
}

/// <summary>Ce qu'une notification dit au joueur : ses envois se comptent à part dans l'admin.</summary>
/// <param name="Key">Clé stable <c>mode.nom</c>, en minuscules (<c>daily.freeze</c>).</param>
/// <param name="One">Son nom dans l'admin, au singulier (« rappel »).</param>
/// <param name="Many">Le même au pluriel (« rappels »).</param>
public sealed record NotificationKind(string Key, LocalizedText One, LocalizedText Many);

/// <summary>Une sorte de notification.</summary>
/// <param name="Key">
/// Clé stable <c>mode.nom</c>, en minuscules (<c>daily.reminder</c>) : elle interdit d'envoyer deux fois la même chose le même jour.
/// </param>
/// <param name="Pass">Le passage qui l'envoie, un de <see cref="NotificationPasses"/>.</param>
/// <param name="Kinds">Ce qu'elle peut dire, dans l'ordre d'affichage.</param>
public sealed record NotificationType(string Key, NotificationPass Pass, IReadOnlyList<NotificationKind> Kinds);

/// <summary>Le texte d'une notification, et la page du site qu'un toucher ouvre.</summary>
/// <param name="Kind">Ce qu'elle dit, un des <see cref="NotificationType.Kinds"/> de sa sorte.</param>
public sealed record NotificationMessage(NotificationKind Kind, string Title, string Body, string Path);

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
