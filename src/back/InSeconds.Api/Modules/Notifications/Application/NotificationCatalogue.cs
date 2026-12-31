using InSeconds.Api.Modules.Notifications.Contracts;

namespace InSeconds.Api.Modules.Notifications.Application;

/// <summary>Les notifications déclarées par les modes.</summary>
public sealed class NotificationCatalogue(IEnumerable<INotificationSource> sources)
{
    public IReadOnlyList<INotificationSource> Sources { get; } = [.. sources];

    /// <summary>Les sortes qui partent à ce passage.</summary>
    public IReadOnlyList<NotificationType> TypesOf(NotificationPass pass) =>
        [.. Sources.SelectMany(source => source.Types).Where(type => type.Pass.Key == pass.Key)];
}
