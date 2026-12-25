using InSeconds.Api.Infrastructure.Time;
using InSeconds.Api.Modules.Daily.Domain;
using InSeconds.Api.Modules.Notifications.Contracts;

namespace InSeconds.Api.Modules.Daily.Application;

/// <summary>Les notifications du défi du jour.</summary>
public sealed class DailyNotifications(IDailyStore store, IGameCalendar calendar) : INotificationSource
{
    /// <summary>Le matin : le défi du jour attend.</summary>
    public const string Reminder = "daily.reminder";

    public IReadOnlyList<NotificationType> Types { get; } = [new(Reminder, NotificationSlot.Morning)];

    /// <summary>Le rappel du matin : ceux qui n'ont pas encore commencé le défi d'aujourd'hui, et personne s'il n'y en a pas.</summary>
    public async Task<IReadOnlyDictionary<Guid, NotificationMessage>> ComposeAsync(
        string typeKey, string language, IReadOnlyCollection<Guid> playerIds, CancellationToken ct)
    {
        if (typeKey != Reminder || await store.FindChallengeAsync(calendar.Today, ct) is not { } challenge)
            return new Dictionary<Guid, NotificationMessage>();

        var started = await store.ListPlayersWithSessionAsync(challenge.Id, playerIds, ct);
        var message = language == "en"
            ? new NotificationMessage("Today's challenge is up", $"{challenge.Tracks.Count} tracks to guess.", "/")
            : new NotificationMessage("Le défi du jour est là", $"{challenge.Tracks.Count} morceaux à deviner.", "/");
        return playerIds.Except(started).ToDictionary(playerId => playerId, _ => message);
    }
}
