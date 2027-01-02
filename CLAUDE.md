# CLAUDE.md - InSeconds

InSeconds est un blind test musical quotidien. Chaque jour (jour UTC), tout le monde a le même défi de N morceaux (`Daily:TracksPerChallenge`, 5). La lecture démarre au palier le plus court (0,5 s), et le joueur peut prolonger l'écoute avant de proposer artiste et titre : moins il a écouté, plus il marque. On joue en invité, le compte est optionnel (lien magique). Le droit « testeur » (`players.tester`) réserve à une liste de comptes les modes en test. Prod : `https://inseconds.cc` (API `https://api.inseconds.cc`). Staging : `https://dev.inseconds.cc`. La page de rebond GitHub Pages (`oasis35.github.io/InSeconds`) a été retirée : ne pas la recréer.

## Où est le savoir

| Où | Quoi | Chargé |
|---|---|---|
| ce fichier | ce qui sert à toute tâche : règles dures, conventions, index des pièges | toujours |
| [`src/back/CLAUDE.md`](src/back/CLAUDE.md), [`src/front/CLAUDE.md`](src/front/CLAUDE.md) | commandes, structure, recettes, conventions de test de chaque côté | dès qu'on lit un fichier du dossier |
| `.claude/rules/**/*.md` | le savoir d'un module, d'un domaine ou du déploiement (invariants, pièges, où regarder), avec leurs `paths` | seulement quand on lit un fichier qui correspond |
| [`docs/`](docs/README.md) | règles du jeu, exploitation, conformité, décisions | à la demande |

Une règle vit à un seul endroit : ailleurs, on y renvoie. Ces fichiers décrivent le code tel qu'il est, sans historique (git le garde ; `docs/historique/` résume les grands chantiers). Une PR qui change une règle ou un piège met à jour le fichier qui le porte ; le job CI `doc-coherence` refuse une citation devenue fausse (test, spec, nom, chemin, lien, glob `paths`, numéro du prochain piège) et un `CLAUDE.md` ou une règle de plus de 40 000 caractères.

## Stack

