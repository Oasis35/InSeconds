using Hangfire.Common;
using InSeconds.Api.Infrastructure.Errors;
using InSeconds.Api.Infrastructure.Jobs;
using InSeconds.Api.Infrastructure.Time;
using InSeconds.Api.Modules.Notifications.Contracts;
using InSeconds.Api.Modules.Notifications.Domain;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Notifications.Application;

/// <summary>Un passage de la journée, tel que l'admin l'affiche et le relance.</summary>
/// <param name="Kinds">Ce que ses notifications peuvent dire.</param>
/// <param name="MissedAt">L'heure de son dernier passage dû, s'il n'a pas eu lieu et n'a pas été relancé depuis.</param>
public sealed record AdminNotificationPass(string Key, LocalizedText Name, IReadOnlyList<LocalizedText> Kinds, DateTimeOffset? MissedAt);

/// <param name="Name">Le nom à afficher, accordé avec <paramref name="Count"/>.</param>
public sealed record AdminNotificationCount(LocalizedText Name, int Count);

/// <summary>Une exécution de la tâche. Des totaux, aucun joueur.</summary>
/// <param name="Pass">Clé du passage ; absente s'il n'y avait rien à envoyer à cette heure.</param>
/// <param name="PassName">Son nom.</param>
/// <param name="Manual">Lancée depuis l'admin.</param>
/// <param name="State">Voir <see cref="JobLastRun.State"/>.</param>
/// <param name="Sent">Appareils prévenus ; absent tant que l'exécution n'a pas réussi.</param>
/// <param name="Removed">Abonnements disparus, supprimés.</param>
/// <param name="Kinds">Les envois, par ce qu'ils disent.</param>
public sealed record AdminNotificationRun(
    string Id, DateTimeOffset At, string? Pass, LocalizedText? PassName, bool Manual, string State,
    int? Sent, int? Removed, int? Failed, IReadOnlyList<AdminNotificationCount> Kinds, string? ErrorCode);

/// <param name="Passes">Dans l'ordre de la journée.</param>
/// <param name="Runs">Les exécutions des 7 derniers jours, la plus récente d'abord.</param>
/// <param name="NextRunAt">Le prochain passage ; absent si la tâche est en pause.</param>
public sealed record AdminNotificationRunsResponse(
    IReadOnlyList<AdminNotificationPass> Passes, IReadOnlyList<AdminNotificationRun> Runs, DateTimeOffset? NextRunAt);

public static class GetNotificationRunsEndpoint
{
    /// <summary>
    /// <c>GET /api/admin/notifications/runs</c> : les passages déclarés et leurs exécutions, lues dans Hangfire. L'écran n'écrit aucun
    /// passage en dur : un passage ajouté à <see cref="NotificationPasses"/> y apparaît seul.
    /// </summary>
    [WolverineGet("/api/admin/notifications/runs", OperationId = "getAdminNotificationRuns")]
    public static AdminNotificationRunsResponse Get(
        [NotBody] NotificationPlan plan, [NotBody] NotificationCatalogue catalogue, [NotBody] JobHistory history, [NotBody] IGameCalendar calendar)
    {
        var now = calendar.Now;
        var kinds = catalogue.Sources.SelectMany(source => source.Types).SelectMany(type => type.Kinds)
            .DistinctBy(kind => kind.Key).ToList();
        var runs = history.List<SendNotificationsJob>(now - JobsSetup.ExecutionRetention).Select(execution => ToRun(execution, plan, kinds)).ToList();

        return new AdminNotificationRunsResponse(
            [
                .. plan.Passes.Select(pass => new AdminNotificationPass(
                    pass.Key, pass.Name, [.. catalogue.TypesOf(pass).SelectMany(type => type.Kinds).Select(kind => kind.One)], MissedAt(pass, runs, now))),
            ],
            runs, history.NextRunAt(SendNotificationsJob.Id));
    }

    private static DateTimeOffset? MissedAt(NotificationPass pass, IReadOnlyList<AdminNotificationRun> runs, DateTimeOffset now)
    {
        var due = NotificationPlan.LastDue(pass, now);
        return runs.Any(run => run.Pass == pass.Key && run.At >= due) ? null : due;
    }

    private static AdminNotificationRun ToRun(JobExecution execution, NotificationPlan plan, IReadOnlyList<NotificationKind> kinds)
    {
        var report = execution.Result is { } json
            ? SerializationHelper.Deserialize<NotificationsRun>(json, SerializationOption.User)
            : null;
        var manual = execution.Method == nameof(SendNotificationsJob.RelaunchAsync);
        // Sans compte rendu (en cours, en échec, ou d'avant qu'il ne dise son passage) : celui demandé, sinon celui de l'heure.
        var key = report?.Pass ?? (manual ? execution.Arguments[0] as string : plan.PassAt(execution.StartedAt)?.Key);
        var counts = report?.Kinds ?? [];
        return new AdminNotificationRun(
            execution.Id, execution.StartedAt, key, NameOf(key, plan), manual, execution.State,
            report?.Sent, report?.Removed, report?.Failed,
            [
                .. kinds.Where(kind => counts.ContainsKey(kind.Key))
                    .Select(kind => new AdminNotificationCount(counts[kind.Key] > 1 ? kind.Many : kind.One, counts[kind.Key])),
            ],
            execution.ErrorCode);
    }

    /// <summary>Un passage retiré du code reste lisible dans l'historique par sa clé.</summary>
    private static LocalizedText? NameOf(string? key, NotificationPlan plan) =>
        key is null ? null : plan.Find(key)?.Name ?? new LocalizedText(key, key);
}
