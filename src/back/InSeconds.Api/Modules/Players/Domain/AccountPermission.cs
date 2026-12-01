namespace InSeconds.Api.Modules.Players.Domain;

/// <summary>Un droit donné à un compte. Pas d'historique : la ligne dit seulement que le droit est là, depuis quand.</summary>
public sealed class AccountPermission
{
    /// <summary>Forme d'une clé : <c>module.nom</c>, minuscules (reprise par une contrainte CHECK).</summary>
    public const string KeyPattern = "^[a-z]+\\.[a-z_]+$";

    public const int KeyMaxLength = 64;

    private AccountPermission()
    {
    }

    public Guid PlayerId { get; private set; }

    public string Key { get; private set; } = null!;

    public DateTimeOffset GrantedAt { get; private set; }

    public static AccountPermission Grant(Guid playerId, string key, DateTimeOffset now) =>
        new() { PlayerId = playerId, Key = key, GrantedAt = now };
}

/// <summary>Écritures des droits (dans la transaction de l'appelant).</summary>
public interface IPlayerPermissionStore
{
    /// <summary>Le droit de ce joueur, suivi pour être retiré ; rien s'il ne l'a pas.</summary>
    Task<AccountPermission?> FindAsync(Guid playerId, string key, CancellationToken ct);

    /// <summary>
    /// Prend le verrou des admins (jusqu'à la fin de la transaction) puis compte les comptes qui ont le droit admin : la garde « jamais zéro admin »
    /// se joue sous ce verrou, pour que deux retraits ou effacements simultanés ne vident pas la liste.
    /// </summary>
    Task<int> LockAndCountAdminsAsync(CancellationToken ct);

    void Add(AccountPermission permission);

    void Remove(AccountPermission permission);
}
