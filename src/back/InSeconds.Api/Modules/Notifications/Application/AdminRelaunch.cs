using Hangfire;
using InSeconds.Api.Infrastructure.Errors;
using InSeconds.Api.Infrastructure.Time;
using InSeconds.Api.Modules.Notifications.Contracts;
using InSeconds.Api.Modules.Notifications.Domain;
using Microsoft.AspNetCore.Mvc;
using Wolverine;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Notifications.Application;

/// <summary>Codes d'erreur des notifications, stables : le front les traduit (<c>ERROR_MESSAGE_KEYS</c>).</summary>
public static class NotificationsErrorCodes
{
    public const string UnknownPass = "notifications.unknown_pass";

    /// <summary>De 23 h à 5 h, heure de Paris, rien ne part.</summary>
    public const string QuietHours = "notifications.quiet_hours";
}

internal static class RelaunchRules
{
    public static ProblemDetails Check(string pass, NotificationPlan plan, IGameCalendar calendar)
    {
        if (plan.Find(pass) is null)
            return ApiProblem.Of(StatusCodes.Status404NotFound, NotificationsErrorCodes.UnknownPass, "Passage inconnu.");
        return NotificationPlan.IsQuiet(calendar.Now)
            ? ApiProblem.Of(StatusCodes.Status409Conflict, NotificationsErrorCodes.QuietHours, "Aucun envoi entre 23 h et 5 h.")
            : WolverineContinue.NoProblems;
    }
}

/// <param name="ToSend">Appareils que la relance préviendrait maintenant.</param>
/// <param name="AlreadySent">Appareils qui ont déjà reçu ce passage aujourd'hui : ils ne le reçoivent pas deux fois.</param>
public sealed record RelaunchPreview(int ToSend, int AlreadySent);

public static class PreviewRelaunchEndpoint
{
    public static ProblemDetails Validate(string pass, [NotBody] NotificationPlan plan, [NotBody] IGameCalendar calendar) =>
        RelaunchRules.Check(pass, plan, calendar);

    /// <summary><c>GET /api/admin/notifications/passes/{pass}/relaunch</c> : ce que relancer ce passage enverrait. N'envoie rien.</summary>
    [WolverineGet("/api/admin/notifications/passes/{pass}/relaunch", OperationId = "previewNotificationRelaunch")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public static async Task<RelaunchPreview> Get(
        string pass, [NotBody] NotificationPlan plan, [NotBody] NotificationCatalogue catalogue, [NotBody] INotificationStore store,
        [NotBody] IGameCalendar calendar, [NotBody] IMessageBus bus, CancellationToken ct)
    {
        var due = await bus.InvokeAsync<DueNotifications>(new ListDueNotifications(pass), ct);
        var types = catalogue.TypesOf(plan.Find(pass)!).Select(type => type.Key).ToHashSet();
        var delivered = (await store.ListDeliveredAsync(calendar.Today, ct)).Where(d => types.Contains(d.TypeKey));
        return new RelaunchPreview(
            due.Items.Select(item => item.SubscriptionId).Distinct().Count(), delivered.Select(d => d.SubscriptionId).Distinct().Count());
    }
}

public static class RelaunchPassEndpoint
{
    public static ProblemDetails Validate(string pass, [NotBody] NotificationPlan plan, [NotBody] IGameCalendar calendar) =>
        RelaunchRules.Check(pass, plan, calendar);

    /// <summary>
    /// <c>POST /api/admin/notifications/passes/{pass}/relaunch</c> : lance ce passage maintenant, dans Hangfire, à n'importe quelle heure du
    /// jour. Un appareil déjà prévenu aujourd'hui ne l'est pas deux fois ; un appareil prévenu ici ne le sera plus à l'heure normale.
    /// </summary>
    [EmptyResponse]
    [WolverinePost("/api/admin/notifications/passes/{pass}/relaunch", OperationId = "relaunchNotificationPass")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public static void Post(string pass, [NotBody] IBackgroundJobClient jobs) =>
        jobs.Enqueue<SendNotificationsJob>(job => job.RelaunchAsync(pass, CancellationToken.None));
}
