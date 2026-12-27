---
paths:
  - "src/front/InSeconds.Client/e2e/**"
  - "src/front/InSeconds.Client/e2e-pwa/**"
  - "src/front/InSeconds.Client/playwright.pwa.config.ts"
  - "src/front/InSeconds.Client/playwright.config.ts"
  - "src/front/InSeconds.Client/scripts/e2e-*"
---
# E2E (Playwright)

Specs dans `e2e/specs/`, page objects dans `e2e/pages/`, fixtures dans `e2e/fixtures/`. Joués contre l'hôte de test (`InSeconds.Api.Testing` : faux Deezer, faux email, routes `/api/e2e/*`, cf. `.claude/rules/back/test-host.md`). Toutes les specs sont jouées : aucune liste de specs écartées, aucun `test.fixme`.

## Lancer

- En local, `playwright.config.ts` démarre l'hôte de test et `ng serve --configuration e2e` ; la base passe par `E2E_DB_CONNECTION` (chaîne complète, jamais commitée). `npm run e2e`, `npm run e2e:list`, `npm run e2e:ui`.
- **Piège 9** (`--no-launch-profile` pour l'hôte de test) : cf. `CLAUDE.md` racine.
- **Piège 10 : ports** - hôte de test et front sur 5175 / 5176 en CI (`--configuration e2e-ci`, `proxy.e2e.ci.conf.json`), 5177 / 5178 en local (`--configuration e2e`, `proxy.e2e.conf.json`). L'extrait du faux Deezer pointe sur le front de test (`E2E_FRONT_PORT`, 5178 posé en local par la configuration). Un port de front oublié dans `Auth:TrustedOrigins` de l'hôte de test casse silencieusement le lien magique (piège 22).
- `ng serve --configuration e2e` ne relaie pas `/health` : les E2E coupent la sonde (`__disableHealthPolling`) ; pour lancer l'app à la main, utiliser `npm start`.
- `serviceWorkers: 'block'` et `reducedMotion: 'reduce'` dans `playwright.config.ts` ; la fixture `test.ts` pose `__disableAnimations`.
- **Projet `webkit`** (moteur WebKit, profil iPhone 13) : joué en CI, et en local avec `E2E_WEBKIT=1` après `npx playwright install webkit`. Il ne joue que les tests marqués `{ tag: '@webkit' }` : le son sur un clic (`sound-on-click`), l'échec de lecture (`audio-error`), la partie complète (`happy-path`), le menu de partage du téléphone (`share-button`) et le fond et l'en-tête fixes (`fixed-header`). Un test de plus y passe en prenant l'étiquette ; un test qui lit le presse-papier de bureau ou suppose un pointeur fin n'y va pas. Chromium joue toujours tout.

## Données

- `api.reset()` vide tout puis **re-sème le pool** ; `reset({ emptyPool: true })` laisse le pool vide (aucun défi possible), `reset({ deleteChallenge: true })` retire seulement le défi du jour.
- L'admin se connecte par `POST /api/e2e/login-as-admin` ; les données de l'admin viennent de `POST /api/e2e/reseed` (défis à J-5, J-15, J-30… : compter par `AdminPage.apiGetChallengeDates`, pas par une valeur fixe).
- Les liens des emails se lisent dans le dernier email capturé (`/api/e2e/last-email`) ; l'email part de l'outbox après la réponse 204 : attendre un lien différent du précédent.
- `error-reporting.spec.ts` provoque une erreur par `GET /api/e2e/throw`.

## Service worker (`e2e-pwa/`)

`playwright.config.ts` bloque le service worker. Ce qui en a besoin vit dans `e2e-pwa/`, joué par `npm run e2e:pwa` (job `e2e-pwa`) : build `e2e-pwa` (celui des E2E, avec `ngsw-config.json`) copié (`e2e-pwa/copy-site.mjs`, la copie que `app-update.spec.ts` modifie pour « déployer ») puis servi par `vite preview` (`e2e-pwa/vite.preview.mjs`), API de l'hôte de test relayée.

- Recharger après la prise de contrôle avant de « déployer » : à la toute première visite, la page ne vient d'aucune version connue du service worker et n'est pas rechargée.
- `channel: 'chromium'` : le « headless shell » refuse les notifications.
- L'abonnement push est simulé (`PushManager` remplacé) : un navigateur de test ne joint pas le service de Google. Le contenu réel écrit par l'API (`GET /api/e2e/last-push`) est remis au service worker par `ServiceWorker.deliverPushMessage` (DevTools).

## Écrire une spec

- Pas d'`await` dans une boucle (Sonar) : `inSequence` / `times` de `e2e/fixtures/sequence.ts`.
- Les paliers se jouent en temps réel : attendre le temps écouté affiché par le lecteur (`data-testid="round-timer"`, motif `frSeconds` de `blind-round.page.ts`), jamais une attente fixe. Une spec qui écoute jusqu'à 10 s est `test.slow()`.
- Un élément se retrouve par `data-testid`, jamais par son texte français ; un état se lit dans ses attributs (exemples : `daily-progress` porte `data-current` et `data-total`, `profile-email-help` porte `data-message`, la clé de traduction). Un `getByText` français qui reste se remplace par un `data-testid` quand on touche à sa spec. Une absence (`toHaveCount(0)`) ne se vérifie que sur un repère qui existe ailleurs dans le même parcours, sinon le test ne peut pas échouer.
- Les suggestions de l'autocomplete sont des `role="option"`. Sélecteurs stables de la manche : `gameplay-audio.md`.
- Le son vient de `/test-audio.mp3` (`e2e/public/`), copié par la seule configuration de build `e2e` : jamais dans l'image de prod (vérifié par `scripts/check-nginx-headers.sh`).
- Le menu de partage natif n'existe pas dans Chromium headless : `share-button.spec.ts` le simule.
- Plusieurs joueurs : un contexte de navigateur par joueur (`openOtherDevice`, `signInAgain` de `login.page.ts` ; `groups.spec.ts` en ouvre trois).
- Une page de l'admin rend une seule mise en page (PC à 1280 px) : pas de doublon de `data-testid`.

## Répartition en CI

Six jobs `e2e` dans l'image Playwright copiée sur `ghcr.io` (job `playwright-image`, `docs/exploitation/ci.md`) ; `scripts/e2e-shard.mjs <n> 6` donne les specs du job n selon leur durée mesurée (`scripts/e2e-weights.json`, une spec nouvelle compte 10 s). Recalcul quand l'écart entre les jobs se creuse ou après l'ajout de specs : `gh run download <run> -p 'playwright-report-*' -D <dossier>` puis `node scripts/e2e-weights.mjs <dossier>`.

**Tests instables** : `retries: 1` en CI garde le job vert quand un test ne réussit qu'à sa seconde tentative ; l'étape « Tests E2E instables » (`scripts/e2e-flaky.mjs`, test dans `scripts/e2e-flaky.test.mjs`, lancé par `lint:arch`) les signale en avertissement et dans le résumé du job. Elle n'échoue pas par défaut ; `--max <n>` la ferait échouer au-delà de n tests instables (non utilisé aujourd'hui). Une spec de plus de 60 s se coupe par sujet, comme les specs `admin-*` (une par onglet).
