using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Notifications.Domain;
using InSeconds.Api.Modules.Players.Contracts;
using Microsoft.EntityFrameworkCore;

namespace InSeconds.Api.Modules.Notifications.Persistence;

/// <summary>Un abonnement dans la copie des données : sans l'adresse ni les clés, qui sont des secrets techniques.</summary>
public sealed record SubscriptionExport(DateTimeOffset CreatedAt, string Language, IReadOnlyList<string> DisabledTypes);

public sealed record NotificationsDataExport(IReadOnlyList<SubscriptionExport> Subscriptions);

/// <summary>Les abonnements d'un joueur : leur copie et leur effacement (RGPD).</summary>
public sealed class NotificationsPlayerData(InSecondsDbContext db) : IPlayerDataContributor
{
    public const string ModuleName = "notifications";

    public string Module => ModuleName;

    public async Task<object> ExportAsync(Guid playerId, CancellationToken ct)
    {
        var subscriptions = await db.Set<PushSubscription>().AsNoTracking()
            .Where(s => s.PlayerId == playerId)
            .OrderBy(s => s.CreatedAt)
            .ToListAsync(ct);
        return new NotificationsDataExport([.. subscriptions.Select(s => new SubscriptionExport(s.CreatedAt, s.Language, s.DisabledTypes))]);
    }

    public async Task<int> DeleteAsync(Guid playerId, CancellationToken ct)
    {
        await db.Set<PushSubscription>().Where(s => s.PlayerId == playerId).ExecuteDeleteAsync(ct);
        return 0;
    }
}
