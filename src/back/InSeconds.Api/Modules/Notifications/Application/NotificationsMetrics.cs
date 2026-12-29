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

    public const string PromptsName = "inseconds.notifications.prompts";

    public const string ChangesName = "inseconds.notifications.changes";

    private readonly Counter<long> _sent;
    private readonly Counter<long> _prompts;
    private readonly Counter<long> _changes;

    public NotificationsMetrics(IMeterFactory meterFactory)
    {
        var meter = meterFactory.Create(MeterName);
        _prompts = meter.CreateCounter<long>(PromptsName, description: "La cloche ouverte avec les notifications éteintes (shown), puis activées (accepted) ou non (later).");
        _changes = meter.CreateCounter<long>(ChangesName, description: "Appareils qui activent (activated) ou coupent tout (deactivated).");
        foreach (var name in PromptEvents)
            _prompts.Add(0, new KeyValuePair<string, object?>("event", name));
        foreach (var change in new[] { "activated", "deactivated" })
            _changes.Add(0, new KeyValuePair<string, object?>("change", change));
        _sent = meter.CreateCounter<long>(SentName, description: "Notifications envoyées, par sorte et par issue (Sent, Gone, Failed).");
        // Une série n'existe qu'après son premier ajout.
        foreach (var outcome in Enum.GetNames<PushResult>())
            _sent.Add(0, new KeyValuePair<string, object?>("outcome", outcome));
    }

    /// <summary>L'invitation à activer les notifications (la cloche de l'accueil) et ses suites.</summary>
    public static readonly IReadOnlyList<string> PromptEvents = ["shown", "accepted", "later"];

    public void Prompt(string name) => _prompts.Add(1, new KeyValuePair<string, object?>("event", name));

    public void Changed(bool activated) => _changes.Add(1, new KeyValuePair<string, object?>("change", activated ? "activated" : "deactivated"));

    public void Sent(string type, PushResult result) =>
        _sent.Add(1, new KeyValuePair<string, object?>("type", type), new KeyValuePair<string, object?>("outcome", result.ToString()));
}
