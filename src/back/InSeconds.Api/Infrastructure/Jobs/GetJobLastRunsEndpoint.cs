using System.Text.Json;
using Hangfire;
using Hangfire.Storage;
using Hangfire.Storage.Monitoring;
using Microsoft.AspNetCore.Mvc;
using Wolverine.Http;

namespace InSeconds.Api.Infrastructure.Jobs;

/// <summary>
/// Dernier passage d'une tâche récurrente, affiché dans le panneau technique de l'admin.
/// Lu dans Hangfire, qui garde le détail d'une exécution 7 jours (<see cref="JobsSetup.ExecutionRetention"/>).
/// </summary>
/// <param name="Id">Identifiant de la tâche (<c>daily-generate-challenge</c>, <c>catalogue-refresh</c>…).</param>
/// <param name="State">
/// <c>queued</c>, <c>processing</c>, <c>succeeded</c>, <c>failed</c>, <c>retry_scheduled</c> ou <c>deleted</c> ;
/// absent si la tâche n'a jamais tourné ou si sa dernière exécution a plus de 7 jours.
/// </param>
/// <param name="At">Heure du dernier changement d'état : fin de l'exécution, ou dernier essai en échec si un nouvel essai est prévu.</param>
/// <param name="Result">Compte rendu renvoyé par la tâche, si elle a réussi.</param>
/// <param name="ErrorCode">Code de la dernière erreur (<see cref="JobFailedException"/>), jamais le message ni la pile.</param>
/// <param name="RetryAt">Heure du prochain essai, si la tâche a échoué et sera relancée.</param>
/// <param name="NextRunAt">Prochain passage planifié (absent si la tâche est en pause).</param>
public sealed record JobLastRun(
    string Id, string? State, DateTimeOffset? At, JsonElement? Result, string? ErrorCode,
    DateTimeOffset? RetryAt, DateTimeOffset? NextRunAt);

public static class GetJobLastRunsEndpoint
{
    /// <summary><c>GET /api/admin/jobs/last-runs</c> : le dernier passage de chaque tâche récurrente, par identifiant.</summary>
    [WolverineGet("/api/admin/jobs/last-runs", OperationId = "getJobLastRuns")]
    [ProducesResponseType<JobLastRun[]>(StatusCodes.Status200OK)]
    public static JobLastRun[] Get(JobStorage storage)
    {
        List<RecurringJobDto> recurring;
        using (var connection = storage.GetConnection())
            recurring = connection.GetRecurringJobs();

        var monitoring = storage.GetMonitoringApi();
        return recurring
            .OrderBy(job => job.Id, StringComparer.Ordinal)
            .Select(job => ToLastRun(job, job.LastJobId is { } jobId ? monitoring.JobDetails(jobId) : null))
            .ToArray();
    }

    private static JobLastRun ToLastRun(RecurringJobDto job, JobDetailsDto? details)
    {
        DateTimeOffset? next = job.NextExecution is { } nextExecution ? JobOutcome.AsUtc(nextExecution) : null;
        // Exécution expirée (plus de 7 jours) ou jamais lancée : rien d'autre à dire que le prochain passage.
        if (details is null || details.History.Count == 0)
            return new JobLastRun(job.Id, null, null, null, null, null, next);

        var outcome = JobOutcome.Of(details);
        return new JobLastRun(job.Id, outcome.State, outcome.At, ToJson(outcome.Result), outcome.ErrorCode, outcome.RetryAt, next);
    }

    private static JsonElement? ToJson(string? result)
    {
        if (result is null)
            return null;
        using var document = JsonDocument.Parse(result);
        return document.RootElement.Clone();
    }
}