.NET 11, Wolverine, EF Core, PostgreSQL 17, Hangfire (monolithe modulaire) ; SignalR (direct du Live) ; Angular 22 zoneless, NgRx SignalStore, Tailwind v4, Chart.js (graphiques de l'admin, par la seule façade `ui/charts`), élément `Audio` HTML, PWA. Hébergé sur un VPS OVH (Debian 13), conteneurs Docker derrière Caddy et Cloudflare.

## Branches et PR

- Branche de travail `feat/<sujet>` depuis `env/staging`. PR vers `env/staging` (déployée au staging pour y être testée), puis PR `env/staging` → `main` pour la prod, **en merge commit, jamais en squash** (le squash crée des conflits au merge suivant). Un correctif urgent peut viser `main`, puis `main` est remergée dans `env/staging`.
- `main` et `env/staging` sont protégées (PR obligatoire, pas de force-push, check « CI OK » exigé). Jamais de commit direct dessus.
- Un fil démarre sur un brief court ([`.github/ISSUE_TEMPLATE/brief.md`](.github/ISSUE_TEMPLATE/brief.md)) ; un champ vide prend sa valeur par défaut : PR brouillon vers `env/staging`, `relecteur-pr` avant « prêt », puis, constats traités, « CI OK » verte sur un run allé au bout et SonarCloud sans rien de neuf, sortie du brouillon (`gh pr ready`) sans nouveau go : Clément n'a plus qu'à merger, Claude ne merge jamais une PR de travail (skill `pr-staging`, § CI ; `.claude/settings.json` demande une confirmation avant `gh pr merge`). Une nouveauté ou un écran reste sans code tant que Clément n'a pas donné son « go ». Une PR ne fait que son brief ; une demande de suivi est un commit de plus sur la même branche.

## Ports (non standards)

| Service | Port |
|---|---|
| API (`dotnet run`, hôte de test compris) | **5175** |
| Front (`ng serve`) | **5176** |
| E2E en local : API de test / front | **5177** / **5178** (5175 / 5176 en CI) |
| PostgreSQL | **5432** |

Tous les ports en `51xx` (4200 est pris par d'autres projets). Avant d'en changer un : `git grep -n '517[5-8]'` et tout propager.

## Structure

```
.claude/        hooks, sous-agents, skills, règles par chemin (rules/)
.github/        workflows (ci.yml, codeql.yml, staging-db-copy.yml, veille.yml, charge-live.yml, mutation.yml), actions (stop-run, vps-ssh), modèle de brief, dependabot
deploy/         infra (Postgres partagé, sauvegardes), caddy, cloudflared (terminal web), grafana (tableaux JSON), vps (deploy.sh, smoke-test.sh, copie prod → staging)
docs/           sommaire dans docs/README.md
src/back/       InSeconds.slnx : Api (modules), Infrastructure, Deezer, MusicBrainz, ShareImages, Waveform, YouTube, Api.Testing, tests/
src/front/InSeconds.Client/   l'app Angular
docker-compose.yml (Postgres local), docker-compose.staging.yml, docker-compose.prod.yml
```

## Architecture back

Une API (`InSeconds.Api`) découpée en modules (`Modules/<Module>/`), chacun avec son schéma :

| Module | Rôle | Genre |
|---|---|---|
| `Players` | invités, comptes, appareils, cookie, lien magique, rôle admin, droits RGPD | noyau |
| `Catalogue` | le pool de morceaux, leurs métadonnées Deezer, l'état de l'extrait, le sas « À valider » | noyau |
| `Social` | groupes entre amis, classements du Défi du jour dans les groupes | noyau |
| `Notifications` | les notifications sur le téléphone (web push), pour tout joueur : abonnements des appareils, clés qui signent les envois ; chaque mode déclare les siennes par `INotificationSource` | noyau |
| `Gameplay` | la mécanique d'un morceau (manche, correction, tirage) : logique pure, ni table ni route | partagé |
| `Daily` | le défi du jour, parties, score, série et gels, statistiques, admin du jeu | mode |
| `Playlists` | les défis sur playlist Deezer (le « Blind test maison » ; création réservée à l'accès au mode : testeurs, ou tous les comptes si `Playlists:OpenToAll`) : tables, tirage, réglages, effacement et export du créateur, préparation en file des playlists Spotify et Apple Music (`/api/playlists/imports`), création, nouveau tirage et suppression d'un défi par son créateur, titres indisponibles pour lui seul, jeu par le lien (lire et extraits publics ; parties serveur d'un joueur, invité compris, avec les mêmes règles que le Daily), signalement d'un problème par mail à l'éditeur (rien en base), titre masqué par l'admin. Routes : `.claude/rules/back/playlists*.md` | mode |
| `Live` | le live en test (droit testeur, `Live:Enabled` fermé hors staging) : un « train » où tous entendent le même morceau en même temps, chacun pour son record ; le train et ses joueurs en mémoire, les réponses (90 jours) et le record de chacun en base, votes et totaux par morceau **sans joueur** ; routes `/api/live*` (monter, lire l'état toutes les 2 s, écouter, répondre, prendre un indice du défi, piège 55, descendre) ; avec `Live:PushEnabled`, hub SignalR `/api/live/hub` qui pousse l'état ; après sa réponse, des réactions (`POST /api/live/reactions`) et un vote sur le morceau (`POST /api/live/votes`) | mode |

Couches d'un module : `Domain/` (entités, politiques, store), `Application/` (endpoints, handlers, ports de lecture), `Persistence/` (EF), `Contracts/` (ce que les autres modules ont le droit d'utiliser). Projets autour, qui ne connaissent ni l'API ni les modules : `InSeconds.Infrastructure` (email, observabilité, proxies, rate limiting, CORS, en-têtes), `InSeconds.Deezer`, `InSeconds.ShareImages`, `InSeconds.Waveform`, `InSeconds.MusicBrainz`, `InSeconds.YouTube` ; et `InSeconds.Api.Testing`, l'hôte de test (faux services, routes `/api/e2e`, documents OpenAPI), jamais dans l'image de prod. Contrats entre modules : [`docs/architecture/contrats-entre-modules.md`](docs/architecture/contrats-entre-modules.md).

### Règles dures (vérifiées en CI)

- **Frontières** (`ArchitectureTests`, NetArchTest) : un module n'utilise des autres que leurs `Contracts/`. Un noyau ne connaît aucun mode : un mode **implémente** un contrat du noyau (`IPlayerDataContributor`, `ITrackUsage`, `IMemberScoreSource`, `IAccountCreationHook`, `IPlaylistSearchListener`, `ISubstitutionUsage`, `ITrackFeedback`, `ITrackDifficulty`, `INotificationSource`, `IPlayerFeatures`, `IPlayerActivitySource`), sans exception. Deux modes ne se voient pas. Le dossier `InSeconds.Api/Infrastructure` ne connaît aucun module, sauf les points d'entrée nommés (`ApiComposition`, `WolverineSetup`, `PlayerDataCommand`). Pas de navigation EF entre modules : des identifiants, et des clés étrangères déclarées par le nom du type.
- **Schémas** : rien dans `public` (vide), chaque entité déclare son schéma, noms en snake_case.
- **Horloge** : jamais `DateTime.UtcNow`/`Now`/`Today` (ni `DateTimeOffset`) dans `InSeconds.Api` : `TimeProvider` ou `IGameCalendar` (`ClockUsageTests`).
- **Ports nommés** par l'intention (`IPlayerStore`, `ICatalogueQueries`…), jamais de repository générique.
- **Endpoints Wolverine.Http** en étapes `LoadAsync` / `Validate` / `Post`, validation FluentValidation, **jamais de `SaveChangesAsync` dans un handler** (transaction Wolverine, outbox dans `messaging` ; exceptions listées dans `HandlerRulesTests`) et **jamais d'`IResult`** (`[EmptyResponse]` pour un 204). Toute route `/api/admin*` reçoit la policy Admin automatiquement.
- **Code Wolverine généré commité** (`Internal/Generated`) : après tout changement de handler ou d'endpoint, `rm -rf InSeconds.Api/Internal/Generated && dotnet run --project InSeconds.Api -- codegen write`, **avant de lancer les tests** (ils relisent ce code). Périmé : le job `back-checks` échoue et l'API refuse de démarrer au staging.
- **Erreurs** : ProblemDetails avec `code` stable (`module.raison`, ex. `daily.already_played`) et `traceId`. **Ne jamais renommer un code publié** (le front les traduit).
- **Tests** : `Assert` de xUnit (pas de FluentAssertions) ; une base neuve par classe de tests d'intégration (Testcontainers, copie d'une base modèle migrée). Un piège qui touche le code garde un test nommé, cité dans sa ligne ou son corps (`PiegeNN_…` pour un nouveau).

### Réglages (`infra.settings`)

Une ligne par réglage : `key` = chemin de configuration complet, `value` en `jsonb`, lus par `IOptionsMonitor<T>` : **tout est relu à chaud**. Écrire : `SettingsStore.SetAsync(key, value)`. Ajouter un réglage = une propriété dans les options du module avec sa valeur par défaut (aucune ligne en base). **Pas de valeur initiale sur une liste ou un dictionnaire** (le binder ajoute aux éléments lus : le défaut va dans une propriété `Effective…`) et **pas de clé de dictionnaire décimale** (le binder laisse le dictionnaire vide sans erreur). L'API refuse de démarrer si les réglages sont incohérents (`DailyOptionsStartupCheck`). Tableau des clés et défauts : `.claude/rules/back/reglages.md` ; leur sens pour le joueur : [`docs/regles-du-jeu.md`](docs/regles-du-jeu.md).

### Tâches planifiées (Hangfire, schéma `jobs`)

| Tâche | Cron prod (UTC) | Rôle |
|---|---|---|
| `daily-generate-challenge` | `0 0 * * *` | le défi du jour |
| `daily-close-day` | `5 0 * * *` | expire les parties en cours, fige les stats de la veille |
| `catalogue-purge-suggestion-index` | `30 3 * * *` | purge de l'index des suggestions et des remplacements dormants |
| `players-purge-expired-tokens` | `35 3 * * *` | joueurs différents par jour, puis durées de conservation RGPD |
| `playlists-purge-challenges` | `40 3 * * *` | compteurs par jour, puis purge des défis sur playlist et de leurs sources |
| `live-purge-answers` | `45 3 * * *` | compteurs par jour, puis purge des réponses du Live de plus de 90 jours |
| `catalogue-youtube-clips` | `15 8 * * *`, en pause au staging | clips YouTube du sas |
| `notifications-send` | `0 9,20 * * *`, **heure de Paris** | rappels aux abonnés |
| `catalogue-refresh` | `0 23 * * *`, jamais au staging (piège 16) | recontrôle du pool |

Détail de chacune, et ce qui change au staging : `.claude/rules/back/taches-planifiees.md`. Lancer une tâche à la main : tableau de bord `/jobs` (admin seulement).

## Architecture front

Angular 22 standalone **zoneless** (la détection ne part que des signals, des événements du template ou d'un `markForCheck()`), NgRx SignalStore, ngx-translate (FR/EN), CDK Dialog, GSAP (par la seule façade `ui/motion`), Vitest en mode navigateur. Domaines calqués sur les modules : `account`, `contribution`, `playlists` (le « Blind test maison » : la tuile de l'accueil, la création, le jeu par le lien, les défis de groupe), `gameplay` (la manche, partagée par les modes), `live` (l'écran `/live` et son bouton brut sur l'accueil, testeurs seulement), `home` (l'accueil et ses emplacements : la carte du défi fournie par `daily`, les cartes des autres modes), `daily`, `social`, `admin`, plus `core/` (transverse) et `ui/` (kit visuel), chacun en couches `domain/` (TypeScript pur), `data-access/` (stores, adaptateurs), `feature/` (pages), `ui/` (présentation).

- **Frontières** (`npm run lint:arch` : Sheriff, `check-pure-domain.mjs` et `check-home-split.mjs`, qui garde l'accueil (`home` et la carte du jour de `daily`) sans la manche, et `check-conventions.mjs` : `OnPush`, pas de hex dans un template, un `.spec.ts` par composant, `Dialog` seulement par `ModalService`) : `ui` n'importe que `ui`, `core` n'importe aucun domaine, seul `data-access` importe les clients générés, `gameplay` et `home` n'importent aucun mode, `domain/` sans Angular ni RxJS. Dépendances permises entre domaines : `DOMAIN_DEPENDENCIES` de `sheriff.config.ts`.
- **Un client NSwag par module, plus `admin`** (`src/app/api/<module>/api.generated.ts`, fichier généré commité). Après un changement d'endpoint : régénérer le document OpenAPI côté back, puis `npm run generate-api`, et commiter les deux (job CI `api-clients`).
- **Erreurs** : `ERROR_MESSAGE_KEYS` (`core/errors/error-messages.ts`) est la seule table code → message ; un code inconnu s'affiche avec son `traceId`. Erreurs JS et 5xx remontées à `POST /api/client-errors` ; les violations CSP vont à `/api/csp-reports`, envoyées par le navigateur.
- **Conventions** : `OnPush`, `input()`/`output()`, `TranslatePipe` partout où s'affiche du texte, un `.spec.ts` par composant ; modales **uniquement** par `ModalService`, boutons par `appButton`, couleurs par `var(--…)`, texte de 12 px au moins, durées par `appSeconds` / `formatSeconds`. Détail : `src/front/CLAUDE.md` (§ Formulaires et composants).
- **Mobile first** : tout écran se pense d'abord pour un téléphone. Direction artistique (une couleur = un sens, néon sobre, une seule tuile de focus par écran) : `.claude/rules/front/direction-artistique.md`, que `gardien-da` applique.

## Modèle de données

Base `inseconds` en prod, `inseconds_staging` au staging, un schéma par module, `public` vide.

| Schéma | Tables |
|---|---|
| `players` | `players`, `accounts`, `account_permissions`, `device_sessions`, `legacy_tokens`, `auth_tokens`, `day_activity` |
| `catalogue` | `tracks`, `candidates`, `candidate_proposals`, `candidate_votes`, `candidate_vote_history`, `followed_playlists`, `track_release_years`, `answer_suggestions`, `deezer_substitutions`, `genres`, `track_genres` |
| `daily` | `challenges`, `challenge_tracks`, `forced_tracks`, `sessions`, `answers`, `streaks`, `challenge_day_stats` |
| `social` | `groups`, `group_members` |
| `notifications` | `subscriptions`, `deliveries`, `vapid_keys` |
| `playlists` | `playlist_challenges`, `playlist_challenge_tracks`, `group_challenges`, `playlist_sources`, `playlist_imports`, `playlist_pool_additions`, `refresh_runs`, `refresh_run_changes`, `title_masks`, `play_sessions`, `play_answers`, `day_stats` |
| `live` | `track_votes`, `answers`, `records`, `track_tallies`, `day_stats` |
| `infra` | `settings`, `data_protection_keys`, `backup_runs`, `deezer_cache`, `__ef_migrations_history` |
| `messaging` / `jobs` / `extensions` | Wolverine / Hangfire / `citext` |

Ce que garde chaque table, et ce qui se calcule sans être stocké (cooldown, statistiques) : `.claude/rules/back/modele-de-donnees.md`.

- **« Abandonnée »** = clic sur « Abandonner » ; **« expirée »** = laissée en cours sur un défi passé.
- **Une partie par joueur et par défi** ; artiste et titre corrigés séparément ; **le texte saisi n'est jamais stocké** (`PersistenceTests` refuse une colonne au nom de saisie).
- **Migrations EF** appliquées au démarrage (`DatabaseStartupService`) ou par `--migrate-only` (déploiement). Toute nouvelle table avec `player_id` entre dans l'effacement (piège 48).

## Commandes courantes

```bash
docker compose up -d database                    # PostgreSQL local (.env avec DB_PASSWORD)

# Back (depuis src/back)
dotnet build InSeconds.slnx
dotnet test --solution InSeconds.slnx            # tout le back (Docker requis)
rm -rf InSeconds.Api/Internal/Generated && dotnet run --project InSeconds.Api -- codegen write
ConnectionStrings__DefaultConnection="Host=localhost;Port=5432;Database=inseconds;Username=inseconds;Password=<DB_PASSWORD>" \
  dotnet run --project InSeconds.Api.Testing     # hôte de test sur :5175

# Front (depuis src/front/InSeconds.Client ; Node 24)
npm start                    # :5176, /api /health /jobs relayés vers :5175
npx ng test --watch=false    # Vitest dans Chromium
npm run lint:arch && npm run build
npm run generate-api
```

Le reste (migrations, options de l'API, E2E) : `src/back/CLAUDE.md` et `src/front/CLAUDE.md`.

## Déploiement

Référence complète : [`docs/exploitation/deploiement.md`](docs/exploitation/deploiement.md). Savoir de déploiement (pièges compris) : `.claude/rules/deploy.md`.

- **L'IP publique du VPS n'est jamais écrite dans le dépôt** (ni doc, ni code, ni workflow) : elle permettrait de contourner Cloudflare. Elle vit dans `~/.ssh/config` (alias `vpsovh`), le secret `VPS_HOST` et le DNS.
- **Prod** : push sur `main` → « CI OK » → job `deploy` → `deploy/vps/deploy.sh` (migrations par `--migrate-only` avant de remplacer les conteneurs, test de fumée), puis `prod-smoke` ouvre le site dans Chromium et WebKit. **Staging** : push sur `env/staging` → `deploy-staging`, `ASPNETCORE_ENVIRONMENT=Staging` (jamais `Development` ni `Testing` : l'API est publique), base copiée de la prod et anonymisée, tous les emails redirigés.
- La CI ne touche **jamais** `deploy/infra`, `deploy/caddy` ni `deploy/cloudflared` (déploiement manuel).
- **Promouvoir un admin** : SQL manuel uniquement (piège 5).

## Conventions Git

- **Author ET committer de chaque commit : `Clément <clement.rageau@gmail.com>`, jamais Claude.** `--author` seul ne suffit pas (le committer retombe sur la config git) : poser les deux par les variables de la commande, `GIT_AUTHOR_NAME="Clément" GIT_AUTHOR_EMAIL="clement.rageau@gmail.com" GIT_COMMITTER_NAME="Clément" GIT_COMMITTER_EMAIL="clement.rageau@gmail.com" git commit …`, jamais par `git config`. Vérifier : `git log --format='%an <%ae> | %cn <%ce>' -1`.
- **Jamais de ligne `Co-Authored-By`**, jamais de tiret cadratin (U+2014) dans le dépôt, les commits ou les PR.
- Commits atomiques, messages en français ou en anglais.
- Un commit déjà poussé avec un mauvais committer se corrige par `git filter-branch --env-filter …` sur la plage concernée (jamais `rebase -i`), puis `git push --force-with-lease` sur la branche de travail, jamais sur `main`.

Hooks (`.claude/hooks/`, branchés dans `.claude/settings.json`, détail et ajout d'un hook : `.claude/hooks/README.md`) : ils refusent un commit, un merge ou un push vers `main` et `env/staging`, une identité hors règle, une ligne `Co-Authored-By`, un tiret cadratin et un format ou un lint cassé, et rappellent Grafana et le code généré. En session cloud, ils peuvent ne pas se déclencher : appliquer leurs règles à la main (`npm run lint:arch` et `dotnet format whitespace` compris) ; le job CI `forme` refuse de toute façon une identité, un `Co-Authored-By`, un tiret cadratin ou l'adresse du VPS.

Skills de projet (`.claude/skills/`, à suivre quand la tâche correspond) : `nouvel-endpoint`, `migration-ef`, `nouveau-reglage`, `e2e-local`, `pr-staging`, `promotion-prod` (sur demande explicite seulement), `memes-instagram` (communication Instagram), `proposition-ui` (maquettes avant tout code d'écran).

Sous-agents (`.claude/agents/`, lecture seule) : `relecteur-pr` **avant de sortir une PR du brouillon ou de la dire prête**, `gardien-code` dès qu'un module, une couche ou un port est touché, `gardien-da` pour un écran ou un style, `gardien-rgpd` pour un journal, une table avec `player_id`, l'export ou l'effacement. Leurs constats se traitent dans la même PR. Un sous-agent qui n'est pas listé sous son nom (session cloud) se remplace par un agent générique qui lit `.claude/agents/<nom>.md`. Une règle qui change ici change aussi dans l'agent ou le hook qui la porte.

## CI et règles de push

`.github/workflows/ci.yml` (push sur toutes les branches). Détail des jobs, des durées et de Dependabot : [`docs/exploitation/ci.md`](docs/exploitation/ci.md).

- **« CI OK »** est le seul check exigé ; **tout nouveau job doit entrer dans ses `needs`**. `deploy` et `deploy-staging` l'attendent (et `prod-smoke`, après `deploy`, reste hors de ces `needs`).
- Seuls tournent les jobs des zones touchées par rapport à `env/staging` (back, front, E2E et clients pour l'un ou l'autre, rien pour la doc et `.claude/`, hors les jobs `forme` et `doc-coherence` qui tournent toujours), tout sur `main` et `env/staging`. Sur une branche de travail, le premier job en échec annule le run, et chaque push annule le run précédent : regrouper les corrections et laisser un run aller au bout avant de dire « CI verte ».
- Les tests d'intégration sont répartis en quatre jobs par dossier (`GROUP_1` à `GROUP_3` dans `ci.yml`, le reste au quatrième) : renommer un de ces dossiers casse le job.
- Avant de pousser : migration EF générée après un changement d'entité, code Wolverine régénéré, clients NSwag régénérés, `npm run build` et `npm run lint:arch` verts. Une erreur de format ou de lint se corrige en local, jamais en désactivant un check. Les avertissements SonarCloud se traitent dans la même PR (un fichier généré s'exclut dans l'UI SonarCloud).
- **Bumps Angular** : tous les `@angular/*` et `@ngrx/signals` dans la même PR (piège 15).

## Conventions .NET

Solutions `.slnx` ; `global.json` en `rollForward: latestFeature`, qui fixe aussi le lanceur Microsoft.Testing.Platform (`dotnet test --solution …`) ; versions dans `Directory.Packages.props`, avertissements en erreurs ; `net11.0`, nullable et implicit usings.

## Pièges connus

Les numéros sont stables : le code et les tests y renvoient (`PiegeNN_…`, « piège NN »). Un numéro absent est un piège retiré, jamais repris : le prochain piège prend le 62 (récit des pièges 1 à 47 : `git show b38825d:CLAUDE.md`). Une ligne par piège : le corps vit ici s'il est court et transverse, sinon dans le fichier de règles indiqué. **Avant de toucher au sujet d'un piège, lire ce fichier** : il ne se charge seul que si l'on ouvre un fichier de son dossier.

2. **Healthcheck PostgreSQL** (`pg_isready` dans le conteneur) : `.claude/rules/deploy.md`.
5. **Admin = le droit `players.admin`** de `players.account_permissions` (plus de colonne `is_admin`), **octroyé en SQL manuel uniquement**, jamais par le code ni par l'écran (qui ne sait que le retirer, avec confirmation) ; relu en base par `DeviceSessionValidator` (cache d'une minute), jamais écrit dans le cookie. La policy `Admin` protège `/api/admin*` et `/jobs` (`Security/SecurityTests`). Tests : `Piege5_…` dans `CookieValidationTests` et `SecurityRulesTests`. Il en reste toujours un : piège 53.
7. **Cookie same-site, jamais `SameSite=None`** (Safari le purgerait) : `__Host-inseconds` en `Lax; Secure; HttpOnly` en prod et staging, `inseconds` en `Strict` en dev et test ; tout environnement autre que Development et Testing est `Secure`. Détail et tests : `.claude/rules/back/players-auth.md`.
8. **Réglages lus en base au démarrage** : seuls « base, schéma ou table absents » sont tolérés ; toute autre erreur SQL empêche le démarrage. Rechargés juste après les migrations.
9. **E2E : `dotnet run` sans `--no-launch-profile` impose `Development`** : toujours `--no-launch-profile` pour l'hôte de test en `Testing`.
10. **E2E : ports** (5175/5176 en CI, 5177/5178 en local) : `.claude/rules/front/e2e.md`.
11. **Tests d'intégration : Docker requis**, un conteneur pour la suite, une base par classe ; `ApiFactory.DisposeAsync` vide les pools Npgsql, sinon la suite atteint la limite de connexions.
13. **Jamais de `catch {}` nu côté Deezer** : `OperationCanceledException` n'est relancée que si l'annulation vient de l'appelant ; un délai interne du `HttpClient` est un échec de Deezer (`Unavailable`). Tests : `DeezerClientTests`.
14. **URL d'extrait Deezer signées, valables 15 min** : gardées quelques minutes en mémoire au plus, jamais sur disque ni en base ; un échec ou une adresse périmée n'est jamais un « sans extrait ». Côté front : `.claude/rules/front/gameplay-audio.md`. Détail et tests : `.claude/rules/back/catalogue-deezer.md`.
15. **Bumps Angular partiels = `npm ci` cassé** : tous les `@angular/*` à la même version exacte, `@ngrx/signals` suit.
16. **Erreurs Deezer en HTTP 200** (quota 4, occupé 700, supprimé 800) : seul 800 est une réponse déterminée ; tout le reste donne `Unavailable`, qui **ne change jamais** `preview_status` et ne neutralise jamais un morceau. Tout appel à l'API de Deezer passe par le budget `DeezerRequestBudget` ; `catalogue-refresh` ne tourne pas au staging (même IP, même quota). Détail et tests : `.claude/rules/back/catalogue-deezer.md`.
17. **Clés Data Protection en base, chiffrées par certificat** (exigé en prod et staging) ; une clé neuve après chaque copie de base. Détail et tests : `.claude/rules/back/players-auth.md`.
18. **Série : comparer sur la date du défi, jamais sur l'heure de complétion**, et **pas de fenêtre de grâce** : à minuit UTC un défi n'accepte plus rien (409 `daily.abandoned`). Détail et tests : `.claude/rules/back/daily.md`.
20. **`Cache-Control` nginx** : bundles hashés `immutable`, le reste en `no-cache` ; en-têtes de sécurité inclus dans chaque `location` (`.claude/rules/deploy.md`).
21. **Scanners de liens dans les emails** : le lien magique et le changement d'email ne se consomment qu'au clic sur « Confirmer », jamais à l'ouverture. Tests : `MagicLinkTests`, specs `verify` / `confirm-email`.
22. **Origine de confiance sur la vérification du lien magique** (`Cors:AllowedOrigins` + `Auth:TrustedOrigins`) ; la même liste sert au contrôle d'origine des routes qui écrivent. Un port de front oublié dans l'hôte de test casse les E2E en silence. Détail et tests : `.claude/rules/back/players-auth.md`.
23. **Jamais `SameSite=None`** (cf. piège 7).
24. **Mémoire** : Workstation GC sans GC concurrent (`InSeconds.Api.csproj`) ; tout `MemoryCache` à `SizeLimit` exige une `Size` sur chaque `Set` ; caches dédiés (`DeezerCache`, `DeviceSessionStatusCache`), jamais l'`IMemoryCache` partagé.
25. **Cache Docker et horodatage du build** : `.claude/rules/deploy.md`.
26. **`caddy reload` ne suffit pas après un `git reset --hard` du Caddyfile** : `.claude/rules/deploy.md`.
27. **`X-Forwarded-For` derrière Cloudflare puis Caddy** : deux sauts à dérouler (`TrustedProxyNetworks`, `ForwardLimit = null`), sinon le rate limiting compte l'IP d'un edge Cloudflare. Tests : `ForwardedHeadersAndRateLimitingTests`.
28. **Filtre texte sur plusieurs champs** (« Artiste Titre ») : `.claude/rules/front/admin-contenu.md`.
29. **État `[LoggerMessage]` recyclé après l'appel** : un logger de test copie les propriétés au moment de l'appel (`CapturingLogger`).
30. **Lien magique ouvert dans un navigateur déjà connecté** : un compte déjà lié n'est **jamais** converti, l'adresse sans compte obtient un nouveau joueur (`AccountSignIn`). Tests : `MagicLinkTests`.
31. **Rien qui identifie un morceau avant la réponse** : ni artiste, ni titre, ni année, ni identifiant Deezer au démarrage d'une partie ; pochette et lien Deezer n'arrivent qu'avec la réponse (seule exception, voulue : l'image d'une **playlist** du Blind test maison, en petit, à qui a le lien et dans l'aperçu de ce lien, `.claude/rules/back/playlists.md` ; et l'**année** de chaque morceau du défi, sur l'image « Le défi » que le joueur choisit de partager en story, `.claude/rules/front/daily.md`) ; les stats du jour ne montrent les morceaux qu'à qui a fini (partie terminée, expirée, ou abandonnée après au moins une réponse ; abandonnée sans réponse : rien), règle partagée avec les scores du jour des groupes (`TodayReveal`). Tests : `TodayStatsTests`, `StartSessionTests`, `TodayRevealTests`, `SocialDailyScoresTests`, `SocialAccessAndRevealTests` (`Piege31_`), E2E `answers-hidden.spec.ts`.
32. **Réponse perdue sur coupure réseau** : `.claude/rules/front/daily.md`.
33. **Échec de lecture = état `error`, jamais `idle`** : `.claude/rules/front/gameplay-audio.md`.
34. **`trusted_proxies` dans le Caddyfile** : `.claude/rules/deploy.md`.
35. **Verrou du morceau en cours et plancher d'écoute** : seul le premier morceau sans réponse prend le verrou ; une réponse sous l'écoute déjà vue par le serveur est refusée. Côté front : `.claude/rules/front/gameplay-audio.md`. Détail et tests : `.claude/rules/back/gameplay.md`.
36. **Jamais le texte d'une recherche dans les journaux**, seulement sa longueur ; le tag `url.query` est absent ou masqué. Tests : `SearchTelemetryTests`, `DeezerClientTests`, `DeezerHttpLoggingTests` (`Piege36_…`).
37. **Une erreur de base ne déconnecte jamais** : la validation de l'appareil qui ne lit pas la base répond 500 ; seul un cookie réellement invalide ou révoqué est rejeté. Tests : `CookieValidationTests`, `LegacyCookieTests`.
38. **Fin de partie sur le nombre réel de morceaux du défi**, jamais sur `TracksPerChallenge` (`DailySession.Answer`). Tests : `PlaySessionTests`.
39. **Déconnexion = cet appareil seulement** ; « déconnecter les autres appareils » est une action à part. Tests : `DevicesTests`.
40. **« Écouter plus » et relecture** : `.claude/rules/front/gameplay-audio.md`.
41. **Statistiques du jour en échec** : `.claude/rules/front/daily.md`.
42. **Réponse Deezer tardive dans la fenêtre d'écoute** : `.claude/rules/front/admin.md`.
43. **Déploiement par la CI** (clé d'hôte épinglée, `prune -f` jamais `-a`, concurrency propre) : `.claude/rules/deploy.md`.
44. **Arrêt du palier calé sur le son réel**, écoute automatique une fois par morceau : `.claude/rules/front/gameplay-audio.md`.
45. **Copie presse-papier intermittente** : `.claude/rules/front/core-pwa.md`.
46. **Faux événement `playing` de Safari** : `.claude/rules/front/gameplay-audio.md`.
47. **Conditions de l'API Deezer** : usage strictement non commercial, extraits de 30 s seulement, **aucun audio ni aucune image Deezer stockés** (ni dans un cache persistant du navigateur : `ngsw-config.json` n'a aucun `dataGroups`) ; seules des métadonnées et des valeurs dérivées (forme d'onde, piège 50) sont gardées. Une capture versée au dépôt se prend pochettes masquées. Détail : [`docs/conformite/conditions-api-deezer.md`](docs/conformite/conditions-api-deezer.md).
48. **Effacement d'un joueur complet** : `AccountErasure` supprime ses données de jeu (chaque mode par `IPlayerDataContributor`), puis tout ce que Players garde de lui. **Toute nouvelle table avec une colonne `player_id` doit y entrer.** Tests : `PlayerDataTests` (lit toutes les colonnes `player_id` dans `information_schema`), `PlayerDataExportCoverageTests` (la même lecture pour l'export), `PlayersPurgeTests`, `PlayerDataCommandTests`.
49. **Le service worker garde la CSP de son installation** : toute origine tierce lue par la page doit aussi être en `connect-src`, et `Dockerfile.prod` ajoute l'empreinte de la CSP à `ngsw-worker.js` pour qu'il se réinstalle quand elle change (`.claude/rules/deploy.md`, `.claude/rules/front/core-pwa.md`).
50. **Forme d'onde calculée par l'API** (`InSeconds.Waveform`), un seul calcul à la fois, jamais d'URL signée dans un journal, rien de calculé au staging. Détail et tests : `.claude/rules/back/catalogue-deezer.md`.
51. **Seconde tentative : ce qui est trouvé se dit, jamais la bonne réponse** : une réponse refusée dit seulement si l'artiste et le titre sont trouvés ; l'état vit côté serveur et le palier annoncé devient le plancher. Détail et tests : `.claude/rules/back/daily.md`.
52. **Droits des comptes : relus en base, jamais dans le cookie** (`players.account_permissions`, cache d'une minute vidé à chaque octroi ou retrait) ; un droit est effacé avec le joueur et exporté. Détail et tests : `.claude/rules/back/players-auth.md`.
53. **Jamais zéro admin** : retirer `players.admin` au dernier compte qui l'a, ou effacer ce compte, est refusé (409 `players.last_admin`), décompte sous verrou. Détail et tests : `.claude/rules/back/players-auth.md`.
54. **Un contributeur voit le pool et le sas, jamais les décisions de l'admin** ni les voix des autres : une proposition répond toujours « reçu », un morceau qui n'est pas au vote toujours le même 404 ; seule une panne de Deezer se dit. Détail et tests : `.claude/rules/back/catalogue-contributeurs.md`.
55. **Indices : un stock pour tout le défi, un niveau que le serveur déduit** de l'écoute qu'il a vue, jamais du client, et qui se fige à la prise ; aucun point en moins ; rien n'identifie le morceau avant le clic. Côté front : `.claude/rules/front/daily.md`. Détail et tests : `.claude/rules/back/daily.md`.
56. **YouTube : un identifiant en base, le reste en mémoire** : jamais de vues, titre, chaîne ni durée de la vidéo stockés, aucun score ni tri tiré des vues, la clé jamais dans `infra.settings`, un journal ni le dépôt ; une erreur YouTube ne change jamais un candidat. Détail et tests : `.claude/rules/back/catalogue-sas.md`.
57. **Index local des suggestions : des morceaux, jamais une saisie ni le pool** : `catalogue.answer_suggestions` ne se remplit que des résultats de Deezer à la recherche publique ; ni identifiant Deezer, ni pochette, ni joueur. Détail et tests : `.claude/rules/back/catalogue-deezer.md`.
58. **Un réglage à chaud se lit à l'usage** : `IOptionsMonitor<T>.CurrentValue` au moment de s'en servir, jamais `IOptions<T>`, `IOptionsSnapshot<T>` ni une valeur copiée dans un champ. Détail et tests : `.claude/rules/back/reglages.md`.
59. **Une adresse d'extrait mène à l'extrait entier : le Daily ne donne que celle du morceau en cours** ; la suivante arrive avec la réponse. Le Blind test maison n'est pas concerné. Côté front : `.claude/rules/front/daily.md`. Détail et tests : `.claude/rules/back/daily.md`.
60. **Un défi varié, qui ne tombe jamais** : un morceau par artiste, genre et décennie ; le tirage lâche le genre, puis la décennie, l'artiste en dernier, jamais le défi ; les imposés de l'admin ne sont jamais refusés. Détail et tests : `.claude/rules/back/daily.md`.
61. **Une ligne de remplacement décidée par l'admin est verrouillée** : jamais purgée, jamais écrasée par le moteur ; les défis déjà tirés suivent la revue, sauf partie en cours ou rang déjà répondu. Côté playlists : `.claude/rules/back/playlists-sources.md`. Détail et tests : `.claude/rules/back/catalogue-remplacements.md`.

## Ce que fait l'application

Une ligne par surface ; le détail fonctionnel est dans la doc citée, les libellés dans `public/i18n/{fr,en}.json` (admin et confidentialité : `public/i18n/{admin,privacy}/`).

- **Défi du jour** (`/` pour l'accueil, qui porte aussi le résultat du jour, `/daily` pour la manche) : paliers, seconde tentative, indices (piège 55), autocomplétion, révélation, partage (texte, ou image en story), série et gels (comptes seulement). [`docs/regles-du-jeu.md`](docs/regles-du-jeu.md).
- **Historique du défi** (`/history/daily`, un jour passé, `a-reecouter`, `profil`) : calendrier du mois, réponses publiées dès le lendemain (**rien sous 5 joueurs**), morceaux ratés, profil d'oreille. Pas de mode entraînement. [`docs/regles-du-jeu.md`](docs/regles-du-jeu.md).
- **Accueil et barre du bas** (pour tout le monde, invité compris) : la carte du défi, puis la carte amis et les autres modes, branchés par `HOME_MODE_ENTRIES` ; barre Jouer, Groupes, Historique, Contribuer (pour un contributeur), Profil ou Connexion ; pied « Règles », « À propos » et réseaux. `.claude/rules/front/home.md`, `.claude/rules/front/social.md`.
- **Blind test maison** (tuile de l'accueil, `/playlists/new`, `/p/<code>`, `/history/groups`) : défis sur playlist, créés par les comptes qui y ont accès (testeurs, ou tous si `Playlists:OpenToAll`), joués par le lien. [`docs/regles-du-jeu.md`](docs/regles-du-jeu.md).
- **Live** (`/live`, en test : droit testeur et `Live:Enabled`) : monter, jouer le morceau que tous entendent au même moment, enchaîner cinq morceaux, avec les indices du défi pour la partie ; on voit qui est à bord (ses amis de groupe d'abord) et qui a répondu, puis le classement du morceau, on réagit et on vote sur le morceau après sa réponse, la partie finie montre la meilleure partie de la semaine de son groupe, sinon les meilleures du jour (pas de page de classement), et la révélation peut se faire ensemble (`Live:RevealTogether`) ; sur ordinateur, trois colonnes (classement, jeu, réactions) ; entrée « Live » tout en bas de l'accueil, avec ses amis qui y jouent, sinon le nombre de joueurs. `.claude/rules/front/live.md`.
- **Groupes et classements** (`/ranking`, `?period=today`, `/ranking/new`, `/ranking/join/<code>`) : ouverts à tout compte ; le classement d'un groupe est celui du Défi du jour (« Cette semaine », « Aujourd'hui » fermé tant que le joueur n'a pas fini son défi) ; seuls les membres d'un groupe voient ses pseudos (au Live, à part, tous les joueurs se voient) ; il n'y a pas de classement général. [`docs/regles-du-jeu.md`](docs/regles-du-jeu.md#les-groupes).
- **Contribuer** (`/contribuer`, `/contribuer/voter`, droit `catalogue.contribute`) : proposer un morceau et voter (piège 54) ; au premier accès une popup dit pourquoi, et l'accueil invite à proposer une fois le défi fait. `.claude/rules/front/contribution.md`.
- **Compte** (`/account/**`) : lien magique (alerte par email à chaque connexion à un compte existant), pseudo, changement d'email, appareils, « Tes données » (export, suppression). [`docs/conformite/rgpd.md`](docs/conformite/rgpd.md).
- **Admin** (`/admin/**`, droit `players.admin`), quatre domaines : **Pilotage** (Jour, Système, Réglages), **Jeux** (Défi, Playlists, Live), **Contenu** (À valider, Morceaux, Sources, Remplacements), **Communauté** (Joueurs, Audience, Groupes), et une recherche globale. `.claude/rules/front/admin.md`.
- **Notifications** (tout joueur, invité compris) : web push activé dans la bulle de la cloche de l'accueil (qui porte aussi le résultat du lundi des groupes, les nouvelles des défis de groupe et l'installation de l'appli), à 9 h (heure de Paris) rappel du défi (ou gel en cours, ou le lundi résultat des groupes), à 20 h « série en danger » ou veille de jalon ; l'admin voit qui a activé (Joueurs, Audience) et, depuis la fiche d'un joueur, envoie un essai ou réinitialise ses abonnements. `.claude/rules/front/account.md`, `.claude/rules/back/notifications.md`.
- **Transverse** : FR/EN, PWA (nouvelle version appliquée à un moment sûr, proposition d'installation), overlay « Service indisponible », pages `/legal`, `/privacy` et `/how-it-works` (prérendue ; le barème par défaut y est recopié), anciennes adresses redirigées en gardant la query string. `.claude/rules/front/core-pwa.md`.
- **Observabilité** : OpenTelemetry vers Grafana Cloud **en prod seulement** ; **jamais d'email, de pseudo, de réponse saisie, de cookie ni d'`Authorization` dans la télémétrie** (testé : `LogParameterRulesTests` refuse un paramètre ou un emplacement de journal qui porte un tel nom, `PlayerDataLogsTests` lit les journaux d'un parcours complet). Tableaux dans `deploy/grafana/` : renommer une métrique ou un texte de journal qu'ils lisent les vide (`GrafanaDashboardsTests` refuse une métrique `inseconds_*` ou un texte de journal que les tableaux lisent et que le code ne déclare plus).

## Reste à faire et décisions

- Reste à faire : [`docs/taches.md`](docs/taches.md).
- Décisions déjà prises et leur raison (pas de mot de passe, monolithe modulaire, Wolverine, Hangfire, élément audio HTML…) : [`docs/architecture/decisions.md`](docs/architecture/decisions.md). **À lire avant de proposer une fonctionnalité**, pour ne pas rediscuter une décision prise.
