using System.Diagnostics;
using OpenTelemetry;

namespace InSeconds.Infrastructure.Observability;

/// <summary>
/// N'exporte pas une requête PostgreSQL sans parent : Wolverine et Hangfire interrogent leurs files plusieurs fois par seconde, et ces traces
/// d'une seule requête noyaient les autres. Une requête faite par un appel HTTP, un message ou une tâche a un parent et reste ; une requête en
/// échec reste toujours. À poser avant l'exportateur, qui n'envoie que ce qui est marqué <see cref="ActivityTraceFlags.Recorded"/>.
/// </summary>
internal sealed class BackgroundQueryFilter : BaseProcessor<Activity>
{
    /// <summary>La source d'activité du pilote PostgreSQL (celle qu'écoute <c>AddNpgsql</c>).</summary>
    internal const string NpgsqlSource = "Npgsql";

    public override void OnEnd(Activity data)
    {
        if (data.ParentId is null && data.Source.Name == NpgsqlSource && data.Status != ActivityStatusCode.Error)
            data.ActivityTraceFlags &= ~ActivityTraceFlags.Recorded;
    }
}
