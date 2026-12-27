using Hangfire;
using InSeconds.Api.Infrastructure.Jobs;
using InSeconds.Api.Infrastructure.Time;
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

/// <summary>Compte les jours passés qui ne le sont pas encore (<see cref="LiveDayStats"/>) ; rend leur nombre.</summary>
public sealed record CountLiveDays;

public static class CountLiveDaysHandler
{
    public static Task<int> Handle(CountLiveDays command, ILiveDayStatsStore stats, IGameCalendar calendar, CancellationToken ct) =>
        stats.CountUntilAsync(calendar.Today.AddDays(-1), ct);
}

/// <summary>Tâche <c>live-purge-answers</c>, chaque nuit à 3 h 45 UTC : la durée de conservation des réponses du live (RGPD art. 5.1.e). Le record et les totaux restent. Les jours passés sont comptés d'abord : un compteur en échec arrête la tâche avant la purge.</summary>
public sealed class LiveAnswersPurgeJob(IMessageBus bus) : IScheduledJob
{
    public const string Id = "live-purge-answers";
    public const string DefaultCron = "45 3 * * *";

    [DisableConcurrentExecution(timeoutInSeconds: 600)]
    [AutomaticRetry(Attempts = 3)]
    public async Task<object?> RunAsync(CancellationToken cancellationToken)
    {
        var days = await bus.InvokeAsync<int>(new CountLiveDays(), cancellationToken);
        var answers = await bus.InvokeAsync<int>(new PurgeLiveAnswers(), cancellationToken);
        return new Dictionary<string, object?> { ["answers"] = answers, ["daysCounted"] = days };
    }
}
