using Hangfire;
using Hangfire.Common;
using Hangfire.Storage;

namespace InSeconds.Api.Infrastructure.Jobs;

/// <summary>Une exécution d'une tâche, planifiée ou lancée à la main.</summary>
/// <param name="Method">La méthode lancée, et ses arguments.</param>
/// <param name="StartedAt">Heure du lancement.</param>
/// <param name="State">Voir <see cref="JobLastRun.State"/>.</param>
/// <param name="Result">Compte rendu JSON, si elle a réussi.</param>
/// <param name="ErrorCode">Code de la dernière erreur, si elle a échoué.</param>
public sealed record JobExecution(
    string Id, string Method, IReadOnlyList<object?> Arguments, DateTimeOffset StartedAt, string State, string? Result, string? ErrorCode);

/// <summary>
/// Toutes les exécutions d'une tâche que Hangfire garde encore (<see cref="JobsSetup.ExecutionRetention"/>).
/// Lecture seule.
/// </summary>
public sealed class JobHistory(JobStorage storage)
{
    /// <summary>Bien plus que ce que toutes les tâches produisent en 7 jours.</summary>
    private const int MaxListed = 1000;

    /// <summary>De la plus récente à la plus ancienne. Une exécution supprimée depuis <c>/jobs</c> n'y est plus.</summary>
    public IReadOnlyList<JobExecution> List<TJob>(DateTimeOffset since) where TJob : IScheduledJob
    {
        var monitoring = storage.GetMonitoringApi();
        var executions = new List<JobExecution>();
        foreach (var id in ListIds<TJob>(monitoring))
        {
            // Une exécution peut expirer entre la liste et sa lecture.
            if (monitoring.JobDetails(id) is not { Job: { } job, CreatedAt: { } createdAt, History.Count: > 0 } details)
                continue;
            var startedAt = JobOutcome.AsUtc(createdAt);
            if (startedAt < since)
                continue;
            var outcome = JobOutcome.Of(details);
            executions.Add(new JobExecution(id, job.Method.Name, job.Args, startedAt, outcome.State, outcome.Result, outcome.ErrorCode));
        }

        return [.. executions.OrderByDescending(execution => execution.StartedAt)];
    }

    // Un état après l'autre : une exécution qui en change pendant la lecture peut sortir deux fois.
    private static IEnumerable<string> ListIds<TJob>(IMonitoringApi monitoring)
    {
        var queued = monitoring.Queues().SelectMany(queue => monitoring.EnqueuedJobs(queue.Name, 0, MaxListed).Select(j => (j.Key, j.Value?.Job)));
        var scheduled = monitoring.ScheduledJobs(0, MaxListed).Select(j => (j.Key, j.Value?.Job));
        var processing = monitoring.ProcessingJobs(0, MaxListed).Select(j => (j.Key, j.Value?.Job));
        var succeeded = monitoring.SucceededJobs(0, MaxListed).Select(j => (j.Key, j.Value?.Job));
        var failed = monitoring.FailedJobs(0, MaxListed).Select(j => (j.Key, j.Value?.Job));
        return queued.Concat(scheduled).Concat(processing).Concat(succeeded).Concat(failed)
            .Where(entry => IsOf<TJob>(entry.Job))
            .Select(entry => entry.Key)
            .Distinct();
    }

    private static bool IsOf<TJob>(Job? job) => job?.Type == typeof(TJob);

    /// <summary>Le prochain passage planifié d'une tâche récurrente ; absent si elle est en pause.</summary>
    public DateTimeOffset? NextRunAt(string recurringJobId)
    {
        using var connection = storage.GetConnection();
        return connection.GetRecurringJobs([recurringJobId]).FirstOrDefault()?.NextExecution is { } next ? JobOutcome.AsUtc(next) : null;
    }
}
