using InSeconds.Api.Modules.Notifications.Contracts;

namespace InSeconds.Api.Modules.Notifications.Domain;

/// <summary>Le créneau d'un passage de la tâche, d'après l'heure de Paris. La nuit, aucun : un lancement à la main n'y réveille personne.</summary>
public static class NotificationSchedule
{
    public const string TimeZoneId = "Europe/Paris";

    public static TimeZoneInfo TimeZone => TimeZoneInfo.FindSystemTimeZoneById(TimeZoneId);

    public static NotificationSlot? SlotAt(DateTimeOffset now) => TimeZoneInfo.ConvertTime(now, TimeZone).Hour switch
    {
        >= 5 and < 14 => NotificationSlot.Morning,
        >= 17 and < 23 => NotificationSlot.Evening,
        _ => null,
    };
}
