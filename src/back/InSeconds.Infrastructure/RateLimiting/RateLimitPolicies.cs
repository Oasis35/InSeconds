namespace InSeconds.Infrastructure.RateLimiting;

/// <summary>
/// Noms des politiques de rate limiting, stables. Un endpoint les pose avec
/// <c>[EnableRateLimiting(RateLimitPolicies.X)]</c> ; les limites sont dans
/// <see cref="RateLimitingServiceCollectionExtensions"/>.
/// </summary>
public static class RateLimitPolicies
{
    /// <summary>Demande de lien de connexion : contre l'« email bombing ».</summary>
    public const string MagicLinkRequest = "magic-link-request";

    /// <summary>Demande de changement d'email : même raison. Par joueur (S11).</summary>
    public const string EmailChangeRequest = "email-change-request";

    /// <summary>Révocation d'appareils (un appareil, ou « déconnecter les autres ») : par joueur (S11).</summary>
    public const string DeviceRevocation = "device-revocation";

    /// <summary>Création d'un joueur invité, commune à toutes les routes qui en créent un.</summary>
    public const string PlayerCreation = "player-creation";

    /// <summary>Erreurs remontées par le front (public, sans authentification).</summary>
    public const string ClientErrorReport = "client-error-report";

    /// <summary>Rapports de violation de la CSP envoyés par le navigateur (public, sans cookie).</summary>
    public const string CspReport = "csp-report";

    /// <summary>Recherche publique de morceaux (quota Deezer partagé par tous les joueurs).</summary>
    public const string CatalogueSearch = "deezer-search-public";

    /// <summary>Réponses des jours passés et plan du site (publics ; la veille est calculée en direct).</summary>
    public const string DailyArchive = "daily-archive";

    /// <summary>Extrait d'un morceau d'un jour passé (public ; chaque appel interroge Deezer, quota partagé avec les parties).</summary>
    public const string DailyArchivePreview = "daily-archive-preview";

    /// <summary>Création d'un défi sur une playlist : par joueur ; chaque création lit la playlist chez Deezer (quota partagé).</summary>
    public const string PlaylistsWrite = "playlists-write";

    /// <summary>
    /// « Tes playlists » : par joueur. L'écran relit la liste toutes les 60 s tant qu'il est ouvert (le serveur vérifie alors les playlists périmées) : une politique à part, pour que
    /// ces lectures ne mangent jamais les créations de <see cref="PlaylistsWrite"/>.
    /// </summary>
    public const string PlaylistsRead = "playlists-read";

    /// <summary>L'avancement des playlists en préparation, relu toutes les 3 s.</summary>
    public const string PlaylistsImports = "playlists-imports";

    /// <summary>Signaler un problème sur une playlist : par joueur, très basse ; chaque appel envoie un mail à l'éditeur.</summary>
    public const string PlaylistsReport = "playlists-report";

    /// <summary>Lire un défi sur playlist et y répondre (public, sans cookie) : par IP, large pour un réseau partagé, trop étroit pour deviner un code (31⁸).</summary>
    public const string PlaylistsPlay = "playlists-play";

    /// <summary>Adresses d'extrait d'un défi sur playlist (public) : chaque appel interroge Deezer, quota partagé avec les parties.</summary>
    public const string PlaylistsPreview = "playlists-preview";

    /// <summary>Création d'un groupe, adhésion et renouvellement d'un code d'invitation : par joueur.</summary>
    public const string SocialWrite = "social-write";

    /// <summary>Démarrage de la partie du jour (reprise comprise) : par joueur, très large (une partie par joueur et par défi).</summary>
    public const string DailyStart = "daily-start";

    /// <summary>Réponses de la partie du jour : par joueur, très large (cinq par partie, plus les nouveaux essais après une coupure).</summary>
    public const string DailyAnswer = "daily-answer";

    /// <summary>Lecture du lien d'invitation d'un groupe (public, sans authentification) : par IP, contre l'énumération des codes.</summary>
    public const string SocialInvitation = "social-invitation";

    /// <summary>Titre et image de l'aperçu d'un lien partagé (public, lu par nginx) : par IP, à part pour ne rien prendre à l'ouverture du lien lui-même.</summary>
    public const string SharePreview = "share-preview";

    /// <summary>Recherche d'un contributeur chez Deezer (quota partagé) : par joueur.</summary>
    public const string ContributionSearch = "contribution-search";

    /// <summary>Proposition d'un morceau par un contributeur (relit le morceau chez Deezer, écrit au sas) : par joueur.</summary>
    public const string ContributionPropose = "contribution-propose";

    /// <summary>Abonnement aux notifications et compteurs de l'invitation : par joueur, invité compris.</summary>
    public const string NotificationsWrite = "notifications-write";

    /// <summary>Le live : par joueur. L'état se relit toutes les 2 s tant que l'écran est ouvert (signe de présence), plus l'écoute et les réponses.</summary>
    public const string LivePlay = "live-play";
}
