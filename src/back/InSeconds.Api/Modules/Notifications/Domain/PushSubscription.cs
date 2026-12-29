namespace InSeconds.Api.Modules.Notifications.Domain;

/// <summary>
/// L'abonnement d'un appareil : l'adresse que le navigateur a reçue de son service de notifications et les deux clés qui chiffrent le
/// contenu. L'adresse vaut un secret : jamais dans un journal. Une ligne par appareil connecté.
/// </summary>
public sealed class PushSubscription
{
    public const int EndpointMaxLength = 1000;
    public const int LanguageMaxLength = 2;

    private PushSubscription()
    {
    }

    public int Id { get; private set; }

    public Guid PlayerId { get; private set; }

    public int DeviceSessionId { get; private set; }

    public string Endpoint { get; private set; } = string.Empty;

    public string P256dh { get; private set; } = string.Empty;

    public string Auth { get; private set; } = string.Empty;

    /// <summary>Langue des notifications de cet appareil (<c>fr</c> ou <c>en</c>).</summary>
    public string Language { get; private set; } = "fr";

    public DateTimeOffset CreatedAt { get; private set; }

    public static PushSubscription Open(Guid playerId, int deviceSessionId, DateTimeOffset now) =>
        new() { PlayerId = playerId, DeviceSessionId = deviceSessionId, CreatedAt = now };

    /// <summary>
    /// Un renvoi automatique de l'appli peut-il faire passer cet abonnement à <paramref name="playerId"/> ? Toujours pour le même joueur ;
    /// vers un autre seulement si le propriétaire est un invité (il se connecte à son compte). Sur un navigateur partagé, l'abonnement d'un compte
    /// ne change jamais de mains sans que l'autre joueur l'active.
    /// </summary>
    public bool CanFollowAutomatically(Guid playerId, bool ownerHasAccount) => PlayerId == playerId || !ownerHasAccount;

    /// <summary>Ce que le navigateur envoie, à chaque fois : il peut changer d'adresse ou de joueur (reconnexion).</summary>
    public void Update(Guid playerId, int deviceSessionId, string endpoint, string p256dh, string auth, string language)
    {
        PlayerId = playerId;
        DeviceSessionId = deviceSessionId;
        Endpoint = endpoint;
        P256dh = p256dh;
        Auth = auth;
        Language = language;
    }
}
