using InSeconds.Api.Infrastructure.Time;
using InSeconds.Api.Modules.Daily.Domain;
using InSeconds.Api.Modules.Notifications.Contracts;

namespace InSeconds.Api.Modules.Daily.Application;

/// <summary>Les notifications du défi du jour.</summary>
public sealed class DailyNotifications(IDailyStore store, IDailyQueries queries, IGameCalendar calendar) : INotificationSource
{
    /// <summary>Le matin : le défi du jour attend.</summary>
    public const string Reminder = "daily.reminder";

    /// <summary>Le soir : la série va se perdre.</summary>
    public const string StreakAtRisk = "daily.streak";

    public IReadOnlyList<NotificationType> Types { get; } =
        [new(Reminder, NotificationSlot.Morning), new(StreakAtRisk, NotificationSlot.Evening)];

    /// <summary>Personne n'est prévenu s'il n'y a pas de défi aujourd'hui.</summary>
    public async Task<IReadOnlyDictionary<Guid, NotificationMessage>> ComposeAsync(
        string typeKey, string language, IReadOnlyCollection<Guid> playerIds, CancellationToken ct)
    {
        if (await store.FindChallengeAsync(calendar.Today, ct) is not { } challenge)
            return new Dictionary<Guid, NotificationMessage>();

        return typeKey switch
        {
            Reminder => await ReminderAsync(challenge, language == "en", playerIds, ct),
            StreakAtRisk => await StreakAtRiskAsync(challenge, language == "en", playerIds, ct),
            _ => new Dictionary<Guid, NotificationMessage>(),
        };
    }

    /// <summary>Ceux qui n'ont pas encore commencé le défi.</summary>
    private async Task<Dictionary<Guid, NotificationMessage>> ReminderAsync(
        DailyChallenge challenge, bool english, IReadOnlyCollection<Guid> playerIds, CancellationToken ct)
    {
        var started = (await queries.GetSessionStatusesAsync(challenge.Id, playerIds, ct)).Keys;
        var message = english
            ? new NotificationMessage("Today's challenge is up", $"{challenge.Tracks.Count} tracks to guess.", "/")
            : new NotificationMessage("Le défi du jour est là", $"{challenge.Tracks.Count} morceaux à deviner.", "/");
        return playerIds.Except(started).ToDictionary(playerId => playerId, _ => message);
    }

    /// <summary>Une série en danger (<see cref="DailyStreak.IsAtRisk"/>) et un défi du jour ni terminé ni abandonné.</summary>
    private async Task<Dictionary<Guid, NotificationMessage>> StreakAtRiskAsync(
        DailyChallenge challenge, bool english, IReadOnlyCollection<Guid> playerIds, CancellationToken ct)
    {
        var atRisk = (await queries.ListStreaksAsync(playerIds, ct))
            .Where(s => DailyStreak.IsAtRisk(s.CurrentStreak, s.LastPlayedDate, s.Freezes, calendar.Today))
            .ToList();
        var statuses = await queries.GetSessionStatusesAsync(challenge.Id, [.. atRisk.Select(s => s.PlayerId)], ct);
        return atRisk
            .Where(s => !statuses.TryGetValue(s.PlayerId, out var status) || status is not (SessionStatus.Completed or SessionStatus.Abandoned))
            .ToDictionary(
                s => s.PlayerId,
                s => english
                    ? new NotificationMessage($"Your {s.CurrentStreak}-day streak is at risk", "Play tonight's challenge to keep it.", "/")
                    : new NotificationMessage($"Ta série de {s.CurrentStreak} jours est en danger", "Joue le défi ce soir pour la garder.", "/"));
    }
}
