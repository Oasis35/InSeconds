---
paths:
  - "src/back/InSeconds.Api/Modules/Players/**"
  - "src/back/InSeconds.Api/Infrastructure/Auth/**"
  - "src/back/InSeconds.Api/Infrastructure/Hosting/RotateDataProtectionKeyCommand.cs"
  - "src/back/InSeconds.Api/Infrastructure/Security/OriginCheck.cs"
  - "src/back/tests/**/Players/**"
  - "src/back/tests/**/Security/{DataProtection,OriginCheck}Tests.cs"
---
# Module Players et authentification

Identité, compte, appareils, rôle admin, droits RGPD. Point d'entrée `PlayersModule.AddPlayers()`. L'authentification du joueur vit dans `Modules/Players/Auth/` ; les autres modules n'en voient que `ICurrentPlayer`. Restent dans `Infrastructure/Auth/` : `DataProtectionSetup` et les noms `AuthorizationPolicies.Admin` / `Roles.Admin`, que la composition applique sans connaître Players.

## Ports et contrats

- `IPlayerStore` (`Domain/`, écritures, verrous), `IPlayerQueries` (`Application/GetMe.cs`, lectures), `IPlayerSessions` (`Contracts/`, pour l'authentification : état d'un appareil, dernière visite, reprise d'un ancien cookie ; ces écritures-là s'enregistrent elles-mêmes, hors handler).
- Contrats offerts : `ICurrentPlayer`, `IPlayerDirectory` (ce que les modes savent d'un joueur), `PseudoRules` (une seule définition des caractères d'un pseudo, reprise par les noms de groupe), `IPlayerDataContributor` (implémenté par chaque mode), `IReservedNames` (ci-dessous).
- `IReservedNames` (`Contracts/`, implémenté par `ReservedNames` dans `Application/`) : les noms qui prêtent à confusion (« Admin », « InSeconds », une plateforme musicale…), refusés pour un pseudo (inscription par lien magique, profil : 400 `players.pseudo_reserved`) et pour un nom de groupe (création et renommage par le créateur : 400 `social.reserved_name`). Jamais pour l'admin, qui nomme librement. Règle pure `Domain/ReservedNamePolicy` : trois listes (« contient » dans le nom collé, « mot » du nom, « égal » au nom entier chiffres de fin compris), nom ramené à des mots sans casse ni accents (ponctuation, espaces et majuscule après minuscule séparent), lettres répétées réduites, chiffres et lettres cyrilliques jumelles lus comme des lettres (« 1nSeconds »). Listes de départ dans `ReservedNameDefaults`, remplaçables par les réglages `Players:ReservedContains` / `ReservedWords` / `ReservedExact` (`PlayersOptions`, relus à chaud). Le terme qui a déclenché le refus n'est ni cité au joueur ni journalisé. Les noms déjà pris avant la règle ne sont pas touchés. Tests : `ReservedNamePolicyTests`, `ProfileTests`, `MagicLinkTests`, `SocialGroupTests`.
- Création d'un compte : `AccountSignIn` appelle chaque `IAccountCreationHook` (`Contracts/`, ajouté par chaque mode ; Daily y offre le gel de série, `DailyStreakGrants`), dans la transaction de la création. Le gel prend un verrou qui exige une transaction ; `AccountSignIn` est en service location car les tests remplacent les hooks (`RecordingStreakGrants`). Aucune exception noyau → mode.

## Cookie et validation

