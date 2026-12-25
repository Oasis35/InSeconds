using InSeconds.Api.Modules.Notifications.Application;
using InSeconds.Api.Modules.Notifications.Domain;
using InSeconds.Api.Modules.Notifications.Persistence;
using InSeconds.Api.Modules.Players.Contracts;
using Microsoft.AspNetCore.Diagnostics;

namespace InSeconds.Api.Modules.Notifications;

/// <summary>
/// Module Notifications : les notifications sur l'écran du téléphone (web push). Il garde les abonnements des appareils et la paire de
/// clés qui signe les envois (schéma <c>notifications</c>). Un noyau : il ne connaît aucun mode ; chaque mode déclare ses notifications
/// par <see cref="Contracts.INotificationSource"/>. Pendant le test, tout est réservé au droit testeur.
/// </summary>
public static class NotificationsModule
{
    public static IServiceCollection AddNotifications(this IServiceCollection services)
    {
        services.AddScoped<INotificationStore, EfNotificationStore>();
        services.AddSingleton<VapidKeys>();
        services.AddScoped<NotificationCatalogue>();
        services.AddExceptionHandler<SubscriptionConflictExceptionHandler>();
        return services;
    }

    /// <summary>La copie et l'effacement des abonnements d'un joueur (RGPD), enregistrés avec ceux des modes.</summary>
    public static IServiceCollection AddNotificationsPlayerData(this IServiceCollection services) =>
        services.AddScoped<IPlayerDataContributor, NotificationsPlayerData>();
}
