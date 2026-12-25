---
paths:
  - "src/back/InSeconds.Api/Modules/Notifications/**"
  - "src/back/tests/**/Notifications/**"
---
# Module Notifications

Les notifications sur l'écran du téléphone (web push), appli fermée. Point d'entrée `NotificationsModule.AddNotifications()`. Un noyau : il ne connaît aucun mode.

- **Droit testeur** (`players.tester`) pour s'abonner et lire les réglages ; pas de réglage d'ouverture. Ouvrir à tous = retirer `[Authorize(PlayerPermissionKeys.TesterPolicy)]`. Le désabonnement reste ouvert à tout joueur connecté.
- **Un nouveau mode** ajoute ses notifications en implémentant `Contracts/INotificationSource` (clé `mode.nom`, créneau) : rien à toucher dans ce module, le profil en fait une ligne (libellé `account.notifications.types.mode_nom` au front).
- **Choix** : l'abonnement garde les sortes **coupées**, une sorte ajoutée plus tard est donc active.
- **Un abonnement par appareil connecté** (`players.device_sessions`, emporté avec lui), une adresse pour un seul appareil. Une reconnexion ouvre un nouvel appareil : le front renvoie son abonnement à chaque démarrage.
- **Adresse d'abonnement** : un secret. Jamais dans un journal ni dans la copie des données. Seuls les services de Google, Mozilla, Apple et Microsoft sont acceptés (`Domain/PushEndpoint`, le serveur y écrit : SSRF).
- **Clés VAPID** : créées à la première demande, gardées dans `notifications.vapid_keys`, clé privée chiffrée par Data Protection. La changer rend tous les abonnements inutilisables. La copie prod vers staging vide abonnements et clés (`staging-anonymize.sql`).
- **Suivi dans l'admin** : `GET /api/admin/notifications` (joueur, appareils abonnés encore connectés, sortes actives), montré sur Joueurs et Audience.
- Tests : `SubscriptionTests`, `PushEndpointTests`, `StagingAnonymizeTests`, `PlayerDataExportCoverageTests` (piège 48).
