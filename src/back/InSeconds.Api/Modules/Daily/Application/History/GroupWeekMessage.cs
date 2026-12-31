using InSeconds.Api.Modules.Notifications.Contracts;

namespace InSeconds.Api.Modules.Daily.Application;

/// <summary>Le texte de la notification du lundi.</summary>
public static class GroupWeekMessage
{
    public static readonly NotificationKind Kind =
        new("daily.group_week", new("résultat de groupe", "group result"), new("résultats de groupe", "group results"));

    /// <summary>Un seul groupe : une phrase. Plusieurs : une ligne par groupe dans le même message.</summary>
    public static NotificationMessage Of(IReadOnlyList<GroupWeekLine> lines, bool english)
    {
        if (lines.Count > 1)
        {
            return new NotificationMessage(
                Kind,
                english ? "Last week in your groups" : "La semaine passée dans tes groupes",
                string.Join("\n", lines.Select(line => GroupLine(line, english))), "/");
        }

        var (group, winners, tied, rank) = lines[0];
        var names = Names(winners, english);
        if (rank == 1)
        {
            return english
                ? new NotificationMessage(Kind, "You win the week", tied ? $"{group}: tied with {names}." : $"{group}: you finish first.", "/")
                : new NotificationMessage(Kind, "Tu gagnes la semaine", tied ? $"{group} : ex æquo avec {names}." : $"{group} : tu finis premier.", "/");
        }

        var plural = winners.Count > 1;
        return english
            ? new NotificationMessage(Kind, $"{names} {(plural ? "win" : "wins")} the week", $"{group}: you finish {Ordinal(rank)}.", "/")
            : new NotificationMessage(Kind, $"{names} {(plural ? "gagnent" : "gagne")} la semaine", $"{group} : tu finis {rank}e.", "/");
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
}
