using Hangfire.Common;
using Hangfire.States;
using Hangfire.Storage.Monitoring;
using InSeconds.Api.Infrastructure.Errors;

namespace InSeconds.Api.Infrastructure.Jobs;

/// <summary>Où en est une exécution, lue dans l'historique que Hangfire en garde.</summary>
/// <param name="State"><c>queued</c>, <c>processing</c>, <c>succeeded</c>, <c>failed</c>, <c>retry_scheduled</c> ou <c>deleted</c>.</param>
/// <param name="At">Heure du dernier changement d'état, ou du dernier essai en échec si un nouvel essai est prévu.</param>
/// <param name="Result">Compte rendu JSON de la tâche, si elle a réussi.</param>
/// <param name="ErrorCode">Code de la dernière erreur (<see cref="JobFailedException"/>), jamais le message ni la pile.</param>
/// <param name="RetryAt">Heure du prochain essai, si la tâche a échoué et sera relancée.</param>
internal sealed record JobOutcome(string State, DateTimeOffset At, string? Result, string? ErrorCode, DateTimeOffset? RetryAt)
{
    /// <summary>L'historique de <paramref name="details"/> ne doit pas être vide.</summary>
    public static JobOutcome Of(JobDetailsDto details)
    {
        // Historique du plus récent au plus ancien.
        var current = details.History[0];
        var lastFailure = details.History.FirstOrDefault(h => h.StateName == FailedState.StateName);
        var state = ToState(current.StateName, retried: lastFailure is not null);

        string? result = null;
        if (current.StateName == SucceededState.StateName
            && current.Data.TryGetValue("Result", out var json) && !string.IsNullOrEmpty(json))
            result = json;

        string? errorCode = null;
        DateTimeOffset? retryAt = null;
        var at = AsUtc(current.CreatedAt);
        if (lastFailure is not null && state is "failed" or "retry_scheduled")
        {
            errorCode = lastFailure!.Data.TryGetValue("ExceptionType", out var type)
                && type == typeof(JobFailedException).FullName
                && lastFailure.Data.TryGetValue("ExceptionMessage", out var code)
                    ? code
                    : ErrorCodes.Unexpected;
            at = AsUtc(lastFailure.CreatedAt);
        }

        if (state == "retry_scheduled"
            && current.Data.TryGetValue("EnqueueAt", out var enqueueAt)
            && JobHelper.DeserializeNullableDateTime(enqueueAt) is { } retry)
            retryAt = AsUtc(retry);

        return new JobOutcome(state, at, result, errorCode, retryAt);
    }

    // Hangfire rend des dates UTC sans le préciser (Kind = Unspecified).
    public static DateTimeOffset AsUtc(DateTime value) => new(DateTime.SpecifyKind(value, DateTimeKind.Utc));

    private static string ToState(string hangfireState, bool retried)
    {
        if (hangfireState == EnqueuedState.StateName || hangfireState == AwaitingState.StateName)
            return "queued";
        if (hangfireState == ScheduledState.StateName)
            return retried ? "retry_scheduled" : "queued";
        if (hangfireState == ProcessingState.StateName)
            return "processing";
        if (hangfireState == SucceededState.StateName)
            return "succeeded";
        if (hangfireState == FailedState.StateName)
            return "failed";
        if (hangfireState == DeletedState.StateName)
            return "deleted";
        return hangfireState.ToLowerInvariant();
    }
}
