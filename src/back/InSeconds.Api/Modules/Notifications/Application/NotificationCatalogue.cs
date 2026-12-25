using InSeconds.Api.Modules.Notifications.Contracts;

namespace InSeconds.Api.Modules.Notifications.Application;

/// <summary>Toutes les sortes de notification déclarées par les modes.</summary>
public sealed class NotificationCatalogue(IEnumerable<INotificationSource> sources)
{
    public IReadOnlyList<INotificationSource> Sources { get; } = [.. sources];

    public IReadOnlyList<NotificationType> Types { get; } =
        [.. sources.SelectMany(source => source.Types).OrderBy(type => type.Slot).ThenBy(type => type.Key, StringComparer.Ordinal)];

    /// <summary>Au moins une sorte n'est pas coupée.</summary>
    public bool HasActiveType(IReadOnlyCollection<string> disabledTypes) => Types.Any(type => !disabledTypes.Contains(type.Key));
}
