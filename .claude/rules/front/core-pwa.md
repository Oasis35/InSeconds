---
paths:
  - "src/front/InSeconds.Client/src/app/core/**"
  - "src/front/InSeconds.Client/src/app/app.*"
  - "src/front/InSeconds.Client/ngsw-config.json"
  - "src/front/InSeconds.Client/nginx/**"
  - "src/front/InSeconds.Client/Dockerfile.prod"
  - "src/front/InSeconds.Client/scripts/check-nginx-headers.sh"
  - "src/front/InSeconds.Client/public/**"
  - "src/front/InSeconds.Client/src/index.html"
  - "src/front/InSeconds.Client/scripts/share-previews*.mjs"
---
# Core : coque, nouvelle version, service worker, CSP, erreurs, partage

`core/` ne connaît aucun domaine : un domaine s'y branche par un jeton (cf. `CLAUDE.md` du front, « Fournir un domaine »). Coque de l'interface (`ShellChromeStore`, `BOTTOM_BAR_SLOT`, `HOME_MODE_ENTRIES`, `CHALLENGE_STATUS_SOURCES`) : `social.md`.

## Coque (`App`)

- `HealthService` ne sonde pas `/health` en boucle tant que tout va bien : une sonde au démarrage, puis seulement quand un appel à `/api` échoue sans réponse de l'API (`healthCheckInterceptor` : réseau, 502 à 504, 520 à 524), et à l'ouverture de la page Système de l'admin. Après un échec, la sonde se répète toutes les `HEALTH_POLL_MS`, onglet visible seulement, jusqu'au premier succès ; une sonde sans réponse après `HEALTH_TIMEOUT_MS` compte comme un échec. L'overlay « Service indisponible » vient après `HEALTH_KO_THRESHOLD` échecs de suite et part au premier succès.
- Drapeaux E2E : `window.__disableAnimations` (classe `no-anim`) et `window.__disableHealthPolling`.
- `<app-account-link>` (`core/shell/account-link`) : l'accès à l'admin dans l'en-tête, pour un compte admin seulement : un bouclier gris vers `/admin`, avec un point plein vert ou rouge une fois l'état technique lu (`ShellChromeStore.adminAlerts` ; le nombre d'alertes n'est que dans le nom accessible). Projeté par les pages du jeu, de l'historique, des classements et de l'espace contributeur ; sur l'accueil, il est **avant** la cloche pour que celle-ci reste au même endroit que chez les joueurs. Le compte et « Contribuer » sont dans la barre du bas, les réseaux dans le pied (`ui/legal-line`) ; il n'y a pas d'en-tête global.
- **Pied de page** (`HomeLegalLineComponent`, `ui/legal-line`) : une ligne, « Règles » et « À propos » à gauche (`AboutSheetComponent`, un panneau bas : contact, mentions légales, confidentialité), Instagram, GitHub et LinkedIn à droite. Les logos (`public/logos/instagram.svg`, `github.svg`, `linkedin.png`) sont les fichiers blancs officiels des pages de marque : ni redessinés, ni recolorés, ni passés en gris (LinkedIn n'autorise que le bleu, le noir et le blanc). La largeur et les marges viennent de la page qui le pose.
- `PageMetaService` (`core/seo`) : canonique, `og:url`, `noindex`, titre et description à chaque navigation ; pas de `hreflang` (les deux langues partagent les adresses). `index.html` n'a ni canonique ni `og:url` en dur : il sert aussi les liens du défi du jour, d'invitation et de défi sur playlist, que Facebook ramènerait à l'accueil.
- **Aperçus des liens** : les robots des messageries ne jouent pas le JavaScript. Au build, `scripts/share-previews.mjs` (appelé par `Dockerfile.prod`, qui échoue si une balise manque) tire de `index.csr.html` `share-daily.html`, `share-group.html` et `share-playlist.html` (titre, description et petite image carrée de 280 px, textes en français ; celui de `/daily` sans image), que nginx sert sur `/daily` (le lien du texte et de la story partagés), `/ranking/join/` et `/p/`. **Titre propre au lien** (nom du groupe ou de la playlist) : nginx le demande à l'API pendant qu'il sert la page (inclusion SSI, `nginx/share-links.conf.template`, routes `…/share-title` ; au build, `API_UPSTREAM` donne le conteneur de l'API et `SHARE_ORIGIN` le site des images). API absente, lente (3 s au plus, délais cumulés) ou en erreur : le titre fixe du script reste, la page s'ouvre toujours. **Image** : `public/share/group.png` pour un groupe ; `/share/playlist/<code>` pour une playlist, sa pochette encadrée par l'API (`.claude/rules/back/playlists-jeu.md`), sinon `public/share/playlist.png`. Sous 300 px de large pour que les messageries gardent une vignette (à juger sur de vrais téléphones). Une nouvelle route partagée avec son propre aperçu = une entrée du script et une `location`. Tests : `share-previews.test.mjs`, `check-nginx-headers.sh`.

## Nouvelle version (`VersionService`)

- Une version prête est **appliquée seule** (rechargement) au premier moment sûr, sans rien demander. Chaque page déclare son moment par `allowReload(() => moment, destroyRef)` : `now`, `background` (onglet en arrière-plan) ou `navigation` (au prochain changement de page). Le plus prudent l'emporte ; une page qui ne dit rien vaut `navigation`.
- Un changement de page applique la mise à jour, jamais avec une fenêtre ouverte (CDK `Dialog`) ; une navigation qui ne change que la query string ou le fragment n'est pas un changement de page.
- Garde-fou : un second rechargement automatique moins d'une minute après le précédent (`sessionStorage`) n'a pas lieu, le bandeau `<app-update-prompt>` s'affiche à la place. Le bandeau n'est qu'un secours (état irrécupérable du service worker) ; chaque affichage est remonté (`UpdatePrompt: unrecoverable (…)` ou `UpdatePrompt: reload-loop`).
- Vérification au démarrage, au retour au premier plan et toutes les `UPDATE_CHECK_INTERVAL_MS` au premier plan ; `registration.update()` par le jeton `SERVICE_WORKER_CONTAINER`.
- **Le rechargement active d'abord la version prête** (`SwUpdate.activateUpdate()`, un échec n'empêche pas de recharger) : sinon le worker garde la page sur l'ancienne version et le garde-fou se déclenche.
- **Remplacement du worker lui-même** (`controllerchange`) traité comme une nouvelle version, au même moment sûr. Si un nouveau worker s'installe au moment de recharger, on attend son `controllerchange` (`WORKER_SWAP_WAIT_MS`) pour ne recharger qu'une fois.
- Module introuvable après un déploiement (`Failed to fetch dynamically imported module`, `isStaleChunkError`) : `GlobalErrorHandler` recharge une fois (`reloadAfterStaleChunk()`, garde-fou d'une minute) au lieu de remonter l'erreur.
- Tests : `version.service.spec.ts`, `error-handler/global-error-handler.spec.ts`, E2E `e2e-pwa/app-update.spec.ts`.

## Installation de l'appli (`InstallPromptService`)

- Proposée seulement sur un écran tactile (`pointer: coarse`), jamais sur ordinateur, jamais depuis l'appli déjà installée (`display-mode: standalone`, `navigator.standalone`). `InstallPromptService.init()` (initialiseur d'app) garde `beforeinstallprompt` (Android) : l'événement ne part qu'une fois, tôt. Sans lui, seul Safari sur iPhone ou iPad reçoit une proposition, par les deux étapes à la main (`app-install-steps`) ; Chrome et les autres navigateurs d'iOS n'ont rien. Tests : `install-environment.spec.ts`, `install-prompt.service.spec.ts`.
- Une seule entrée : « Installer l'appli », au pied de la bulle de la cloche de l'accueil (`.claude/rules/front/home.md`), pour tout le monde, invité compris (qui voit la cloche dès sa 2e partie finie), tant que l'installation est possible (sur Android, un refus de l'invite la retire jusqu'au prochain `beforeinstallprompt` : l'événement ne se rejoue pas). iPhone : les étapes se déplient dans la bulle.

