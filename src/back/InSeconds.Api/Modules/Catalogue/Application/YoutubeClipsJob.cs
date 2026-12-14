using Hangfire;
using InSeconds.Api.Infrastructure.Jobs;

namespace InSeconds.Api.Modules.Catalogue.Application;

/// <summary>
/// Tâche <c>catalogue-youtube-clips</c> : chaque nuit à 8 h 15 UTC, juste après la remise à zéro du quota YouTube (minuit heure du Pacifique : 8 h UTC l'hiver,
/// 7 h UTC l'été), pour dérouler la file des candidats restés sans clip quand le quota de la veille était épuisé. En pause au staging (cron mort).
/// Cherche les clips (<see cref="FindClipsRunner"/>), puis relit ceux déjà notés pas vérifiés depuis <c>CheckIntervalDays</c> (<see cref="CheckClipsRunner"/>,
/// un seul <c>videos.list</c> à 1 unité de quota). Se lance aussi à la main depuis <c>/jobs</c>. Compte rendu : <c>find</c> et <c>check</c>.
/// </summary>
public sealed class YoutubeClipsJob(FindClipsRunner find, CheckClipsRunner check) : IScheduledJob
{
    public const string Id = "catalogue-youtube-clips";
    public const string DefaultCron = "15 8 * * *";

    [DisableConcurrentExecution(timeoutInSeconds: 600)]
    [AutomaticRetry(Attempts = 0)]
    public async Task<object?> RunAsync(CancellationToken cancellationToken) =>
        new Dictionary<string, object?>
        {
            ["find"] = await find.RunAsync(cancellationToken),
            ["check"] = await check.RunAsync(cancellationToken),
        };
}
