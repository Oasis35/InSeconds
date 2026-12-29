---
paths:
  - "src/front/InSeconds.Client/src/app/account/**"
  - "src/front/InSeconds.Client/src/app/core/session/**"
  - "src/front/InSeconds.Client/src/app/core/download/**"
---
# Domaine account : identité, connexion, profil

Connexion par lien magique, vérification du lien, profil, appareils, confirmation de changement d'email, droits RGPD. `account` n'importe aucun autre domaine ; `daily` l'importe pour `SessionLoader`, l'admin pour `BrowserIdComponent`.

## Démarrage et session

- **Seul domaine fourni au démarrage** : `provideAccount()` (dans `app.config.ts`) donne l'adresse de l'API au client Players (`providePlayersApi()`), lit la source d'arrivée avant toute navigation et lance la lecture de l'identité sans bloquer l'affichage. `PlayersApi`, `SessionLoader` et `ArrivalSourceService` sont à la racine.
- `SessionStore` (`core/session`, à la racine) : le joueur courant (id, pseudo, email, invité ou compte, admin), rempli par `account` seulement.
- `SessionLoader` lit l'identité une fois au démarrage et la relit à la demande ; **seule la lecture la plus récente écrit dans la session**. `ensureGuest` crée l'invité (`POST /api/players/guest`) avec sa source d'arrivée, appelé par un mode juste avant sa première partie : **lire l'état du jour ne crée jamais de joueur**.
- `PlayersApi` : `GET /api/players/me` sans identité répond 204, que le client lève en erreur et que l'adaptateur traduit en `null`.
- Source d'arrivée (`domain/arrival-source.ts`, `ArrivalSourceService`) : le `utm_source` de l'adresse, sinon le domaine seul du référent sans `www.`, rien depuis le site lui-même ; notée dans `sessionStorage` (`inseconds.arrivalSource`), la première de l'onglet reste, accès sous `try/catch`.
- `linkedAccountGuard` (profil) attend la lecture de l'identité avant de décider.

## Lien magique

**Piège 21 : scanners de liens dans les emails** - le lien magique et le lien de changement d'email ne se consomment **jamais** à l'ouverture de la page, seulement au clic sur « Confirmer ». Tests : specs `verify` et `confirm-email`, E2E `login.spec.ts`, `change-email.spec.ts`.

**Piège 30 : lien ouvert dans un navigateur déjà connecté** - le compte connecté n'est jamais converti ; la page prévient avant de confirmer le lien d'une autre adresse (« Ton compte actuel ne sera pas modifié »). Tests : `verify.store.spec.ts`, `verify.page.spec.ts`.

- `domain/verify-flow.ts` est la machine à états de la vérification, enveloppée par `VerifyStore`. Une adresse sans compte passe par l'étape `new-account` avant le pseudo : « Créer mon compte » (`createAccount`, aucun appel, le pseudo ensuite) ou « J'ai déjà un compte » (`/account/login?hint=existing`, jeton ni consommé ni invalidé).
- Correction d'un domaine mal tapé (`suggestEmail`, `domain/email.ts`, bibliothèque `@zootools/email-spell-checker` déclarée dans `allowedCommonJsDependencies`, chargée avec les routes du compte seulement) : liste fixe de domaines, **aucune requête**. Comparer à des adresses en base serait une énumération. Une faute avant le « @ » ne se voit pas, c'est voulu. Le front ne dit jamais à la saisie si une adresse a un compte.
- « Renvoyer le lien » est grisé pendant `RESEND_DELAY_MS` (`domain/resend.ts`), la minute du serveur : avant, l'API répondrait 204 sans rien envoyer. `LoginStore` garde `sentTo`, `sentAt`, `resent`.
- L'étape du pseudo dit sous le champ qu'il sera visible des autres joueurs (`account.verify.pseudoHint`). Règles du pseudo dans `domain/pseudo.ts`, mêmes bornes et caractères que le back.

## Profil et droits RGPD

