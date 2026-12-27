using Hangfire;
using InSeconds.Api.Infrastructure.Jobs;
using InSeconds.Api.Modules.Live.Domain;
using Wolverine;

namespace InSeconds.Api.Modules.Live.Application;

/// <summary>Supprime les réponses du live plus vieilles que <see cref="LiveRetention.Answers"/> ; rend leur nombre.</summary>
public sealed record PurgeLiveAnswers;

public static class PurgeLiveAnswersHandler
{
    public static async Task<int> Handle(PurgeLiveAnswers command, ILiveResultStore results, TimeProvider time, CancellationToken ct) =>
        await results.DeleteAnswersBeforeAsync(time.GetUtcNow() - LiveRetention.Answers, ct);
}

/// <summary>Tâche <c>live-purge-answers</c>, chaque nuit à 3 h 45 UTC : la durée de conservation des réponses du live (RGPD art. 5.1.e). Le record et les totaux par morceau restent.</summary>
public sealed class LiveAnswersPurgeJob(IMessageBus bus) : IScheduledJob
{
    public const string Id = "live-purge-answers";
    public const string DefaultCron = "45 3 * * *";

    [DisableConcurrentExecution(timeoutInSeconds: 600)]
    [AutomaticRetry(Attempts = 3)]
    public async Task<object?> RunAsync(CancellationToken cancellationToken) =>
        new Dictionary<string, object?> { ["answers"] = await bus.InvokeAsync<int>(new PurgeLiveAnswers(), cancellationToken) };
}
