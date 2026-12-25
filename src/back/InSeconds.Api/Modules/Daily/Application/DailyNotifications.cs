using InSeconds.Api.Modules.Notifications.Contracts;

namespace InSeconds.Api.Modules.Daily.Application;

/// <summary>Les notifications du défi du jour.</summary>
public sealed class DailyNotifications : INotificationSource
{
    /// <summary>Le matin : le défi du jour attend.</summary>
    public const string Reminder = "daily.reminder";

    public IReadOnlyList<NotificationType> Types { get; } = [new(Reminder, NotificationSlot.Morning)];
}