- Le profil est un écran technique en quatre sections sans cadre, titres au « // » (Compte : pseudo et email avec libellés visibles ; Appareils ; Préférences : langue, puis Tes données), puis « Se déconnecter » en contour neutre. En tête, la pastille et le pseudo du joueur ; pas de titre visible (un `h1` masqué) ni de liens légaux : ils vivent sur les pages d'entrée par `home-legal-line`.
- Appareils repliés à chaque visite (`devicesOpen`) ; « Déconnecter les autres appareils » reste visible liste repliée. Déconnexion = cet appareil seulement (piège 39).
- « Télécharger mes données » : `PlayersApi.exportMyData` (`GET /api/players/me/export`), JSON remis en forme, enregistré directement par `FileDownload` (`core/download/`, lien `blob:` cliqué puis retiré), nom tiré de `exportedAt`.
- « Supprimer mon compte » : un lien en dernier qui ouvre `DeleteAccountDialog` (`ModalService.open` avec l'injecteur de la page, pour `ProfileStore`) ; « Supprimer » actif seulement pour le bon pseudo (`samePseudo` : sans espaces autour ni casse, comme le back) ; `ProfileStore.deleteAccount` vide la session et la page revient à `/`. Un refus `players.pseudo_mismatch` s'affiche dans la fenêtre, sans code technique.
- Le profil n'affiche ni série ni gels .
- `BrowserIdComponent` copie l'identifiant du navigateur par `ClipboardService` (piège 45).

## Tests

`dom.ts` (`type`, `settle`, `query`, `text`) et `token-page.ts` dans `feature/testing/` ; faux `PlayersApi` dans `data-access/testing/fake-players-api.ts` (`providePlayersApiFake`). E2E : `login.spec.ts`, `devices.spec.ts` (deux contextes de navigateur), `account-data.spec.ts`, `profile.spec.ts`, `change-email.spec.ts`. La source d'arrivée n'a plus d'E2E : `arrival-source.service.spec.ts` (lecture du `utm_source`), `provide-account.spec.ts` (notée au démarrage, avant le routeur), `session-loader.spec.ts` et `players.api.spec.ts` (envoyée à la création de l'invité), `GuestTests` et `PlayerDataTests` au back (notée, exportée).

## Notifications

- **Testeurs seulement** (`players.tester`) : « Recevoir les notifications », un seul interrupteur au pied de la bulle de la cloche de l'accueil (`feature/bell-notifications`, jeton `BELL_SETTINGS` : `.claude/rules/front/home.md`), et nulle part ailleurs. Libellé générique, sans heure ni phrase : d'autres notifications viendront. Rien sans service worker (dev, E2E de `e2e/`) ; `e2e-pwa/notifications.spec.ts` les joue sur un build qui en a un.
- **Point ambre de la cloche** (`invitesToNotifications`, `domain/bell-invite.ts`) : après la 3e partie, rien d'activé, jusqu'à la première ouverture de la cloche (`localStorage` `inseconds.notifications-prompt`). Aucun panneau ne s'ouvre tout seul. Compteurs `shown` (première ouverture de la cloche, notifications éteintes), `accepted`, `later` (demande du navigateur fermée ou refusée).
- `NotificationsStore` est à la racine ; `AccountBellSettings` le relit à chaque arrivée sur l'accueil et à chaque ouverture de la cloche, pour un testeur seulement (c'est le seul endroit où les couper : une lecture manquée doit se rattraper).
- `PushPort` est la seule porte vers `SwPush` ; l'autorisation se demande **dans le toucher**, jamais au chargement. iPhone hors écran d'accueil : l'interrupteur montre les étapes d'installation.
- « Notifications bloquées » (« Débloquer » déplie comment) vient de l'autorisation du navigateur, relue au retour au premier plan et quand le navigateur signale un changement (`PushPort.watchPermission`) ; appli installée sur Android : les réglages de l'appli comptent aussi.
- L'appareil retient le compte qui les a activées (`inseconds.notifications-on`, effacé à l'extinction et à la déconnexion) : si l'abonnement s'est perdu (mort, réinitialisé par l'admin), `NotificationSync` en reprend un neuf à l'ouverture, sans rien demander.
- `NotificationSync` renvoie l'abonnement à la connexion et au changement de langue (chargé à la demande : hors du bundle initial). La déconnexion et la suppression du compte désabonnent le navigateur.
