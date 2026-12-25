namespace InSeconds.Api.Modules.Notifications.Domain;

/// <summary>Une notification partie : de quoi ne pas l'envoyer deux fois le même jour. Aucun contenu.</summary>
public sealed class NotificationDelivery
{
    public const int TypeMaxLength = 50;

    private NotificationDelivery()
    {
    }

    public NotificationDelivery(int subscriptionId, string type, DateOnly day, DateTimeOffset sentAt)
    {
        SubscriptionId = subscriptionId;
        Type = type;
        Day = day;
        SentAt = sentAt;
    }

    public int Id { get; private set; }

    public int SubscriptionId { get; private set; }

    public string Type { get; private set; } = string.Empty;

    public DateOnly Day { get; private set; }

    public DateTimeOffset SentAt { get; private set; }
}
