using InSeconds.Api.Infrastructure.Time;
using InSeconds.Api.Modules.Daily.Domain;
using InSeconds.Api.Modules.Notifications.Contracts;

namespace InSeconds.Api.Modules.Daily.Application;

/// <summary>Les notifications du défi du jour.</summary>
public sealed class DailyNotifications(IDailyStore store, IGameCalendar calendar) : INotificationSource
{
    /// <summary>Le matin : le défi du jour attend.</summary>
    public const string Reminder = "daily.reminder";

    /// <summary>Le soir : la série va se perdre.</summary>
    public const string StreakAtRisk = "daily.streak";

    /// <summary>En dessous, une série ne vaut pas qu'on dérange.</summary>
    private const int MinStreakToWarn = 3;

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
        var started = await store.ListPlayersWithSessionAsync(challenge.Id, playerIds, ct);
        var message = english
            ? new NotificationMessage("Today's challenge is up", $"{challenge.Tracks.Count} tracks to guess.", "/")
            : new NotificationMessage("Le défi du jour est là", $"{challenge.Tracks.Count} morceaux à deviner.", "/");
        return playerIds.Except(started).ToDictionary(playerId => playerId, _ => message);
    }

    /// <summary>
    /// Une série d'au moins <see cref="MinStreakToWarn"/> jours, jouée hier, sans aucun gel pour la couvrir, et un défi d'aujourd'hui ni
    /// terminé ni abandonné (une partie en cours compte encore).
    /// </summary>
    private async Task<Dictionary<Guid, NotificationMessage>> StreakAtRiskAsync(
        DailyChallenge challenge, bool english, IReadOnlyCollection<Guid> playerIds, CancellationToken ct)
    {
        var streaks = await store.ListStreaksWithoutFreezeAsync(playerIds, calendar.Today.AddDays(-1), MinStreakToWarn, ct);
        var finished = (await store.ListPlayersWithFinishedSessionAsync(challenge.Id, [.. streaks.Keys], ct)).ToHashSet();
        return streaks.Where(streak => !finished.Contains(streak.Key)).ToDictionary(
            streak => streak.Key,
            streak => english
                ? new NotificationMessage($"Your {streak.Value}-day streak is at risk", "Play tonight's challenge to keep it.", "/")
                : new NotificationMessage($"Ta série de {streak.Value} jours est en danger", "Joue le défi ce soir pour la garder.", "/"));
    }
}
