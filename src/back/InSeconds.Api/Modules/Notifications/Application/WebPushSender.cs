using System.Net;
using Lib.Net.Http.WebPush;
using Lib.Net.Http.WebPush.Authentication;

namespace InSeconds.Api.Modules.Notifications.Application;

/// <summary>
/// Envoie par la bibliothèque Lib.Net.Http.WebPush (chiffrement et signature VAPID). L'adresse d'un abonnement est un secret : ce client HTTP
/// n'a ni journal ni trace (voir <c>NotificationsModule</c>), et un échec ne se journalise que par son code.
/// </summary>
public sealed class WebPushSender(HttpClient http, ILogger<WebPushSender> logger) : IPushSender
{
    /// <summary>Le contact que les services de notifications peuvent joindre.</summary>
    private const string Subject = "mailto:contact@inseconds.cc";

    /// <summary>Un rappel non remis au bout de 6 heures n'a plus de sens.</summary>
    private const int TimeToLiveSeconds = 6 * 60 * 60;

    public async Task<PushResult> SendAsync(PushTarget target, string payload, VapidSecrets keys, CancellationToken ct)
    {
        var subscription = new Lib.Net.Http.WebPush.PushSubscription { Endpoint = target.Endpoint };
        subscription.SetKey(PushEncryptionKeyName.P256DH, target.P256dh);
        subscription.SetKey(PushEncryptionKeyName.Auth, target.Auth);
        var client = new PushServiceClient(http) { AutoRetryAfter = false };
        using var authentication = new VapidAuthentication(keys.PublicKey, keys.PrivateKey) { Subject = Subject };
        try
        {
            await client.RequestPushMessageDeliveryAsync(subscription, new PushMessage(payload) { TimeToLive = TimeToLiveSeconds }, authentication, ct);
            return PushResult.Sent;
        }
        catch (PushServiceClientException exception) when (exception.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.Gone)
        {
            return PushResult.Gone;
        }
        catch (PushServiceClientException exception)
        {
            NotificationsLog.Refused(logger, (int)exception.StatusCode);
            return PushResult.Failed;
        }
        catch (Exception exception) when (exception is HttpRequestException or TaskCanceledException && !ct.IsCancellationRequested)
        {
            NotificationsLog.Unreachable(logger, exception.GetType().Name);
            return PushResult.Failed;
        }
        catch (Exception exception) when (exception is FormatException or ArgumentException or System.Security.Cryptography.CryptographicException)
        {
            // La faute peut venir de notre clé de signature autant que de l'abonnement : ne rien supprimer.
            NotificationsLog.Unreadable(logger, exception.GetType().Name);
            return PushResult.Failed;
        }
    }
}
