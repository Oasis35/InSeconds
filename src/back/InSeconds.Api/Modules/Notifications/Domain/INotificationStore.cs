namespace InSeconds.Api.Modules.Notifications.Domain;

/// <summary>Une sorte partie vers un abonnement.</summary>
public sealed record Delivered(int SubscriptionId, string TypeKey);

/// <summary>Écritures des notifications. Les abonnements lus sont suivis par EF : leurs changements partent avec la transaction de l'appelant.</summary>
public interface INotificationStore
{
    Task<PushSubscription?> FindByDeviceAsync(int deviceSessionId, CancellationToken ct);

    Task<PushSubscription?> FindByEndpointAsync(string endpoint, CancellationToken ct);

    /// <summary>Tous les abonnements, en lecture seule (ils se comptent en centaines au plus).</summary>
    Task<IReadOnlyList<PushSubscription>> ListAsync(CancellationToken ct);

    /// <summary>L'abonnement de cet identifiant, suivi pour être supprimé.</summary>
    Task<PushSubscription?> FindAsync(int subscriptionId, CancellationToken ct);

    /// <summary>Les abonnements d'un joueur, suivis pour être supprimés.</summary>
    Task<IReadOnlyList<PushSubscription>> ListByPlayerAsync(Guid playerId, CancellationToken ct);

    void Add(PushSubscription subscription);

    void Remove(PushSubscription subscription);

    /// <summary>Cette sorte est-elle déjà partie vers cet abonnement ce jour-là ?</summary>
    Task<bool> WasDeliveredAsync(int subscriptionId, string typeKey, DateOnly day, CancellationToken ct);

    /// <summary>Ce qui est déjà parti ce jour-là.</summary>
    Task<IReadOnlyList<Delivered>> ListDeliveredAsync(DateOnly day, CancellationToken ct);

    void Add(NotificationDelivery delivery);

    /// <summary>Oublie les envois des jours avant celui-ci.</summary>
    Task DeleteDeliveriesBeforeAsync(DateOnly day, CancellationToken ct);

    Task<VapidKeyPair?> FindVapidKeyPairAsync(CancellationToken ct);

    /// <summary>Enregistre la paire tout de suite, sauf s'il y en a déjà une (deux demandes au même moment), puis rend celle qui est gardée.</summary>
    Task<VapidKeyPair> KeepVapidKeyPairAsync(VapidKeyPair pair, CancellationToken ct);
}