- Cookie : pièges 7 et 23 (`AuthSetup`), 90 jours glissants, 401/403 sans redirection (`PlayerCookieEvents`). Ticket (`PlayerClaims`) : `player_id` et `device_session_id` seulement, **jamais le rôle admin**.
- Chaque requête : `DeviceSessionValidator` vérifie l'appareil et relit le rôle admin en base ; résultat gardé une minute dans `DeviceSessionStatusCache` (cache dédié, piège 24), dernière visite notée au plus toutes les 5 minutes. Erreur de base : 500, jamais une déconnexion (piège 37).
- Révocation : `IDeviceSessionValidationCache.Forget` retire la session tout de suite **puis une seconde fois au démarrage de la réponse** (après le commit de Wolverine), et le cache compte les oublis (`Generation`, `TrySet`) : une requête concurrente qui a lu la session encore active ne peut pas la remettre en cache. Tests : `UnitTests/Players/DeviceSessionValidatorTests`.
- `device_sessions.id` en HiLo : l'identifiant part dans le cookie avant que Wolverine n'enregistre.
- Origine de confiance (`TrustedOrigins`, piège 22) : la vérification du lien magique l'exige (`Referer` comparé par autorité exacte, jamais par préfixe) ; toutes les routes qui écrivent sous `/api` sont en plus contrôlées par `OriginCheckMiddleware` (`Security:OriginCheck:Mode`, `Observe` par défaut, `Enforce` en prod et au staging par leur `appsettings`), sur la même liste `AllowedOrigins` (`Cors:AllowedOrigins` + `Auth:TrustedOrigins`). Jamais `Sec-Fetch-Site: same-site` (front et API le sont).
- Changement d'email : `POST /api/players/me/email-change` répond 204 que l'adresse soit libre ou prise (aucun moyen de savoir qui est inscrit) ; le handler n'envoie rien si elle est prise, la confirmation garde son 409 `players.email_taken` (course entre deux demandes).
- Reprise des anciens cookies (`LegacyCookieTransitionMiddleware`, juste après l'authentification, à retirer avec `legacy_tokens`) : jeton haché (`LegacyToken.HashOf`, même calcul qu'en SQL) cherché dans `legacy_tokens` (S6) ; une session d'appareil par conversion ; `LegacyConversionCache` fait qu'un même jeton converti depuis moins d'une minute retrouve sa session (les requêtes parallèles du premier chargement n'en ouvrent qu'une). Un cookie standard valide l'emporte.
- `PlayerTelemetryMiddleware` (`UsePlayerTelemetry`, après la reprise des anciens cookies) : tag `inseconds.player_id` sur la trace et scope `PlayerId` ; l'identifiant technique seul.
- Data Protection (`DataProtectionSetup`, S16, piège 17) : certificat exigé quand l'API démarre en prod ou staging (pas pour `codegen write`) ; en clair en développement et en test.

## Droits des comptes (piège 52)

- Table `players.account_permissions` (`player_id`, `key`, `granted_at` ; clé `module.droit` en minuscules, CHECK `^[a-z]+\.[a-z_]+$`, clé étrangère vers `players.players`, effacée avec le joueur avant lui). Un droit n'existe que pour un compte (jamais un invité). Le rôle admin en fait partie (`players.admin`, plus de colonne `is_admin` depuis la migration `AdminInPermissions`, qui a copié chaque admin avant de la supprimer) : droit **sensible** et **non attribuable** depuis l'écran, donc octroyé en SQL manuel (piège 5) et seulement retirable ; `isAdmin` reste exposé par l'API (`PlayerMeResponse`, liste des comptes), calculé depuis les droits.
- Catalogue des droits : chaque module déclare les siens par `IPermissionDeclaration` (`PermissionDefinition(Key, Sensitive, Grantable)`) ; Players déclare `players.tester` (réserve les modes en test), Catalogue déclare `catalogue.contribute` (`CataloguePermissionKeys`, `CataloguePermissionDeclaration` : le droit du contributeur, `.claude/rules/back/catalogue-contributeurs.md`). `PermissionCatalogue` valide les clés de l'admin : inconnue 400 `players.unknown_permission`, non attribuable 400 `players.permission_not_grantable`, invité ou joueur inconnu 404.
- Routes admin (`Application/Permissions.cs`) : `GET /api/admin/accounts/permission-definitions`, `PUT` et `DELETE /api/admin/accounts/{playerId}/permissions/{key}` (204, idempotents ; journaux 1012 et 1013, sans pseudo ni email).
- Lecture : `IPlayerPermissions.HasAsync` pour les modules ; les droits suivent l'appareil (`DeviceSessionStatus.Permissions`, cache d'une minute), les claims de type `permission` sont **reconstruits à chaque requête, jamais dans le cookie**. Policy `permission:<clé>` (`PermissionPolicyProvider`, `[RequirePermission]`). Un octroi ou un retrait vide le cache (`IDeviceSessionValidationCache.ForgetPlayer`, double passage comme `Forget`), donc il vaut dès la requête suivante.
- **Jamais zéro admin (piège 53)** : `LockAndCountAdminsAsync` prend le verrou consultatif de transaction `0x50414D44` (« PADM ») puis compte les admins ; `RevokePermissionEndpoint.LoadAsync` (donc dans la transaction Wolverine) et `AccountErasure.EraseAsync` (avant toute suppression) s'en servent. Refus : 409 `players.last_admin` (route de retrait) ou `LastAdminException`, traduite en 409 par `LastAdminExceptionHandler` ; `--delete-player` la capte et sort avec le code 3. Retirer l'admin d'un compte qui ne l'a pas reste un 204.
- Exposés : `GET /api/players/me` (`Permissions`), la liste admin des comptes, l'export (`AccountExport.Permissions`).
- Tests : `LastAdminTests` (`Piege53_…`), `AdminInPermissionsMigrationTests`, `PermissionsTests` (dont `Piege52_…` : effacement du compte puis recréation au même pseudo sans droit), `PermissionPolicyTests`, `DeviceSessionValidatorTests`.

