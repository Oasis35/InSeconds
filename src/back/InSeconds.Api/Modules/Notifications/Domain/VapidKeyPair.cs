namespace InSeconds.Api.Modules.Notifications.Domain;

/// <summary>
/// La paire de clés qui signe les envois (VAPID), unique par base. La clé publique va aux navigateurs, qui l'attachent à leur abonnement ;
/// la clé privée est chiffrée (Data Protection). La changer rend tous les abonnements inutilisables.
/// </summary>
public sealed class VapidKeyPair
{
    /// <summary>La table n'a qu'une ligne.</summary>
    public const int SingleId = 1;

    private VapidKeyPair()
    {
    }

    public VapidKeyPair(string publicKey, string protectedPrivateKey, DateTimeOffset createdAt)
    {
        PublicKey = publicKey;
        ProtectedPrivateKey = protectedPrivateKey;
        CreatedAt = createdAt;
    }

    public int Id { get; private set; } = SingleId;

    public string PublicKey { get; private set; } = string.Empty;

    public string ProtectedPrivateKey { get; private set; } = string.Empty;

    public DateTimeOffset CreatedAt { get; private set; }
}
