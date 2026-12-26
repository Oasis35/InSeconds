namespace InSeconds.Api.Modules.Notifications.Application;

/// <summary>Un abonnement à qui écrire.</summary>
public sealed record PushTarget(string Endpoint, string P256dh, string Auth);

/// <summary><see cref="Gone"/> : l'abonnement n'existe plus, à supprimer. <see cref="Failed"/> : panne ou refus, l'abonnement reste.</summary>
public enum PushResult
{
    Sent,
    Gone,
    Failed,
}

/// <summary>L'envoi d'une notification au service du navigateur (web push).</summary>
public interface IPushSender
{
    /// <param name="payload">Le contenu, que le service worker affiche ; chiffré avant de partir.</param>
    /// <param name="timeToLive">Au-delà, le service abandonne un message qu'il n'a pas pu remettre.</param>
    Task<PushResult> SendAsync(PushTarget target, string payload, VapidSecrets keys, TimeSpan timeToLive, CancellationToken ct);
}