## Service worker et CSP

- `provideServiceWorker('ngsw-worker.js')`, désactivé en dev. `ngsw-config.json` ne met en cache que les fichiers du front, **aucun `dataGroups`** (rien de l'API, aucun audio ni image Deezer : piège 47, règle de sécurité S10, vérifiée par `check-nginx-headers.sh`), et exclut `/jobs` des navigations. Les traductions communes (`i18n/*.json`) et celles de la page de confidentialité (lisible hors ligne) sont préchargées ; celles de l'admin ne sont mises en cache qu'à leur première lecture.
- Couper le service worker chez tous les joueurs (bug grave) : servir `safety-worker.js` (copié à la racine du build) à la place de `ngsw-worker.js` et `worker-basic.min.js` ; il désinscrit le worker et vide ses caches.

**Piège 49 : le service worker garde la CSP de son installation** - corps dans `.claude/rules/deploy.md` ; côté front, retenir que toute origine tierce lue par la page va aussi en `connect-src`.

- CSP (règle de sécurité S14, vérifiée par `check-nginx-headers.sh`, job `nginx-headers`) : `nginx/csp.conf.template`, transformé au build (`CSP_MODE` = `report-only` par défaut ou `enforce`, `CSP_API_ORIGIN`), inclus par `security-headers.conf` dans chaque `location`. Le mode de la prod et du staging est fixé dans leur `docker-compose.*.yml`. Aucun script en ligne (`script-src 'self'`) : `inlineCritical: false` dans `angular.json`, l'inlining du CSS critique ajoutant un `onload=`. Une nouvelle origine tierce s'ajoute à la directive qui la lit **et** à `connect-src`. **Exception : le lecteur YouTube de l'admin** : `frame-src https://www.youtube-nocookie.com` seulement (mode « privacy-enhanced » ; une iframe simple, que le service worker ne relit pas : ni `img-src` ni `connect-src`). Le lecteur n'est créé qu'à l'ouverture de la fenêtre de `/admin/a-valider` et détruit à sa fermeture ; la `Referrer-Policy` du site (`strict-origin-when-cross-origin`, `security-headers.conf`) reste telle quelle, YouTube demande qu'un Referer soit envoyé. La CSP reste en `report-only`. Conditions : [`docs/conformite/conditions-api-youtube.md`](../../../docs/conformite/conditions-api-youtube.md).
- Les violations sont envoyées par le navigateur (`report-to`, `report-uri`) à `POST /api/csp-reports`, dès le chargement de la page : aucun écouteur `securitypolicyviolation` côté Angular (il ne voyait rien avant le démarrage et doublerait les rapports).
- **Prérendu** (`@angular/ssr`, `outputMode: 'static'`, `main.server.ts`, `app.config.server.ts`, `app.routes.server.ts`) : seuls `/`, `/legal`, `/privacy` et `/how-it-works` sont rendues à la construction, dans `index.html`, `legal/index.html`, `privacy/index.html` et `how-it-works/index.html` ; **`index.csr.html`** est la coquille vide servie pour toute autre adresse (nginx : `try_files $uri $uri/index.html /index.csr.html` ; `/p/` et `/ranking/join/` en reçoivent une copie avec leur aperçu, « Aperçus des liens ») et l'`index` du service worker (`ngsw-config.json`), sinon l'accueil clignoterait avant n'importe quelle autre page. Le prérendu tourne sans joueur ni API : tout initialiseur ou constructeur qui lit `window`, un stockage ou l'API se garde par `isPlatformBrowser` (une nouvelle page prérendue vérifie `ng build` : il échoue sur un `window is not defined`). Pas d'hydratation (`provideClientHydration` absent). La canonique et le sitemap de l'accueil sont `/` (`/daily`, la manche, n'est pas indexée). Vérifié par `check-nginx-headers.sh`.
- Polices : auto-hébergées (`@fontsource`, sous-ensemble latin, `src/fonts.scss`), servies hashées sous `/media/*.woff2` (cache immuable) et préchargées par le service worker ; aucune origine tierce.
- nginx : cache immuable des bundles et polices hashés, `no-cache` pour `index.html`, traductions, fichiers du worker et `manifest.webmanifest` ; la `location` qui sert les fichiers du worker est déclarée avant celle des `.js` (piège 20). Les E2E tournent sans nginx (`ng serve`, ou `vite preview` pour `e2e-pwa`) : seul `check-nginx-headers.sh` vérifie en-têtes et types MIME.

## Fichiers publics (`public/`)

- `og-image.jpg` (1200×630) se refait à chaque changement de DA, sans aucune pochette ni extrait Deezer (piège 47). Icônes du manifeste et `favicon.svg` reprennent « IN// » du logo.
- `sitemap.xml` n'est qu'un secours, Caddy envoie `/sitemap.xml` à l'API qui ajoute les jours publiés.

## Remontée des erreurs

- `ErrorReportingService` vers `POST /api/client-errors` : `GlobalErrorHandler`, intercepteur des 5xx et coupures réseau (`core/http`), diagnostics. Chaque envoi porte `appVersion` (`DEPLOYED_AT`) et `online` ; l'appareil est déduit côté API.
- Jamais de query string ; le code d'un lien de playlist ou d'invitation devient `{code}` (`maskLinkCodes`, `core/errors/link-path.ts`). Jamais un texte saisi, une adresse d'extrait ou une valeur de champ.
- Une coupure réseau survenue après le départ de la page (`pagehide`) n'est pas remontée.
- Diagnostics de la recette iPhone, à retirer une fois les causes trouvées (`docs/taches.md`) : `Viewport:` (`core/diagnostics/viewport-reporter.ts`, envoyé seulement si la page est zoomée ou plus large que l'écran, trois fois au plus) et `AudioStall:` (`gameplay-audio.md`).

## Partage, presse-papier, stockage

- `ShareService` (`core/share`) : sur écran tactile (`(pointer: coarse)`), le menu du téléphone `navigator.share({ text })`, **appelé dans le clic sans `await` avant** (sinon refusé) ; sur ordinateur, ou sans `navigator.share`, la copie. Menu fermé (`AbortError`) : rien de copié ni remonté ; autre échec : type d'erreur remonté, puis copie. `SHARE_LINK` = `appUrl` + `/daily?utm_source=share`. Tests : `share.service.spec.ts`, E2E `share-button.spec.ts`. `shareFile` (les images de story) : le menu du téléphone s'il prend les fichiers (`navigator.canShare`), sinon, ou s'il refuse, le fichier est enregistré (`<a download>`). E2E `share-story.spec.ts`.

**Piège 45 : copie presse-papier intermittente** - `navigator.clipboard.writeText` peut rejeter même dans un vrai clic (« Document is not focused ») : `ClipboardService` (`core/clipboard`) se replie sur un textarea et `execCommand('copy')`, et remonte le rejet sans jamais le texte copié. E2E `share-button.spec.ts`.

- `StoragePort` (`core/storage`) : `localStorage` sans exception (navigation privée, stockage bloqué) ; le `localStorage` ne se lit que par lui, sous des clés `inseconds.*`. Le `sessionStorage` (garde-fous de `VersionService`, source d'arrivée) s'emploie sous `try/catch`.
