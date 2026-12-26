using InSeconds.Api.Modules.Notifications.Application;
using InSeconds.Api.Modules.Notifications.Domain;

namespace InSeconds.Api.Testing.E2E;

/// <summary>Aucun envoi ne sort de l'hôte de test.</summary>
public sealed class FakePushSender : IPushSender
{
    public Task<PushResult> SendAsync(PushTarget target, string payload, VapidSecrets keys, TimeSpan timeToLive, CancellationToken ct) =>
        Task.FromResult(PushResult.Sent);
}
