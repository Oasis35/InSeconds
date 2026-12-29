---
paths:
  - "src/back/InSeconds.Api/Modules/Notifications/**"
  - "src/back/tests/**/Notifications/**"
---
# Module Notifications

Les notifications sur l'écran du téléphone (web push), appli fermée. Point d'entrée `NotificationsModule.AddNotifications()`. Un noyau : il ne connaît aucun mode.

- **Ouvertes à tout joueur, invité compris** : les routes demandent seulement une identité (`[Authorize]`), sans droit ni réglage d'ouverture, et l'envoi part à tous les abonnements d'un appareil encore connecté. Le navigateur exige que le joueur les active lui-même.
- **Un nouveau mode** ajoute ses notifications en implémentant `Contracts/INotificationSource` (clé `mode.nom`, créneau) : rien à toucher dans ce module : elles partent à tous les abonnés, sans ligne à l'écran.
- **Tout ou rien** : un abonnement reçoit toutes les notifications déclarées, le joueur ne choisit pas lesquelles. L'éteindre efface la ligne (`DELETE`).
- **Envoi** : une seule tâche, `notifications-send` (`Europe/Paris`, 9 h et 20 h ; staging 9 h 30 et 20 h 30), le créneau se déduit de l'heure du passage (`Domain/NotificationSchedule`). Chaque mode compose ses messages (`INotificationSource.ComposeAsync`) et un joueur absent de sa réponse n'est pas prévenu. Un envoi = une commande ; `notifications.deliveries` (7 jours) interdit d'envoyer deux fois le même jour ; un abonnement que le service dit disparu (404, 410) est supprimé.
- **Ce que déclare le Daily** (`DailyNotifications`) : `daily.reminder` le matin (défi pas commencé ; texte du gel si un gel tient la série, `DailyStreak.IsHeldByFreeze` ; le lundi, le résultat des groupes le remplace, `GroupWeekResults`, défi commencé ou non) ; `daily.streak` le soir, défi ni terminé ni abandonné (veille d'un jalon, `DailyStreak.MilestoneToday`, sinon `IsAtRisk` : série d'au moins 3 jours que les gels ne sauveront plus). Le push du lundi porte le nom du groupe et le pseudo du vainqueur.
- **Ni journal ni trace pour l'envoi** : l'adresse est dans l'URL. Le client HTTP retire ses journaux (`RemoveAllLoggers`) et sa trace (`ActivityHeadersPropagator = null`), et ne suit aucune redirection.
- **Un abonnement par appareil connecté** (`players.device_sessions`, emporté avec lui), une adresse pour un seul appareil. Une reconnexion ouvre un nouvel appareil : le front renvoie son abonnement à chaque démarrage et quand un invité devient un compte. L'abonnement d'un invité suit le navigateur vers le compte qui s'y connecte ; celui d'un compte, jamais vers un autre.
- **Adresse d'abonnement** : un secret. Jamais dans un journal ni dans la copie des données. Seuls les services de Google, Mozilla, Apple et Microsoft sont acceptés (`Domain/PushEndpoint`, le serveur y écrit : SSRF).
- **Clés VAPID** : créées à la première demande, gardées dans `notifications.vapid_keys`, clé privée chiffrée par Data Protection. La changer rend tous les abonnements inutilisables. La copie prod vers staging vide abonnements et clés (`staging-anonymize.sql`).
- **Durée de vie d'un envoi** : 6 h au plus, jamais au-delà de minuit UTC du jour de jeu (`PushPayload.TimeToLive`). Le message porte `renotify`, sinon un remplacement arrive sans son.
- **Actions de l'admin** : `POST /api/admin/notifications/{playerId}/test` (essai immédiat, issue par appareil, rien dans `deliveries`) et `DELETE /api/admin/notifications/{playerId}` (oublie ses abonnements ; l'appli en reprend un à l'ouverture là où le compte les avait activées).
- **Compteurs** (sans joueur) : envois, cloche ouverte une première fois avec les notifications éteintes (`shown`) / activées (`accepted`) / demande du navigateur fermée ou refusée (`later`) (`POST /api/notifications/prompt`), appareils qui activent ou coupent tout.
- **Suivi dans l'admin** : `GET /api/admin/notifications` (comptes et leurs appareils abonnés encore connectés, nombre d'invités). Seuls les comptes sont nommés ; les invités ne sont que comptés (`guestCount`), montrés sur Audience.
- Tests : `SendingTests`, `WebPushSenderTests`, `NotificationScheduleTests`, `SubscriptionTests`, `PushEndpointTests`, `StagingAnonymizeTests`, `PlayerDataExportCoverageTests` (piège 48).