## Connexion par lien magique

- `POST …/magic-link` répond toujours 204 (pas d'énumération) et publie `SendMagicLinkEmail(email)` : **le message ne porte que l'adresse** (S1), son handler génère le jeton (`AuthTokenSecret`), enregistre son hash et envoie l'email dans la transaction du message ; un envoi en échec n'enregistre rien. Un lien par minute au plus, et au-delà de 100 liens par heure toutes adresses confondues (`SendMagicLinkEmailHandler.HourlyCap`, compté sur les jetons en base), une adresse sans compte n'en reçoit plus (journal 1014), un compte existant toujours.
- Vérification (`VerifyMagicLink.cs`) : `Before` (origine), `LoadAsync` lit le jeton en `FOR UPDATE` (usage unique : une seconde confirmation simultanée attend puis échoue), `Validate`, `Post`. Le jeton n'est consommé qu'à la connexion effective (pas à l'étape du pseudo ni sur un pseudo pris). Ne jamais consommer à l'ouverture de la page (piège 21).
- `AccountSignIn` (partagé avec le dev-login) : `PrepareAsync` décide sans écrire, `ExecuteAsync` écrit dans la transaction de l'appelant. Sans compte : création sur l'invité du navigateur, **jamais en convertissant un compte déjà lié** (piège 30), puis gel offert. Toujours une session neuve et l'ancienne révoquée (S5).
- Pseudo ou email pris au même instant : l'index unique refuse, `AccountConflictExceptionHandler` rend 409 `players.pseudo_taken` / `players.email_taken`, transaction annulée.
- Alerte de connexion (`NewSignInAlert.cs`) : une connexion par lien à un compte **existant** publie `SendNewSignInAlert` (identifiant du joueur, libellé de l'appareil, heure ; jamais l'adresse, lue par le handler), envoyée à l'adresse du compte, rien à la création. Qui tient la boîte mail peut effacer l'alerte : elle prévient, elle ne bloque rien. Tests : `MagicLinkTests`, `NewSignInEmailComposerTests`.
- Changement d'email : lien envoyé à la nouvelle adresse seulement, jeton de purpose `EmailChange` (S2), aucun cookie posé (pas de contrôle d'origine). À la confirmation, l'ancienne adresse reçoit un avis sans lien (`SendEmailChangedNotice`), seule alerte si le changement vient de quelqu'un d'autre. Limité par joueur (S11).
- Pseudo : 3 à 20 caractères (`VerifyMagicLinkValidator.PseudoPattern`), CHECK `ck_accounts_pseudo_length` aligné ; unicité sans casse (`citext`).
- Gabarits d'email (`Email/Templates`) : couleurs alignées sur la DA du jeu, à changer avec elle ; adresse encodée en HTML.

## Droits RGPD (piège 48)

- `PlayerDataExporter` : `IPlayerQueries.ExportAsync` (compte, appareils, et les demandes de changement d'adresse encore en base : `AccountExport.EmailChangeRequests`) plus une section par `IPlayerDataContributor` (`daily`, `social`, `catalogue`, `playlists`, `notifications`, `live`, enregistrés par `ApiComposition.AddPlayerDataContributors`) ; deux contributeurs du même nom font échouer l'export. Le nom de section fait partie du format téléchargé : jamais renommé.
- `AccountErasure` (route, purge des comptes inactifs, `--delete-player`), dans la transaction de l'appelant : données de jeu (`DeleteAsync` de chaque contributeur), puis `IPlayerStore.EraseAsync` (jetons du joueur et ceux émis pour son adresse, ancien jeton, appareils, compte, ligne `players`), puis `Forget` de chaque appareil. Journal 1008 sans email ni pseudo. Un message d'email (`SendMagicLinkEmail`, changement d'adresse) porte l'adresse du destinataire dans la base de Wolverine : traité, il en part au bout de 5 minutes, en échec il reste 3 jours dans la file des échecs (`MessageRetention` dans `WolverineSetup`, `MessageRetentionTests`).
- `PlayerDataExporter` et `AccountErasure` sont en service location (ils énumèrent les contributeurs).
- Tests garde-fous : `PlayerDataTests` (effacement) et `PlayerDataExportCoverageTests` (export : chaque table avec `player_id`, et chaque autre clé vers `players.players`, est exportée ou exclue avec sa raison) lisent le schéma dans `information_schema`.

## Purge nocturne

`PlayersPurgeJob` (`players-purge-expired-tokens`, `35 3 * * *`, identifiant gardé pour healthchecks.io) : quatre étapes, chacune par `bus.InvokeAsync` donc dans sa propre transaction, une étape en échec n'arrêtant pas les suivantes (`players.purge_failed` à la fin, EventId 1009 par étape) : joueurs différents des jours passés (`CountActivePlayers`, table `day_activity` : un joueur compte une fois par jour quel que soit le mode, par l'`IPlayerActivitySource` de chaque mode, réunis par `PlayerActivity` ; les jours d'avant la première nuit ne réunissent que ce qui restait en base ; en échec, les comptes inactifs attendent la nuit suivante), jetons expirés, appareils sans visite depuis 91 jours (`PlayerRetention.StaleDevice`), comptes inactifs depuis 3 ans (jamais un admin ; `EraseInactiveAccount` revérifie l'inactivité). Compte rendu `{ tokens, devices, accounts, daysCounted }`. Les durées sont annoncées par `/privacy` : les changer change ce texte.

## Divers

- `DeviceLabel` (`InSeconds.Infrastructure/Http`) : « Chrome · Android » tiré du `User-Agent` ; ni l'en-tête brut ni l'IP ne sont stockés.
- Source d'arrivée (`AcquisitionSource`) : nettoyée, jamais une erreur (`other` sinon, `direct` sans source), notée à la création de l'invité seulement.
- Classe d'appareil (`players.players.device_class`) : **plus notée** ; la colonne garde les valeurs d'avant, lues par le seul export et effacées avec le joueur. `IPlayerDirectory.ListArrivalsAsync` (jour, source) sert la page Audience de l'admin. Test : `Invite_NeNotePlusLaClasseDeSonAppareil`.
- `GET /api/players/me` ne crée jamais de joueur (204 sans identité) ; seul `POST /api/players/guest` en crée un (S11).
- Modération : `Application/AdminPseudo.cs` remet à zéro le pseudo d'un compte (« Joueur » et un nombre libre) ou retire celui d'un invité ; ses routes `api/admin/accounts` sont dans le document OpenAPI de Players.

## Pièges numérotés : le détail

L'index est dans le [`CLAUDE.md`](../../../CLAUDE.md#pièges-connus) racine.

**Piège 7 : cookie same-site, jamais `SameSite=None`** : front et API sont same-site ; `__Host-inseconds` en `Lax; Secure; HttpOnly` en prod et staging, `inseconds` en `Strict` en dev et test (`AuthSetup`). `None` fait purger le cookie par Safari (ITP). Le piège 23 en est le corollaire. Sûr par défaut : seuls Development et Testing sortent un cookie sans `Secure`, tout autre environnement (nom inattendu compris) est `Secure` (alerte CodeQL `cs/web/cookie-secure-not-set`). Tests : `Piege7_…` dans `GuestTests` (staging et production) et `AuthSetupTests`.

**Piège 17 : clés Data Protection en base, chiffrées par certificat** (`secrets/dataprotection.pfx`, exigé en prod et staging) ; une clé neuve après chaque copie de base (`--rotate-data-protection-key`). Tests : `DataProtectionTests` (`Piege17_…` pour la rotation).

**Piège 22 : origine de confiance sur la vérification du lien magique** (seul `POST` public qui pose un cookie à partir d'un secret) : `Origin` ou l'autorité exacte du `Referer` dans `Cors:AllowedOrigins` + `Auth:TrustedOrigins`. Un port de front oublié dans l'hôte de test casse les E2E en silence ; la même liste sert au contrôle d'origine des routes qui écrivent (`Security:OriginCheck:Mode` : `Enforce` en prod et au staging par leur `appsettings`, 403 ; `Observe` par défaut ailleurs, journal 1120). Tests : `MagicLinkTests`, `TrustedOriginsTests`.

**Piège 52 : droits des comptes : relus en base, jamais dans le cookie** : `players.account_permissions` (clé `module.droit`) se lit avec l'appareil (cache d'une minute, vidé tout de suite par `ForgetPlayer` à chaque octroi ou retrait) ; les claims sont reconstruits à chaque requête. Un droit est effacé avec le joueur (clé étrangère `RESTRICT`, supprimé avant lui) et exporté ; un nouveau compte au même pseudo n'hérite de rien. Le rôle admin est le droit `players.admin`, aux règles d'octroi à part (piège 5). Tests : `PermissionsTests` (`Piege52_…`), `PermissionPolicyTests`, `DeviceSessionValidatorTests`.

**Piège 53 : jamais zéro admin** : retirer `players.admin` au dernier compte qui l'a, ou effacer ce compte (bouton du profil, `--delete-player` ; la purge des inactifs ignore déjà les admins), est refusé (409 `players.last_admin`, `--delete-player` sort avec le code 3). Le décompte se fait sous un verrou consultatif de transaction, pour que deux retraits ou effacements simultanés n'en laissent pas zéro. Tests : `LastAdminTests` (`Piege53_…`), `AdminInPermissionsMigrationTests`.
