namespace InSeconds.Api.Modules.Notifications.Domain;

/// <summary>Écritures des notifications. Les abonnements lus sont suivis par EF : leurs changements partent avec la transaction de l'appelant.</summary>
public interface INotificationStore
{
    Task<PushSubscription?> FindByDeviceAsync(int deviceSessionId, CancellationToken ct);

    Task<PushSubscription?> FindByEndpointAsync(string endpoint, CancellationToken ct);

    /// <summary>Tous les abonnements, en lecture seule (ils se comptent en centaines au plus).</summary>
    Task<IReadOnlyList<PushSubscription>> ListAsync(CancellationToken ct);

    void Add(PushSubscription subscription);

    void Remove(PushSubscription subscription);

    Task<VapidKeyPair?> FindVapidKeyPairAsync(CancellationToken ct);

    /// <summary>Enregistre la paire tout de suite, sauf s'il y en a déjà une (deux demandes au même moment), puis rend celle qui est gardée.</summary>
    Task<VapidKeyPair> KeepVapidKeyPairAsync(VapidKeyPair pair, CancellationToken ct);
}
