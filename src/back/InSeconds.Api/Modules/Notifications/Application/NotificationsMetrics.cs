using System.Diagnostics.Metrics;

namespace InSeconds.Api.Modules.Notifications.Application;

/// <summary>
/// Métriques OpenTelemetry des notifications, lues par le tableau Grafana « Activité ». Aucun identifiant de joueur en étiquette. Nom côté
/// Prometheus : <c>inseconds_notifications_sent_total</c>.
/// </summary>
public sealed class NotificationsMetrics
{
    public const string MeterName = "InSeconds.Notifications";

    public const string SentName = "inseconds.notifications.sent";

    private readonly Counter<long> _sent;

    public NotificationsMetrics(IMeterFactory meterFactory)
    {
        _sent = meterFactory.Create(MeterName).CreateCounter<long>(SentName, description: "Notifications envoyées, par sorte et par issue (Sent, Gone, Failed).");
        // Une série n'existe qu'après son premier ajout.
        foreach (var outcome in Enum.GetNames<PushResult>())
            _sent.Add(0, new KeyValuePair<string, object?>("outcome", outcome));
    }

    public void Sent(string type, PushResult result) =>
        _sent.Add(1, new KeyValuePair<string, object?>("type", type), new KeyValuePair<string, object?>("outcome", result.ToString()));
}
