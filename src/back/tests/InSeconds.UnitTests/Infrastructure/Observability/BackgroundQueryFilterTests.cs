using System.Diagnostics;
using InSeconds.Infrastructure.Observability;
using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.DependencyInjection;
using OpenTelemetry;
using OpenTelemetry.Trace;

namespace InSeconds.UnitTests.Infrastructure.Observability;

/// <summary>La chaîne de traces de l'API, avec un exportateur en mémoire à la place de l'OTLP.</summary>
public class BackgroundQueryFilterTests
{
    private readonly List<string> _exported = [];

    private void Run(Action<ActivitySource> act)
    {
        var builder = WebApplication.CreateBuilder();
        builder.AddInSecondsObservability("test", new SecretPaths([]));
        builder.Services.ConfigureOpenTelemetryTracerProvider(tracing =>
            tracing.AddProcessor(new SimpleActivityExportProcessor(new ListExporter(_exported))));
        using var app = builder.Build();
        using var provider = app.Services.GetRequiredService<TracerProvider>();
        using var npgsql = new ActivitySource(BackgroundQueryFilter.NpgsqlSource);
        Activity.Current = null;
        act(npgsql);
    }

    [Fact]
    public void UneRequeteDeFond_SansParent_NEstPasExportee()
    {
        Run(npgsql => npgsql.StartActivity("fond", ActivityKind.Client)!.Dispose());

        Assert.Empty(_exported);
    }

    [Fact]
    public void UneRequeteDUneTache_EstExporteeAvecSaTache()
    {
        Run(npgsql =>
        {
            using var job = TelemetrySources.JobsSource.StartActivity("tâche");
            npgsql.StartActivity("requête", ActivityKind.Client)!.Dispose();
        });

        Assert.Equal(["requête", "tâche"], _exported);
    }

    [Fact]
    public void UneRequeteDeFond_EnEchec_ResteExportee()
    {
        Run(npgsql =>
        {
            using var query = npgsql.StartActivity("échec", ActivityKind.Client)!;
            query.SetStatus(ActivityStatusCode.Error);
        });

        Assert.Equal(["échec"], _exported);
    }

    private sealed class ListExporter(List<string> names) : BaseExporter<Activity>
    {
        public override ExportResult Export(in Batch<Activity> batch)
        {
            foreach (var activity in batch)
                names.Add(activity.OperationName);
            return ExportResult.Success;
        }
    }
}
