using System.Buffers.Text;
using FluentValidation;
using InSeconds.Api.Modules.Notifications.Domain;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Infrastructure.RateLimiting;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Notifications.Application;

/// <param name="PublicKey">La clé publique à donner au navigateur pour s'abonner.</param>
/// <param name="Subscribed">Cet appareil a un abonnement.</param>
public sealed record NotificationSettingsResponse(string PublicKey, bool Subscribed);

public static class GetNotificationSettingsEndpoint
{
    /// <summary><c>GET /api/notifications</c> : de quoi afficher les réglages de cet appareil (tout joueur, invité compris).</summary>
    [Authorize]
    [WolverineGet("/api/notifications", OperationId = "getNotificationSettings")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    public static async Task<NotificationSettingsResponse> Get(
        [NotBody] ICurrentPlayer current, [NotBody] INotificationStore store, [NotBody] VapidKeys keys, CancellationToken ct)
    {
        var subscription = await store.FindByDeviceAsync(current.DeviceSessionId!.Value, ct);
        var secrets = await keys.GetAsync(store, ct);
        return new NotificationSettingsResponse(secrets.PublicKey, subscription is not null);
    }
}

/// <summary>Abonne cet appareil, ou met à jour son abonnement.</summary>
/// <param name="Language"><c>fr</c> ou <c>en</c>.</param>
/// <param name="Enable">Le joueur vient d'activer. Sans ça, l'appli renvoie d'elle-même l'abonnement : rien n'est créé.</param>
public sealed record SaveSubscription(string Endpoint, string P256dh, string Auth, string Language, bool Enable = false);

public sealed class SaveSubscriptionValidator : AbstractValidator<SaveSubscription>
{
    public SaveSubscriptionValidator()
    {
        RuleFor(x => x.Endpoint).Must(PushEndpoint.IsAllowed).WithMessage("Service de notifications inconnu.");
        // Clé publique du navigateur (65 octets) et secret d'authentification (16 octets), en base64url.
        RuleFor(x => x.P256dh).Must(value => IsBase64UrlOf(value, 65)).WithMessage("Clé p256dh invalide.");
        RuleFor(x => x.Auth).Must(value => IsBase64UrlOf(value, 16)).WithMessage("Secret auth invalide.");
        RuleFor(x => x.Language).Must(value => value is "fr" or "en").WithMessage("Langue inconnue.");
    }

    private static bool IsBase64UrlOf(string? value, int bytes) =>
        value is { Length: <= 100 } && Base64Url.IsValid(value, out var length) && length == bytes;
}

public static class SaveSubscriptionEndpoint
{
    /// <summary><c>PUT /api/notifications/subscription</c> : un abonnement par appareil, une adresse pour un seul appareil.</summary>
    [Authorize]
    [EmptyResponse]
    [EnableRateLimiting(RateLimitPolicies.NotificationsWrite)]
    [WolverinePut("/api/notifications/subscription", OperationId = "saveNotificationSubscription")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    public static async Task Put(
        SaveSubscription request, [NotBody] ICurrentPlayer current, [NotBody] INotificationStore store, [NotBody] IPlayerDirectory directory, [NotBody] NotificationsMetrics metrics, [NotBody] TimeProvider time, CancellationToken ct)
    {
        var playerId = current.PlayerId!.Value;
        var deviceSessionId = current.DeviceSessionId!.Value;
        var byDevice = await store.FindByDeviceAsync(deviceSessionId, ct);
        var byEndpoint = await store.FindByEndpointAsync(request.Endpoint, ct);
        if (!request.Enable)
        {
            // Sur un navigateur partagé, l'envoi automatique n'inscrit pas l'adresse au nom d'un autre compte : il la retire.
            // Exception : l'abonnement d'un invité suit ce navigateur quand il se connecte à son compte.
            if (byEndpoint is not null && byEndpoint.PlayerId != playerId && await directory.HasAccountAsync(byEndpoint.PlayerId, ct))
            {
                store.Remove(byEndpoint);
                return;
            }

            // Sans abonnement connu, il n'en crée pas : le joueur a pu éteindre.
            if (byEndpoint is null && byDevice is null)
                return;
        }

        // La même adresse venue d'une ancienne connexion de ce navigateur suit le nouvel appareil.
        var subscription = byEndpoint ?? byDevice;
        if (byDevice is not null && byDevice != subscription)
            store.Remove(byDevice);
        if (subscription is null)
        {
            subscription = PushSubscription.Open(playerId, deviceSessionId, time.GetUtcNow());
            store.Add(subscription);
            metrics.Changed(true);
        }

        subscription.Update(playerId, deviceSessionId, request.Endpoint, request.P256dh, request.Auth, request.Language);
    }
}

public static class DeleteSubscriptionEndpoint
{
    /// <summary>
    /// <c>DELETE /api/notifications/subscription</c> : désabonne cet appareil.
    /// </summary>
    [Authorize]
    [EmptyResponse]
    [WolverineDelete("/api/notifications/subscription", OperationId = "deleteNotificationSubscription")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    public static async Task Delete(
        [NotBody] ICurrentPlayer current, [NotBody] INotificationStore store, [NotBody] NotificationsMetrics metrics, CancellationToken ct)
    {
        if (current.DeviceSessionId is { } deviceSessionId && await store.FindByDeviceAsync(deviceSessionId, ct) is { } subscription)
        {
            store.Remove(subscription);
            metrics.Changed(false);
        }
    }
}

/// <summary>Ce que le joueur a fait de l'invitation à activer les notifications (la cloche de l'accueil).</summary>
/// <param name="Event"><c>shown</c>, <c>accepted</c> ou <c>later</c>.</param>
public sealed record ReportNotificationPrompt(string Event);

public sealed class ReportNotificationPromptValidator : AbstractValidator<ReportNotificationPrompt>
{
    public ReportNotificationPromptValidator() =>
        RuleFor(x => x.Event).Must(name => NotificationsMetrics.PromptEvents.Contains(name)).WithMessage("Évènement inconnu.");
}

public static class ReportNotificationPromptEndpoint
{
    /// <summary><c>POST /api/notifications/prompt</c> : un compteur, rien n'est gardé sur le joueur.</summary>
    [Authorize]
    [EmptyResponse]
    [EnableRateLimiting(RateLimitPolicies.NotificationsWrite)]
    [WolverinePost("/api/notifications/prompt", OperationId = "reportNotificationPrompt")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    public static void Post(ReportNotificationPrompt request, [NotBody] NotificationsMetrics metrics) => metrics.Prompt(request.Event);
}
