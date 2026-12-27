using InSeconds.Api.Modules.Notifications.Application;
using InSeconds.Api.Modules.Notifications.Domain;

namespace InSeconds.Api.Testing.E2E;

/// <summary>Aucun envoi ne sort de l'hôte de test : le dernier contenu est gardé pour que les E2E le remettent eux-mêmes au service worker.</summary>
public sealed class FakePushSender : IPushSender
{
    public string? LastPayload { get; private set; }

    public Task<PushResult> SendAsync(PushTarget target, string payload, VapidSecrets keys, TimeSpan timeToLive, CancellationToken ct)
    {
        LastPayload = payload;
        return Task.FromResult(PushResult.Sent);
    }
}
