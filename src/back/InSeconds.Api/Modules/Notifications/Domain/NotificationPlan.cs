using InSeconds.Api.Modules.Notifications.Contracts;

namespace InSeconds.Api.Modules.Notifications.Domain;

/// <summary>La journée d'envoi à l'heure de Paris, tirée de la liste des passages (<see cref="NotificationPasses.All"/>).</summary>
public sealed class NotificationPlan
{
    public const string TimeZoneId = "Europe/Paris";

    /// <summary>De 23 h à 5 h, rien ne part : un lancement à la main ne réveille personne.</summary>
    private const int QuietFromHour = 23;

    private const int QuietUntilHour = 5;

    /// <summary>Au-delà, un passage en retard (serveur arrêté) n'est plus rattrapé.</summary>
    private static readonly TimeSpan CatchUp = TimeSpan.FromHours(5);

    /// <summary>Un passage qui n'a pas commencé après ce délai est manqué.</summary>
    private static readonly TimeSpan MissedAfter = TimeSpan.FromHours(1);

    public NotificationPlan(IEnumerable<NotificationPass> passes)
    {
        Passes = [.. passes.OrderBy(pass => pass.Hour)];
        if (Passes.Count == 0 || Passes.Any(pass => IsQuietHour(pass.Hour)))
            throw new ArgumentException("Il faut au moins un passage, et aucun la nuit.", nameof(passes));
        if (Passes.DistinctBy(pass => pass.Hour).Count() != Passes.Count || Passes.DistinctBy(pass => pass.Key).Count() != Passes.Count)
            throw new ArgumentException("Deux passages ont la même heure ou la même clé.", nameof(passes));
    }

    public static TimeZoneInfo TimeZone => TimeZoneInfo.FindSystemTimeZoneById(TimeZoneId);

    /// <summary>Dans l'ordre de la journée.</summary>
    public IReadOnlyList<NotificationPass> Passes { get; }

    /// <summary>Le planning de la tâche.</summary>
    public string Cron => $"0 {string.Join(',', Passes.Select(pass => pass.Hour))} * * *";

    public static bool IsQuiet(DateTimeOffset now) => IsQuietHour(TimeZoneInfo.ConvertTime(now, TimeZone).Hour);

    public NotificationPass? Find(string key) => Passes.FirstOrDefault(pass => pass.Key == key);

    /// <summary>Le passage d'un lancement à cette heure : le dernier dont l'heure est venue, s'il n'est pas trop loin.</summary>
    public NotificationPass? PassAt(DateTimeOffset now)
    {
        if (IsQuiet(now))
            return null;

        var time = TimeZoneInfo.ConvertTime(now, TimeZone).TimeOfDay;
        var pass = Passes.LastOrDefault(pass => TimeSpan.FromHours(pass.Hour) <= time);
        return pass is not null && time - TimeSpan.FromHours(pass.Hour) < CatchUp ? pass : null;
    }

    /// <summary>
    /// L'heure du dernier passage dû s'il n'a pas eu lieu. Un passage qui n'a jamais tourné n'est pas manqué : il vient d'être ajouté.
    /// </summary>
    /// <param name="lastRunAt">Sa dernière exécution connue, planifiée ou à la main.</param>
    public static DateTimeOffset? MissedAt(NotificationPass pass, DateTimeOffset? lastRunAt, DateTimeOffset now)
    {
        var due = LastDue(pass, now);
        return lastRunAt < due ? due : null;
    }

    /// <summary>L'heure du dernier passage dû, une fois laissé le temps de commencer.</summary>
    private static DateTimeOffset LastDue(NotificationPass pass, DateTimeOffset now)
    {
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, TimeZone).DateTime);
        var due = At(today, pass);
        return now - due >= MissedAfter ? due : At(today.AddDays(-1), pass);
    }

    private static DateTimeOffset At(DateOnly day, NotificationPass pass)
    {
        var local = day.ToDateTime(new TimeOnly(pass.Hour, 0));
        return new DateTimeOffset(local, TimeZone.GetUtcOffset(local)).ToUniversalTime();
    }

    private static bool IsQuietHour(int hour) => hour is >= QuietFromHour or < QuietUntilHour;
}
