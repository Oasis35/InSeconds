using System.Buffers.Text;
using FluentValidation;
using InSeconds.Api.Modules.Notifications.Domain;
using InSeconds.Api.Modules.Players.Contracts;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Notifications.Application;

/// <param name="Key">Clé stable de la sorte (<c>daily.reminder</c>).</param>
public sealed record NotificationTypeResponse(string Key);

/// <param name="DisabledTypes">Les sortes coupées sur cet appareil.</param>
public sealed record DeviceSubscriptionResponse(IReadOnlyList<string> DisabledTypes);

/// <param name="PublicKey">La clé publique à donner au navigateur pour s'abonner.</param>
/// <param name="Types">Les sortes de notification proposées.</param>
/// <param name="Subscription">L'abonnement de cet appareil, <c>null</c> s'il n'en a pas.</param>
public sealed record NotificationSettingsResponse(string PublicKey, IReadOnlyList<NotificationTypeResponse> Types, DeviceSubscriptionResponse? Subscription);

public static class GetNotificationSettingsEndpoint
{
    /// <summary><c>GET /api/notifications</c> : de quoi afficher les réglages de cet appareil (testeurs).</summary>
    [Authorize(PlayerPermissionKeys.TesterPolicy)]
    [WolverineGet("/api/notifications", OperationId = "getNotificationSettings")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    public static async Task<NotificationSettingsResponse> Get(
        [NotBody] ICurrentPlayer current, [NotBody] INotificationStore store, [NotBody] VapidKeys keys,
        [NotBody] NotificationCatalogue catalogue, CancellationToken ct)
    {
        var subscription = await store.FindByDeviceAsync(current.DeviceSessionId!.Value, ct);
        var secrets = await keys.GetAsync(store, ct);
        return new NotificationSettingsResponse(
            secrets.PublicKey,
            [.. catalogue.Types.Select(type => new NotificationTypeResponse(type.Key))],
            subscription is null ? null : new DeviceSubscriptionResponse(subscription.DisabledTypes));
    }
}

/// <summary>Abonne cet appareil, ou met à jour son abonnement.</summary>
/// <param name="Language"><c>fr</c> ou <c>en</c>.</param>
/// <param name="DisabledTypes">Les sortes coupées ; absent, les choix déjà faits restent.</param>
public sealed record SaveSubscription(string Endpoint, string P256dh, string Auth, string Language, IReadOnlyList<string>? DisabledTypes = null);

public sealed class SaveSubscriptionValidator : AbstractValidator<SaveSubscription>
{
    public SaveSubscriptionValidator(NotificationCatalogue catalogue)
    {
        RuleFor(x => x.Endpoint).Must(PushEndpoint.IsAllowed).WithMessage("Service de notifications inconnu.");
        // Clé publique du navigateur (65 octets) et secret d'authentification (16 octets), en base64url.
        RuleFor(x => x.P256dh).Must(value => IsBase64UrlOf(value, 65)).WithMessage("Clé p256dh invalide.");
        RuleFor(x => x.Auth).Must(value => IsBase64UrlOf(value, 16)).WithMessage("Secret auth invalide.");
        RuleFor(x => x.Language).Must(value => value is "fr" or "en").WithMessage("Langue inconnue.");
        RuleForEach(x => x.DisabledTypes)
            .Must(key => catalogue.Types.Any(type => type.Key == key))
            .WithMessage("Sorte de notification inconnue.");
    }

    private static bool IsBase64UrlOf(string? value, int bytes) =>
        value is { Length: <= 100 } && Base64Url.IsValid(value, out var length) && length == bytes;
}

public static class SaveSubscriptionEndpoint
{
    /// <summary><c>PUT /api/notifications/subscription</c> (testeurs) : un abonnement par appareil, une adresse pour un seul appareil.</summary>
    [Authorize(PlayerPermissionKeys.TesterPolicy)]
    [EmptyResponse]
    [WolverinePut("/api/notifications/subscription", OperationId = "saveNotificationSubscription")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    public static async Task Put(
        SaveSubscription request, [NotBody] ICurrentPlayer current, [NotBody] INotificationStore store, [NotBody] NotificationCatalogue catalogue,
        [NotBody] NotificationsMetrics metrics, [NotBody] TimeProvider time, CancellationToken ct)
    {
        var playerId = current.PlayerId!.Value;
        var deviceSessionId = current.DeviceSessionId!.Value;
        var byDevice = await store.FindByDeviceAsync(deviceSessionId, ct);
        var byEndpoint = await store.FindByEndpointAsync(request.Endpoint, ct);
        // Sur un navigateur partagé, l'envoi automatique de l'abonnement (sans choix) ne l'inscrit pas au nom d'un autre compte : il le retire.
        if (request.DisabledTypes is null && byEndpoint is not null && byEndpoint.PlayerId != playerId)
        {
            store.Remove(byEndpoint);
            return;
        }

        // La même adresse venue d'une ancienne connexion de ce navigateur garde ses choix : elle suit le nouvel appareil.
        var subscription = byEndpoint ?? byDevice;
        if (byDevice is not null && byDevice != subscription)
            store.Remove(byDevice);
        var wasActive = subscription is not null && catalogue.HasActiveType(subscription.DisabledTypes);
        if (subscription is null)
        {
            subscription = PushSubscription.Open(playerId, deviceSessionId, time.GetUtcNow());
            store.Add(subscription);
        }

        subscription.Update(playerId, deviceSessionId, request.Endpoint, request.P256dh, request.Auth, request.Language, request.DisabledTypes);
        var isActive = catalogue.HasActiveType(subscription.DisabledTypes);
        if (isActive != wasActive)
            metrics.Changed(isActive);
    }
}

public static class DeleteSubscriptionEndpoint
{
    /// <summary>
    /// <c>DELETE /api/notifications/subscription</c> : désabonne cet appareil. Ouvert à tout joueur connecté, pour qu'un testeur à qui le droit
    /// a été retiré puisse quand même effacer son abonnement.
    /// </summary>
    [Authorize]
    [EmptyResponse]
    [WolverineDelete("/api/notifications/subscription", OperationId = "deleteNotificationSubscription")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    public static async Task Delete([NotBody] ICurrentPlayer current, [NotBody] INotificationStore store, CancellationToken ct)
    {
        if (current.DeviceSessionId is { } deviceSessionId && await store.FindByDeviceAsync(deviceSessionId, ct) is { } subscription)
            store.Remove(subscription);
    }
}

/// <summary>Ce que le joueur a fait du panneau qui propose les notifications.</summary>
/// <param name="Event"><c>shown</c>, <c>accepted</c> ou <c>later</c>.</param>
public sealed record ReportNotificationPrompt(string Event);

public sealed class ReportNotificationPromptValidator : AbstractValidator<ReportNotificationPrompt>
{
    public ReportNotificationPromptValidator() =>
        RuleFor(x => x.Event).Must(name => NotificationsMetrics.PromptEvents.Contains(name)).WithMessage("Évènement inconnu.");
}

public static class ReportNotificationPromptEndpoint
{
    /// <summary><c>POST /api/notifications/prompt</c> (testeurs) : un compteur, rien n'est gardé sur le joueur.</summary>
    [Authorize(PlayerPermissionKeys.TesterPolicy)]
    [EmptyResponse]
    [WolverinePost("/api/notifications/prompt", OperationId = "reportNotificationPrompt")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    public static void Post(ReportNotificationPrompt request, [NotBody] NotificationsMetrics metrics) => metrics.Prompt(request.Event);
}
