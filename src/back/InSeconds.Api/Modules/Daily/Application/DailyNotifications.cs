using InSeconds.Api.Infrastructure.Time;
using InSeconds.Api.Modules.Daily.Domain;
using InSeconds.Api.Modules.Notifications.Contracts;

namespace InSeconds.Api.Modules.Daily.Application;

/// <summary>
/// Les notifications du défi du jour. Deux sortes seulement, une par créneau : le texte change selon la situation du joueur, jamais de
/// message en plus.
/// </summary>
public sealed class DailyNotifications(
    IDailyStore store, IDailyQueries queries, IGameCalendar calendar, GroupWeekResults weekResults) : INotificationSource
{
    /// <summary>Le matin : le résultat de la semaine du groupe (lundi), la série tenue par un gel, sinon le défi du jour attend.</summary>
    public const string Reminder = "daily.reminder";

    /// <summary>Le soir : un jalon de série à portée, ou la série va se perdre.</summary>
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
            Reminder => await MorningAsync(challenge, language == "en", playerIds, ct),
            StreakAtRisk => await EveningAsync(challenge, language == "en", playerIds, ct),
            _ => new Dictionary<Guid, NotificationMessage>(),
        };
    }

    /// <summary>
    /// Ceux qui n'ont pas encore commencé le défi, avec le mot du gel pour qui lui doit sa série. Le lundi, le résultat de la semaine d'un
    /// groupe remplace ce rappel, y compris pour qui a déjà commencé.
    /// </summary>
    private async Task<Dictionary<Guid, NotificationMessage>> MorningAsync(
        DailyChallenge challenge, bool english, IReadOnlyCollection<Guid> playerIds, CancellationToken ct)
    {
        var started = (await queries.GetSessionStatusesAsync(challenge.Id, playerIds, ct)).Keys;
        var reminder = english
            ? new NotificationMessage("Today's challenge is up", $"{challenge.Tracks.Count} tracks to guess.", "/")
            : new NotificationMessage("Le défi du jour est là", $"{challenge.Tracks.Count} morceaux à deviner.", "/");
        var messages = playerIds.Except(started).ToDictionary(playerId => playerId, _ => reminder);

        foreach (var s in await queries.ListStreaksAsync([.. messages.Keys], ct))
        {
            if (DailyStreak.IsHeldByFreeze(s.CurrentStreak, s.LastPlayedDate, s.Freezes, calendar.Today))
                messages[s.PlayerId] = HeldByFreeze(s, english);
        }

        if (calendar.Today.DayOfWeek == DayOfWeek.Monday)
        {
            foreach (var (playerId, message) in await WeekResultsAsync(english, playerIds, ct))
                messages[playerId] = message;
        }

        return messages;
    }

    private NotificationMessage HeldByFreeze(PlayerStreakRow s, bool english)
    {
        var lastChance = DailyStreak.IsAtRisk(s.CurrentStreak, s.LastPlayedDate, s.Freezes, calendar.Today);
        return english
            ? new NotificationMessage(
                $"A freeze is holding your {s.CurrentStreak}-day streak",
                lastChance ? "Play today or you lose it." : "Play today to keep it.", "/")
            : new NotificationMessage(
                $"Un gel protège ta série de {s.CurrentStreak} jours",
                lastChance ? "Joue aujourd'hui, sinon tu la perds." : "Joue aujourd'hui pour la garder.", "/");
    }

    private async Task<Dictionary<Guid, NotificationMessage>> WeekResultsAsync(
        bool english, IReadOnlyCollection<Guid> playerIds, CancellationToken ct) =>
        (await weekResults.GetAsync(playerIds, ct)).ToDictionary(r => r.Key, r => WeekMessage(r.Value, english));

    // Un seul groupe : une phrase. Plusieurs : une ligne par groupe dans le même message.
    private static NotificationMessage WeekMessage(IReadOnlyList<GroupWeekLine> lines, bool english)
    {
        if (lines.Count > 1)
        {
            return new NotificationMessage(
                english ? "Last week in your groups" : "La semaine dans tes groupes",
                string.Join("\n", lines.Select(line => GroupLine(line, english))), "/");
        }

        var (group, winners, tied, rank) = lines[0];
        var names = Names(winners, english);
        if (rank == 1)
        {
            return english
                ? new NotificationMessage("You win the week", tied ? $"{group}: tied with {names}." : $"{group}: you finish first.", "/")
                : new NotificationMessage("Tu gagnes la semaine", tied ? $"{group} : ex æquo avec {names}." : $"{group} : tu finis premier.", "/");
        }

        var plural = winners.Count > 1;
        return english
            ? new NotificationMessage($"{names} {(plural ? "win" : "wins")} the week", $"{group}: you finish {Ordinal(rank)}.", "/")
            : new NotificationMessage($"{names} {(plural ? "gagnent" : "gagne")} la semaine", $"{group} : tu finis {rank}e.", "/");
    }

    private static string GroupLine(GroupWeekLine line, bool english)
    {
        var names = Names(line.Winners, english);
        if (line.Rank == 1)
        {
            if (english)
                return line.Tied ? $"{line.Group}: you tie with {names}" : $"{line.Group}: you win";
            return line.Tied ? $"{line.Group} : ex æquo avec {names}" : $"{line.Group} : tu gagnes";
        }

        var plural = line.Winners.Count > 1;
        return english
            ? $"{line.Group}: {Ordinal(line.Rank)}, {names} {(plural ? "win" : "wins")}"
            : $"{line.Group} : {line.Rank}e, {names} {(plural ? "gagnent" : "gagne")}";
    }

    private static string Names(IReadOnlyList<string> winners, bool english) => string.Join(english ? " and " : " et ", winners);

    private static string Ordinal(int rank) => (rank % 100) is 11 or 12 or 13
        ? $"{rank}th"
        : (rank % 10) switch { 1 => $"{rank}st", 2 => $"{rank}nd", 3 => $"{rank}rd", _ => $"{rank}th" };

    /// <summary>
    /// Un jalon à portée (<see cref="DailyStreak.MilestoneToday"/>) ou une série en danger (<see cref="DailyStreak.IsAtRisk"/>), et un
    /// défi du jour ni terminé ni abandonné.
    /// </summary>
    private async Task<Dictionary<Guid, NotificationMessage>> EveningAsync(
        DailyChallenge challenge, bool english, IReadOnlyCollection<Guid> playerIds, CancellationToken ct)
    {
        var messages = new Dictionary<Guid, NotificationMessage>();
        foreach (var s in await queries.ListStreaksAsync(playerIds, ct))
        {
            var milestone = DailyStreak.MilestoneToday(s.CurrentStreak, s.LastPlayedDate, s.Freezes, calendar.Today);
            var atRisk = DailyStreak.IsAtRisk(s.CurrentStreak, s.LastPlayedDate, s.Freezes, calendar.Today);
            if (milestone is { } days)
            {
                messages[s.PlayerId] = english
                    ? new NotificationMessage($"Tonight your streak hits {days}", "Play today's challenge to get there.", "/")
                    : new NotificationMessage($"Ce soir ta série passe à {days} jours", "Joue le défi du jour pour y arriver.", "/");
            }
            else if (atRisk)
            {
                messages[s.PlayerId] = english
                    ? new NotificationMessage($"Your {s.CurrentStreak}-day streak is at risk", "Play tonight's challenge to keep it.", "/")
                    : new NotificationMessage($"Ta série de {s.CurrentStreak} jours est en danger", "Joue le défi ce soir pour la garder.", "/");
            }
        }

        var statuses = await queries.GetSessionStatusesAsync(challenge.Id, [.. messages.Keys], ct);
        foreach (var (playerId, status) in statuses)
        {
            if (status is SessionStatus.Completed or SessionStatus.Abandoned)
                messages.Remove(playerId);
        }

        return messages;
    }
}
