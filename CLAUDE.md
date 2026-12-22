# CLAUDE.md - InSeconds

InSeconds est un blind test musical quotidien. Chaque jour (jour UTC), tout le monde a le même défi de N morceaux (`Daily:TracksPerChallenge`, 5). La lecture démarre au palier le plus court (0,5 s), et le joueur peut prolonger l'écoute avant de proposer artiste et titre : moins il a écouté, plus il marque. On joue en invité, le compte est optionnel (lien magique). Le droit « testeur » (`players.tester`) réserve à une liste de comptes les modes en test. Prod : `https://inseconds.cc` (API `https://api.inseconds.cc`). Staging : `https://dev.inseconds.cc`. La page de rebond GitHub Pages (`oasis35.github.io/InSeconds`) a été retirée : ne pas la recréer.

## Où est le savoir

| Où | Quoi | Chargé |
|---|---|---|
| ce fichier | ce qui sert à toute tâche : règles dures, conventions, index des pièges | toujours |
| [`src/back/CLAUDE.md`](src/back/CLAUDE.md), [`src/front/CLAUDE.md`](src/front/CLAUDE.md) | commandes, structure, recettes, conventions de test de chaque côté | dès qu'on lit un fichier du dossier |
| `.claude/rules/**/*.md` | le savoir d'un module, d'un domaine ou du déploiement (invariants, pièges, où regarder), avec leurs `paths` | seulement quand on lit un fichier qui correspond |
| [`docs/`](docs/README.md) | règles du jeu, exploitation, conformité, décisions | à la demande |

Une règle vit à un seul endroit : ailleurs, on y renvoie. Ces fichiers décrivent le code tel qu'il est, sans historique (git le garde ; `docs/historique/` résume les grands chantiers). Une PR qui change une règle ou un piège met à jour le fichier qui le porte ; le job CI `doc-coherence` refuse une citation devenue fausse (test, spec, chemin, lien, glob `paths`, numéro du prochain piège).

## Stack

.NET 10, Wolverine, EF Core, PostgreSQL 17, Hangfire (monolithe modulaire) ; Angular 22 zoneless, NgRx SignalStore, Tailwind v4, Chart.js (graphiques de l'admin, par la seule façade `ui/charts`), élément `Audio` HTML, PWA. Hébergé sur un VPS OVH (Debian 13), conteneurs Docker derrière Caddy et Cloudflare.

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
.github/        workflows (ci.yml, staging-db-copy.yml), actions (stop-run, vps-ssh), modèle de brief, dependabot
deploy/         infra (Postgres partagé, sauvegardes), caddy, grafana (tableaux JSON), vps (deploy.sh, smoke-test.sh, copie prod → staging)
docs/           sommaire dans docs/README.md
src/back/       InSeconds.slnx : Api (modules), Infrastructure, Deezer, Waveform, YouTube, Api.Testing, tests/
src/front/InSeconds.Client/   l'app Angular
docker-compose.yml (Postgres local), docker-compose.staging.yml, docker-compose.prod.yml
```

## Architecture back

Une API (`InSeconds.Api`) découpée en modules (`Modules/<Module>/`), chacun avec son schéma :

| Module | Rôle | Genre |
|---|---|---|
| `Players` | invités, comptes, appareils, cookie, lien magique, rôle admin, droits RGPD | noyau |
| `Catalogue` | le pool de morceaux, leurs métadonnées Deezer, l'état de l'extrait, le sas « À valider », les thèmes | noyau |
| `Social` | groupes entre amis, classements du Défi du jour dans les groupes | noyau |
| `Gameplay` | la mécanique d'un morceau (manche, correction, tirage) : logique pure, ni table ni route | partagé |
| `Daily` | le défi du jour, parties, score, série et gels, statistiques, admin du jeu | mode |
| `Playlists` | les défis sur playlist Deezer (le « Blind test maison », en test) : tables, tirage, réglages, effacement et export du créateur, création d'un défi et nouveau tirage (`POST /api/playlists`, `POST /api/playlists/{code}/redraw`, droit testeur), titres indisponibles d'une playlist pour son seul créateur (`GET /api/playlists/{code}/unavailable`), jeu par le lien (lire et extraits publics ; parties serveur d'un joueur, invité compris, avec les mêmes règles que le Daily) et signalement d'un problème par mail à l'éditeur (`POST /api/playlists/{code}/report`, compte créateur, rien en base) | mode |

Couches d'un module : `Domain/` (entités, politiques, store), `Application/` (endpoints, handlers, ports de lecture), `Persistence/` (EF), `Contracts/` (ce que les autres modules ont le droit d'utiliser ). Projets autour : `InSeconds.Infrastructure` (email, observabilité, proxies, rate limiting, CORS, en-têtes ; ne connaît ni l'API ni les modules), `InSeconds.Deezer` (client Deezer en sept ports, avec cache ; ne connaît rien d'autre), `InSeconds.Waveform` (décode un extrait MP3 en forme d'onde ; ne connaît rien d'autre), `InSeconds.YouTube` (client YouTube Data avec cache des détails, une clé d'API ; ne connaît rien d'autre), `InSeconds.Api.Testing` (hôte de test : faux email, faux Deezer, faux YouTube, routes `/api/e2e`, documents OpenAPI ; jamais dans l'image de prod). Contrats entre modules : [`docs/architecture/contrats-entre-modules.md`](docs/architecture/contrats-entre-modules.md).

### Règles dures (vérifiées en CI)

- **Frontières** (`ArchitectureTests`, NetArchTest) : un module n'utilise des autres que leurs `Contracts/`. Un noyau ne connaît aucun mode : un mode **implémente** un contrat du noyau (`IPlayerDataContributor`, `ITrackUsage`, `IMemberScoreSource`, `IAccountCreationHook`, `IPlaylistSearchListener`), sans exception. Deux modes ne se voient pas. Le dossier `InSeconds.Api/Infrastructure` ne connaît aucun module, sauf les points d'entrée nommés (`ApiComposition`, `WolverineSetup`, `PlayerDataCommand`). Pas de navigation EF entre modules : des identifiants, et des clés étrangères déclarées par le nom du type.
- **Schémas** : rien dans `public` (vide), chaque entité déclare son schéma, noms en snake_case.
- **Horloge** : jamais `DateTime.UtcNow`/`Now`/`Today` (ni `DateTimeOffset`) dans `InSeconds.Api` : `TimeProvider` ou `IGameCalendar` (`ClockUsageTests`).
- **Ports nommés** par l'intention (`IPlayerStore`, `ICatalogueQueries`…), jamais de repository générique.
- **Endpoints Wolverine.Http** en étapes `LoadAsync` / `Validate` / `Post`, validation FluentValidation, **jamais de `SaveChangesAsync` dans un handler** (transaction Wolverine, outbox dans `messaging` ; exceptions listées dans `HandlerRulesTests`) et **jamais d'`IResult`** (`[EmptyResponse]` pour un 204). Toute route `/api/admin*` reçoit la policy Admin automatiquement.
- **Code Wolverine généré commité** (`Internal/Generated`) : après tout changement de handler ou d'endpoint, `rm -rf InSeconds.Api/Internal/Generated && dotnet run --project InSeconds.Api -- codegen write`, **avant de lancer les tests** (ils relisent ce code). Périmé : le job `back-checks` échoue et l'API refuse de démarrer au staging.
- **Erreurs** : ProblemDetails avec `code` stable (`module.raison`, ex. `daily.already_played`) et `traceId`. **Ne jamais renommer un code publié** (le front les traduit).
- **Tests** : `Assert` de xUnit (pas de FluentAssertions) ; une base neuve par classe de tests d'intégration (Testcontainers, copie d'une base modèle migrée). Un piège qui touche le code garde un test nommé, cité dans sa ligne (`PiegeNN_…` pour un nouveau).

### Réglages (`infra.settings`)

Une ligne par réglage : `key` = chemin de configuration complet, `value` en `jsonb`, lus par `IOptionsMonitor<T>` : **tout est relu à chaud**. Écrire : `SettingsStore.SetAsync(key, value)`. Ajouter un réglage = une propriété dans les options du module avec sa valeur par défaut (aucune ligne en base). **Pas de valeur initiale sur une liste ou un dictionnaire** (le binder ajoute aux éléments lus : le défaut va dans une propriété `Effective…`) et **pas de clé de dictionnaire décimale** (le binder laisse le dictionnaire vide sans erreur). L'API refuse de démarrer si les réglages sont incohérents (`DailyOptionsStartupCheck`). Tableau des clés et défauts : `.claude/rules/back/reglages.md` ; leur sens pour le joueur : [`docs/regles-du-jeu.md`](docs/regles-du-jeu.md).

### Tâches planifiées (Hangfire, schéma `jobs`)

| Tâche | Cron prod (UTC) | Rôle |
|---|---|---|
| `catalogue-refresh` | `0 23 * * *`, jamais au staging (piège 16) | recontrôle extrait, rang et album du pool, formes d'onde manquantes, genres |
| `catalogue-purge-suggestion-index` | `30 3 * * *` | purge de l'index local des suggestions de réponse : les morceaux que Deezer n'a plus renvoyés depuis `Catalogue:SuggestionIndex:RetentionDays` (90) jours, puis les plus anciens au-delà de `MaxEntries` (200 000) ; puis les remplacements d'extraits actifs pas lus depuis `Catalogue:Substitution:DormantDays` (730 par défaut), un couple refusé étant gardé |
| `catalogue-youtube-clips` | `15 8 * * *`, en pause au staging (cron mort) | chaque nuit, juste après la remise à zéro du quota YouTube (minuit heure du Pacifique, 8 h UTC l'hiver) : cherche chez YouTube le clip des candidats lus sans clip noté (puis les introuvables à retenter), s'arrête sur « quota épuisé » (porte en mémoire jusqu'à minuit heure du Pacifique), puis relit en un seul `videos.list` les clips notés pas vérifiés depuis `Catalogue:Youtube:CheckIntervalDays` jours : un clip disparu perd son identifiant et son état (le candidat est de nouveau cherché), une panne ou un quota épuisé ne change rien ; interrupteurs `Catalogue:Youtube:Enabled` et `FindClipsEnabled` fermés par défaut, sans clé : rien n'est fait |
| `daily-generate-challenge` | `0 0 * * *` | le défi du jour ; pool insuffisant : réessai toutes les 10 min pendant 24 h |
| `daily-close-day` | `5 0 * * *` | expire les parties restées en cours, fige les stats de la veille et avant |
| `playlists-purge-challenges` | `40 3 * * *` | marque clos les défis de groupe périmés, puis supprime les défis sur playlist sans partie depuis `Playlists:PurgeAfterDays` (90 jours : la dernière partie, sinon la création), avec leurs morceaux et leurs parties |
| `players-purge-expired-tokens` | `35 3 * * *` | durées de conservation RGPD (jetons expirés, appareils à 91 jours, comptes inactifs à 3 ans, jamais un admin) |

Au staging, les trois purges tournent 30 min après la prod (même Postgres, jamais en même temps) ; entre minuit et 0 h 30, le défi du staging se génère au premier « Commencer ». La suggestion de morceaux (« Lancer maintenant » de Sources), « Relire les fans » (Sources) et « Revérifier » (Morceaux) ne sont plus des tâches mais des boutons de l'admin. Lancer une tâche à la main : tableau de bord `/jobs` (admin seulement).

## Architecture front

Angular 22 standalone **zoneless** (la détection ne part que des signals, des événements du template ou d'un `markForCheck()`), NgRx SignalStore, ngx-translate (FR/EN), CDK Dialog, GSAP (par la seule façade `ui/motion`), Vitest en mode navigateur. Domaines calqués sur les modules : `account`, `contribution`, `playlists` (la tuile « Blind test maison » de l'accueil et l'écran de création `/playlists/new`, pour l'instant), `gameplay` (la manche, partagée par les modes), `home` (l'accueil et ses emplacements : la carte du défi fournie par `daily`, les cartes des autres modes), `daily`, `social`, `admin`, plus `core/` (transverse) et `ui/` (kit visuel), chacun en couches `domain/` (TypeScript pur), `data-access/` (stores, adaptateurs), `feature/` (pages), `ui/` (présentation).

- **Frontières** (`npm run lint:arch` : Sheriff, `check-pure-domain.mjs` et `check-home-split.mjs`, qui garde l'accueil (`home` et la carte du jour de `daily`) sans la manche, et `check-conventions.mjs` : `OnPush`, pas de hex dans un template, un `.spec.ts` par composant, `Dialog` seulement par `ModalService`) : `ui` n'importe que `ui`, `core` n'importe aucun domaine, seul `data-access` importe les clients générés, `gameplay` et `home` n'importent aucun mode, `domain/` sans Angular ni RxJS. Dépendances permises entre domaines : `DOMAIN_DEPENDENCIES` de `sheriff.config.ts`.
- **Un client NSwag par module, plus `admin`** (`src/app/api/<module>/api.generated.ts`, fichier généré commité). Après un changement d'endpoint : régénérer le document OpenAPI côté back, puis `npm run generate-api`, et commiter les deux (job CI `api-clients`).
- **Erreurs** : `ERROR_MESSAGE_KEYS` (`core/errors/error-messages.ts`) est la seule table code → message ; un code inconnu s'affiche avec son `traceId`. Erreurs JS et 5xx remontées à `POST /api/client-errors` ; les violations CSP vont à `/api/csp-reports`, envoyées par le navigateur.
- **Conventions** : un composant = un dossier à son nom, `OnPush`, `input()`/`output()`, écouteurs globaux dans `host: {}`, `TranslatePipe` dans chaque composant qui affiche du texte, un `.spec.ts` pour tout nouveau composant. État des stores en lecture seule, modifié par leurs méthodes, et un nom d'état n'est jamais celui d'une méthode. Modales **uniquement** par `ModalService` (avec `injector: inject(Injector)`), boutons par `appButton`. Couleurs par `var(--…)` (jamais de hex dans un template). Durées par `appSeconds` / `formatSeconds` (« 0,5 s » en français).
- **Mobile first** : tout écran se pense d'abord pour un téléphone. Direction artistique (une couleur = un sens, néon sobre, une seule tuile de focus par écran) : `.claude/rules/front/direction-artistique.md`, que `gardien-da` applique.

## Modèle de données

Base `inseconds` en prod, `inseconds_staging` au staging, un schéma par module, `public` vide.

| Schéma | Tables |
|---|---|
| `players` | `players`, `accounts` (`email` et `pseudo` en `citext` uniques), `account_permissions` (droits des comptes : `players.admin`, `players.tester`, `catalogue.contribute`), `device_sessions`, `legacy_tokens` (reprise des anciens cookies, à retirer), `auth_tokens` |
| `catalogue` | `tracks`, `candidates` (sas « À valider », jamais tiré), `candidate_proposals` (historique des propositions des contributeurs), `candidate_votes` et `candidate_vote_history` (vote des contributeurs sur les candidats), `followed_playlists` (playlists Deezer suivies par les suggestions), `answer_suggestions` (l'index local de l'autocomplétion : artiste, titre, rang, dernier passage ; aucun joueur, piège 57), `deezer_substitutions` (le remplacement d'un titre Deezer sans extrait par une version jouable : ids et métadonnées des deux, ISRC, type, origine, statut ; aucun joueur), `genres`, `track_genres`, `themes`, `track_themes` |
| `daily` | `challenges` (avec les règles figées à sa génération : seconde tentative, indices), `challenge_tracks`, `forced_tracks` (morceaux imposés par l'admin au défi de demain), `sessions` (0 en cours, 1 terminée, 2 abandonnée, 3 expirée), `answers`, `streaks`, `challenge_day_stats` |
| `social` | `groups`, `group_members` |
| `playlists` | `group_challenges` (un défi proposé à un groupe : défi, groupe, dates ; aucun joueur), `playlist_challenges` (défi : code du lien, créateur, playlist, graine, `hand_made` pour une playlist composée à la main, `playable_tracks` et `announced_tracks` : deux nombres du tirage, pour le total affiché, le « i » et les nouveaux titres), `playlist_challenge_tracks` (les morceaux figés : ids Deezer, artiste, titre, pochette, date où Deezer l'a dit sans extrait ; jamais d'audio), `playlist_sources` (la taille annoncée, le nombre de jouables et de muets, l'empreinte et l'accessibilité des playlists Deezer et Spotify déjà lues : `playlist_id` seul, aucun joueur ; revérifiées à l'ouverture de « Tes playlists »), `refresh_runs` et `refresh_run_changes` (le journal des vérifications d'une playlist : seulement ce qui change, par `playlist_id`, aucun joueur ; purgé à 180 jours et avec la playlist), `playlist_pool_additions` (les morceaux Deezer qu'un créateur ajoute à la main : à la place des perdus d'une playlist Spotify, ou tous les morceaux d'une playlist composée à la main ; ids et métadonnées Deezer, empreinte du morceau remplacé, état de l'extrait : inconnu, jouable ou muet), `play_sessions` (statut 0 en cours, 1 terminée, 2 abandonnée) et `play_answers` (la partie d'un joueur sur un défi : verdicts et scores, jamais le texte saisi) |
| `infra` | `settings`, `data_protection_keys`, `backup_runs`, `deezer_cache` (second niveau du cache des playlists Deezer, sans donnée de joueur), `__ef_migrations_history` |
| `messaging` / `jobs` | Wolverine / Hangfire, créées par eux au démarrage (pas par les migrations) |
| `extensions` | `citext` (ce schéma doit être dans le `search_path`) |

- **L'usage d'un morceau** (dernière date, nombre, cooldown) n'est pas stocké : il se calcule sur les `challenge_tracks`. Cooldown du Daily = ⌊ morceaux jouables × `Daily:TrackCooldownPoolPercent` ÷ `Daily:TracksPerChallenge` ⌋ jours.
- **Statistiques** : un jour terminé (la veille et avant) est figé dans `challenge_day_stats` par `daily-close-day` à 0 h 05 UTC ; seul le jour même reste calculé en direct (piège 18).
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
- **Prod** : push sur `main` → « CI OK » → job `deploy` → `deploy/vps/deploy.sh` (migrations par `--migrate-only` avant de remplacer les conteneurs, test de fumée). **Staging** : push sur `env/staging` → `deploy-staging`, `ASPNETCORE_ENVIRONMENT=Staging` (jamais `Development` ni `Testing` : l'API est publique), base copiée de la prod et anonymisée, tous les emails redirigés.
- La CI ne touche **jamais** `deploy/infra` ni `deploy/caddy` (déploiement manuel).
- **Promouvoir un admin** : SQL manuel uniquement (piège 5).

## Conventions Git

- **Author ET committer de chaque commit : `Clément <clement.rageau@gmail.com>`, jamais Claude.** `--author` seul ne suffit pas (le committer retombe sur la config git) : poser les deux par les variables de la commande, `GIT_AUTHOR_NAME="Clément" GIT_AUTHOR_EMAIL="clement.rageau@gmail.com" GIT_COMMITTER_NAME="Clément" GIT_COMMITTER_EMAIL="clement.rageau@gmail.com" git commit …`, jamais par `git config`. Vérifier : `git log --format='%an <%ae> | %cn <%ce>' -1`.
- **Jamais de ligne `Co-Authored-By`**, jamais de tiret cadratin (U+2014) dans le dépôt, les commits ou les PR.
- Commits atomiques, messages en français ou en anglais.
- Un commit déjà poussé avec un mauvais committer se corrige par `git filter-branch --env-filter …` sur la plage concernée (jamais `rebase -i`), puis `git push --force-with-lease` sur la branche de travail, jamais sur `main`.

Hooks (`.claude/hooks/*.mjs`, branchés dans `.claude/settings.json`, détail et ajout d'un hook : `.claude/hooks/README.md`, tests : `node --test .claude/hooks/tests/hooks.test.mjs`, joués en CI par le job `forme`) : `shell-guard` (seul hook des commandes Bash et PowerShell, qui enchaîne les quatre suivants et refuse un git PowerShell qu'il ne sait pas lire), `protected-branches` (refuse commit, merge et push vers `main` ou `env/staging`), `commit-identity` (refuse un author, un committer ou une ligne `Co-Authored-By` hors règle), `lint-before-commit` (`git diff --check`, `dotnet format whitespace` sur les `.cs` touchés ; code Wolverine généré et migrations EF : marqueurs de conflit seulement, sans `dotnet format` ; `npm run lint:arch` si le front est touché), `no-em-dash`, `grafana-reminder` (rappel quand un texte lu par un tableau Grafana disparaît d'un `.cs`), `codegen-reminder` (rappel du code Wolverine, du document OpenAPI et du client NSwag après un changement d'endpoint ou de handler), `session-start` (branche courante, alerte sur `main` ou `env/staging`). Un hook qui plante laisse passer. En session cloud, les hooks peuvent ne pas se déclencher : appliquer leurs règles à la main (identité par les variables `GIT_*`, aucune ligne `Co-Authored-By`, aucun tiret cadratin, `npm run lint:arch` et `dotnet format whitespace` avant de commiter) ; le job CI `forme` refuse de toute façon une identité, un `Co-Authored-By`, un tiret cadratin ou l'adresse du VPS.

Skills de projet (`.claude/skills/`, à suivre quand la tâche correspond) : `nouvel-endpoint`, `migration-ef`, `nouveau-reglage`, `e2e-local`, `pr-staging`, `promotion-prod` (sur demande explicite seulement), `memes-instagram` (communication Instagram).

Sous-agents (`.claude/agents/`, lecture seule) : `relecteur-pr` **avant de sortir une PR du brouillon ou de la dire prête**, `gardien-code` dès qu'un module, une couche ou un port est touché, `gardien-da` pour un écran ou un style, `gardien-rgpd` pour un journal, une table avec `player_id`, l'export ou l'effacement. Leurs constats se traitent dans la même PR. Un sous-agent qui n'est pas listé sous son nom (session cloud) se remplace par un agent générique qui lit `.claude/agents/<nom>.md`. Une règle qui change ici change aussi dans l'agent ou le hook qui la porte.

## CI et règles de push

`.github/workflows/ci.yml` (push sur toutes les branches). Détail des jobs, des durées et de Dependabot : [`docs/exploitation/ci.md`](docs/exploitation/ci.md).

- **« CI OK »** est le seul check exigé ; **tout nouveau job doit entrer dans ses `needs`**. `deploy` et `deploy-staging` l'attendent.
- Seuls tournent les jobs des zones touchées par rapport à `env/staging` (back, front, E2E et clients pour l'un ou l'autre, rien pour la doc et `.claude/`, hors les jobs `forme` et `doc-coherence` qui tournent toujours), tout sur `main` et `env/staging`. Sur une branche de travail, le premier job en échec annule le run, et chaque push annule le run précédent : regrouper les corrections et laisser un run aller au bout avant de dire « CI verte ».
- Les tests d'intégration sont répartis en quatre jobs par dossier (`GROUP_1` à `GROUP_3` dans `ci.yml`, le reste au quatrième) : renommer un de ces dossiers casse le job.
- Avant de pousser : migration EF générée après un changement d'entité, code Wolverine régénéré, clients NSwag régénérés, `npm run build` et `npm run lint:arch` verts. Une erreur de format ou de lint se corrige en local, jamais en désactivant un check. Les avertissements SonarCloud se traitent dans la même PR (un fichier généré s'exclut dans l'UI SonarCloud).
- **Bumps Angular** : tous les `@angular/*` et `@ngrx/signals` dans la même PR (piège 15).

## Conventions .NET

Solutions `.slnx` ; `global.json` en `rollForward: latestFeature`, qui fixe aussi le lanceur Microsoft.Testing.Platform (`dotnet test --solution …`) ; versions dans `Directory.Packages.props`, avertissements en erreurs ; `net10.0`, nullable et implicit usings.

## Pièges connus

Les numéros sont stables : le code et les tests y renvoient (`PiegeNN_…`, « piège NN »). Un numéro absent est un piège retiré, jamais repris : le prochain piège prend le 61 (récit des pièges 1 à 47 : `git show b38825d:CLAUDE.md`). Le corps d'un piège vit ici s'il est transverse, sinon dans le fichier de règles indiqué.

2. **Healthcheck PostgreSQL** (`pg_isready` dans le conteneur) : `.claude/rules/deploy.md`.
5. **Admin = le droit `players.admin`** de `players.account_permissions` (plus de colonne `is_admin`), **octroyé en SQL manuel uniquement**, jamais par le code ni par l'écran (qui ne sait que le retirer, avec confirmation) ; relu en base par `DeviceSessionValidator` (cache d'une minute), jamais écrit dans le cookie. La policy `Admin` protège `/api/admin*` et `/jobs` (`Security/SecurityTests`). Tests : `Piege5_…` dans `CookieValidationTests` et `SecurityRulesTests`. Il en reste toujours un : piège 53.
7. **Cookie same-site, jamais `SameSite=None`** : front et API sont same-site ; `__Host-inseconds` en `Lax; Secure; HttpOnly` en prod et staging, `inseconds` en `Strict` en dev et test (`AuthSetup`). `None` fait purger le cookie par Safari (ITP). Le piège 23 en est le corollaire. Sûr par défaut : seuls Development et Testing sortent un cookie sans `Secure`, tout autre environnement (nom inattendu compris) est `Secure` (alerte CodeQL `cs/web/cookie-secure-not-set`). Tests : `Piege7_…` dans `GuestTests` (staging et production) et `AuthSetupTests`.
8. **Réglages lus en base au démarrage** : seuls « base, schéma ou table absents » sont tolérés ; toute autre erreur SQL empêche le démarrage. Rechargés juste après les migrations.
9. **E2E : `dotnet run` sans `--no-launch-profile` impose `Development`** : toujours `--no-launch-profile` pour l'hôte de test en `Testing`.
10. **E2E : ports** (5175/5176 en CI, 5177/5178 en local) : `.claude/rules/front/e2e.md`.
11. **Tests d'intégration : Docker requis**, un conteneur pour la suite, une base par classe ; `ApiFactory.DisposeAsync` vide les pools Npgsql, sinon la suite atteint la limite de connexions.
13. **Jamais de `catch {}` nu côté Deezer** : `OperationCanceledException` n'est relancée que si l'annulation vient de l'appelant ; un délai interne du `HttpClient` est un échec de Deezer (`Unavailable`). Tests : `DeezerClientTests`.
14. **URL d'extrait Deezer signées, valables 15 min** : le serveur ne garde une adresse en mémoire (jamais sur disque) que tant qu'il lui reste au moins 12 minutes de validité, lues dans l'adresse elle-même (`hdnea=exp=…`, `PreviewUrlCache`), 5 minutes au plus, une seule demande par morceau à la fois ; sans date lisible, rien n'est gardé, et jamais un « sans extrait » ni un échec. Côté front, une adresse qui expire dans la minute et demie est renouvelée avant d'être jouée, et un échec sur une adresse périmée se relance seul jusqu'à trois fois (`.claude/rules/front/gameplay-audio.md`). Tests : `PreviewUrlCacheTests` (`Piege14_…`), `DeezerCacheTests`, `DailyEdgeCasesTests` (de bout en bout, mémoire coupée), `track-round.store.spec.ts`, `preview-signature.spec.ts`, E2E `audio-error.spec.ts`.
15. **Bumps Angular partiels = `npm ci` cassé** : tous les `@angular/*` à la même version exacte, `@ngrx/signals` suit.
16. **Erreurs Deezer en HTTP 200** (quota 4, occupé 700, supprimé 800) : seul 800 est une réponse déterminée (`Missing` / `NotFound`) ; tout le reste donne `Unavailable`, qui **ne change jamais** `preview_status` et ne neutralise jamais un morceau. `catalogue-refresh` espace ses lots et ne tourne pas au staging (même IP, même quota). Tests : `DeezerRequestBudgetTests` (`Piege16_…`), `DeezerMetricsTests`, `IpCapLimiterTests`, `IpCapEndpointsTests`. Métriques `inseconds_deezer_*` et journaux 1228 et 1229 pour surveiller le quota et la mémoire des adresses (`.claude/rules/back/catalogue-deezer.md`). **Budget d'appels** : tous les appels à l'API de Deezer passent par `DeezerRequestBudget` (35 par 5 s en prod, 10 au staging, 14 en file d'attente, réglages `Deezer:Request…`, interrupteur `Deezer:RequestBudgetEnabled`) ; au-delà l'appel échoue tout de suite en `Unavailable` (503, jamais un morceau neutralisé), et le démarrage d'une partie a un plafond de 300 par 10 min et par IP (`IpCap`). Tests : `DeezerClientTests`, `TrackTests`, `RefreshPreviewsTests`, `PlayPlaylistChallengeTests` (`Piege16_…`).
17. **Clés Data Protection en base, chiffrées par certificat** (`secrets/dataprotection.pfx`, exigé en prod et staging) ; une clé neuve après chaque copie de base (`--rotate-data-protection-key`). Tests : `DataProtectionTests` (`Piege17_…` pour la rotation).
18. **Série : comparer sur la date du défi, jamais sur l'heure de complétion**, et **pas de fenêtre de grâce** : à minuit UTC un défi n'accepte plus rien (409 `daily.abandoned`), sinon on lirait les réponses de la veille, publiées à ce moment-là, pour les saisir ; la veille est figée à 0 h 05 par la tâche de nuit, après l'expiration des parties en cours. Tests : `StreakTests`, `PlaySessionTests`, `DayStatsSnapshotTests`, `StartSessionTests` (`Piege18_…`).
20. **`Cache-Control` nginx** : bundles hashés `immutable`, le reste en `no-cache` ; en-têtes de sécurité inclus dans chaque `location` (`.claude/rules/deploy.md`).
21. **Scanners de liens dans les emails** : le lien magique et le changement d'email ne se consomment qu'au clic sur « Confirmer », jamais à l'ouverture. Tests : `MagicLinkTests`, specs `verify` / `confirm-email`.
22. **Origine de confiance sur la vérification du lien magique** (seul `POST` public qui pose un cookie à partir d'un secret) : `Origin` ou l'autorité exacte du `Referer` dans `Cors:AllowedOrigins` + `Auth:TrustedOrigins`. Un port de front oublié dans l'hôte de test casse les E2E en silence ; la même liste sert au contrôle d'origine des routes qui écrivent (`Security:OriginCheck:Mode`, `Observe` par défaut : journal 1120, `Enforce` : 403). Tests : `MagicLinkTests`, `TrustedOriginsTests`.
23. **Jamais `SameSite=None`** (cf. piège 7).
24. **Mémoire** : Workstation GC sans GC concurrent (`InSeconds.Api.csproj`) ; tout `MemoryCache` à `SizeLimit` exige une `Size` sur chaque `Set` ; caches dédiés (`DeezerCache`, `DeviceSessionStatusCache`), jamais l'`IMemoryCache` partagé.
25. **Cache Docker et horodatage du build** : `.claude/rules/deploy.md`.
26. **`caddy reload` ne suffit pas après un `git reset --hard` du Caddyfile** : `.claude/rules/deploy.md`.
27. **`X-Forwarded-For` derrière Cloudflare puis Caddy** : deux sauts à dérouler (`TrustedProxyNetworks`, `ForwardLimit = null`), sinon le rate limiting compte l'IP d'un edge Cloudflare. Tests : `ForwardedHeadersAndRateLimitingTests`.
28. **Filtre texte sur plusieurs champs** (« Artiste Titre ») : `.claude/rules/front/admin.md`.
29. **État `[LoggerMessage]` recyclé après l'appel** : un logger de test copie les propriétés au moment de l'appel (`CapturingLogger`).
30. **Lien magique ouvert dans un navigateur déjà connecté** : un compte déjà lié n'est **jamais** converti, l'adresse sans compte obtient un nouveau joueur (`AccountSignIn`). Tests : `MagicLinkTests`.
31. **Rien qui identifie un morceau avant la réponse** : ni artiste, ni titre, ni année, ni identifiant Deezer au démarrage d'une partie ; pochette et lien Deezer n'arrivent qu'avec la réponse (seule exception, voulue : l'image d'une **playlist** du Blind test maison, en petit, à qui a le lien, `.claude/rules/back/playlists.md`) ; les stats du jour ne montrent les morceaux qu'à qui a fini (partie terminée, expirée, ou abandonnée après au moins une réponse ; abandonnée sans réponse : rien), règle partagée avec les scores du jour des groupes (`TodayReveal`). Tests : `TodayStatsTests`, `StartSessionTests`, `TodayRevealTests`, `SocialDailyScoresTests`, `SocialAccessAndRevealTests` (`Piege31_`), E2E `answers-hidden.spec.ts`.
32. **Réponse perdue sur coupure réseau** : `.claude/rules/front/daily.md`.
33. **Échec de lecture = état `error`, jamais `idle`** : `.claude/rules/front/gameplay-audio.md`.
34. **`trusted_proxies` dans le Caddyfile** : `.claude/rules/deploy.md`.
35. **Verrou du morceau en cours et plancher d'écoute** : le morceau en cours est le premier sans réponse, un autre ne prend pas le verrou (409 `daily.track_lock_not_released`) ; l'écoute garde le maximum vu par le serveur, une réponse sous ce plancher est refusée (400 `daily.listened_duration_below_verified_minimum`). Une écoute que le serveur n'a pas reçue (hors réseau) reste sur l'appareil et compte à la reprise : `.claude/rules/front/gameplay-audio.md`. Tests : `PlaySessionTests`, `UnitTests/Gameplay`.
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
47. **Conditions de l'API Deezer** : usage strictement non commercial, extraits de 30 s seulement, **aucun audio ni aucune image Deezer stockés** (ni dans un cache persistant du navigateur : `ngsw-config.json` n'a aucun `dataGroups`) ; seules des métadonnées et des valeurs dérivées (forme d'onde, piège 50) sont gardées. Les captures de `docs/**/maquettes/` se prennent pochettes masquées. Détail : [`docs/conformite/conditions-api-deezer.md`](docs/conformite/conditions-api-deezer.md).
48. **Effacement d'un joueur complet** : `AccountErasure` supprime ses données de jeu (chaque mode par `IPlayerDataContributor`), puis tout ce que Players garde de lui. **Toute nouvelle table avec une colonne `player_id` doit y entrer.** Tests : `PlayerDataTests` (lit toutes les colonnes `player_id` dans `information_schema`), `PlayerDataExportCoverageTests` (la même lecture pour l'export), `PlayersPurgeTests`, `PlayerDataCommandTests`.
49. **Le service worker garde la CSP de son installation** : toute origine tierce lue par la page doit aussi être en `connect-src`, et `Dockerfile.prod` ajoute l'empreinte de la CSP à `ngsw-worker.js` pour qu'il se réinstalle quand elle change (`.claude/rules/deploy.md`, `.claude/rules/front/core-pwa.md`).
50. **Forme d'onde calculée par l'API** (`InSeconds.Waveform`, MPEG-1 44,1 kHz) : un seul calcul à la fois (verrou consultatif 474), extrait remplacé détecté au nom de fichier, téléchargement limité à `*.dzcdn.net` et 3 Mo, jamais d'URL signée dans un journal, rien de calculé au staging (la copie de la prod apporte les formes). Détail : `.claude/rules/back/catalogue-deezer.md`.
51. **Seconde tentative : ce qui est trouvé se dit, jamais la bonne réponse** : une réponse refusée pour une seconde tentative dit seulement si l'artiste et le titre sont trouvés (`artistCorrect`, `titleCorrect`, deux pastilles ✓ / ✕ dans le champ, pour que le joueur ne change pas ce qui était juste), jamais la bonne réponse, le nom du morceau, la pochette ni un score ; elle est définitive à la seconde, le palier annoncé devient le plancher, l'état (`current_failed_attempts`, `current_artist_found`, `current_title_found`) vit côté serveur et se retrouve à la reprise. Réglage `Daily:RetryScorePercent`. Détail : `.claude/rules/back/daily.md`. Tests : `SecondAttemptTests` (`Piege51_…`), `DailyScoringAndRulesTests`, `track-round.spec.ts`, `answer-input.component.spec.ts`.
52. **Droits des comptes : relus en base, jamais dans le cookie** : `players.account_permissions` (clé `module.droit`) se lit avec l'appareil (cache d'une minute, vidé tout de suite par `ForgetPlayer` à chaque octroi ou retrait) ; les claims sont reconstruits à chaque requête. Un droit est effacé avec le joueur (clé étrangère `RESTRICT`, supprimé avant lui) et exporté ; un nouveau compte au même pseudo n'hérite de rien. Le rôle admin reste à part (piège 5). Détail : `.claude/rules/back/players-auth.md`. Tests : `PermissionsTests` (`Piege52_…`), `PermissionPolicyTests`, `DeviceSessionValidatorTests`.
53. **Jamais zéro admin** : retirer `players.admin` au dernier compte qui l'a, ou effacer ce compte (bouton du profil, `--delete-player` ; la purge des inactifs ignore déjà les admins), est refusé (409 `players.last_admin`, `--delete-player` sort avec le code 3). Le décompte se fait sous un verrou consultatif de transaction, pour que deux retraits ou effacements simultanés n'en laissent pas zéro. Détail : `.claude/rules/back/players-auth.md`. Tests : `LastAdminTests` (`Piege53_…`), `AdminInPermissionsMigrationTests`.
54. **Un contributeur voit le pool et le sas, jamais les décisions de l'admin** : la recherche marque `inCatalogue` (au pool) et `inSas` (au sas, **écartés exclus**) en plus d'`alreadyProposed` (d'après **ses propres envois**, lignes « sans suite » exclues) et n'a pas de pochette ; un morceau écarté reproposé **remonte au sas** (candidat, propositions et voix repassent en attente). La proposition répond toujours « reçu », qu'il soit nouveau, au pool, sans extrait, refusé parce que le sas est plein ou parce que le plafond du joueur (`MaxProposalsPerPlayer`, 50 envois non annulés, sans repère de temps) est atteint ; « Tes envois » ne montre que le morceau et la date, jamais la décision de l'admin ni « sans suite », et la copie des données non plus ; seule une panne de Deezer se dit (503). L'historique `catalogue.candidate_proposals` n'a aucune clé vers le sas et garde artiste et titre ; chaque refus définitif (déjà au pool, sans extrait, sous le rang, autre version) laisse une ligne « sans suite », que la recherche ne marque plus. Même règle pour le vote : un morceau qui n'est pas (ou plus) au vote répond toujours le même 404, et un contributeur ne voit jamais les voix des autres (seul l'admin voit les totaux, et dans la fiche d'un contributeur les votes que ce compte a donnés). Détail : `.claude/rules/back/catalogue-deezer.md`. Tests : `ContributionTests` et `VoteTests` (`Piege54_…`).
55. **Indices : un stock pour tout le défi, un niveau que le serveur déduit** : `Daily:HintsPerChallenge` indices (2, de 0 à 5) à placer où le joueur veut ; l'indice se prend au clic, sur le morceau en cours, et son niveau (décennie, initiales de l'artiste, initiales du titre, puis les trois à 10 s) se déduit de l'écoute **vue par le serveur** (`Daily:HintUnlockDurationsSeconds`), jamais du client, et se **fige à la prise** (prolonger l'écoute ne l'enrichit pas, redemander ne coûte rien). Les niveaux ne se cumulent pas (sauf le dernier), aucune longueur de mot, aucun point en moins, et l'indice se cumule avec la seconde tentative. Le stock se déduit des réponses (`daily.answers.hint_level`), rien d'autre n'est stocké. Refus : 409 `daily.hint_locked` (écoute sous le premier seuil), 409 `daily.hint_limit_reached` (stock vide). Rien n'identifie le morceau avant le clic (piège 31). Détail : `.claude/rules/back/daily.md`, `.claude/rules/front/daily.md`. Tests : `HintTests` (`Piege55_…`), `TrackHintsTests`, `hint-bar.component.spec.ts`, `daily-round.store.spec.ts`.
56. **YouTube : un identifiant en base, le reste en mémoire** : les clips des candidats du sas ne laissent en base que quatre colonnes de `catalogue.candidates` (`youtube_video_id`, `youtube_state`, `youtube_checked_at`, `youtube_search_attempts`) ; jamais de vues, titre, chaîne ni durée de la vidéo (seule la `duration_seconds` de Deezer est à nous). Vues et détails vivent 24 h dans un cache dédié en mémoire (`VideoDetailsStore`, périmé servi 7 jours au plus, seulement quand YouTube ne répond pas) ; la tâche `catalogue-youtube-clips` revalide les identifiants avant 30 jours (`CheckIntervalDays` de 1 à 28, vérifié au démarrage : la tâche passe chaque nuit, un clip est relu au pire intervalle + 1 jour ; règle YouTube). La promesse ne tient que fonction ouverte et YouTube répondant (un identifiant n'est qu'un identifiant, aucune donnée YouTube n'est gardée) : après une clé retirée ou changée longtemps, lancer une vérification à la main. Aucun score, tri ni historique tiré des vues (à note égale, l'ordre de YouTube départage, jamais le nombre de vues). La clé n'est jamais dans `infra.settings`, un journal ni le dépôt, et sans clé la fonction reste cachée. Une erreur YouTube (quota, panne) ne change jamais l'état d'un candidat (cf. piège 16). Détail : `.claude/rules/back/catalogue-deezer.md`. Tests : `CandidateClipsTests` (`Piege56_AucuneDonneeYouTubeEnBaseHorsIdentifiant`), `VideoMatcherTests` (`Piege56_LesVuesNeDepartagentJamais`), `CheckClipsTests`, `FindClipsTests`, `VideoDetailsCacheTests`, `YouTubeClientTests`, `CandidateVideosTests`.
57. **Index local des suggestions : des morceaux, jamais une saisie ni le pool** : `catalogue.answer_suggestions` (artiste et titre nettoyés, rang Deezer, dernier passage) se remplit **uniquement** des résultats que Deezer renvoie à la recherche publique, jamais de ce que le joueur a tapé (piège 36) ni du pool, qui ferait de l'autocomplétion une liste de réponses (piège 31) ; aucun identifiant Deezer, aucune pochette, aucun joueur (piège 47). `GET /api/catalogue/search` lit l'index avant Deezer : au moins `Catalogue:SuggestionIndex:MinLocalResults` (10) morceaux connus et Deezer n'est pas appelé ; sinon Deezer répond (cache compris) et enrichit l'index, et s'il est en panne ou au quota, l'index rend ce qu'il connaît. La base survit aux déploiements (au contraire du cache mémoire). Purge nocturne par la durée puis par le plafond (`catalogue-purge-suggestion-index`). Interrupteur `Catalogue:SuggestionIndex:Enabled`. Détail : `.claude/rules/back/catalogue-deezer.md`. Tests : `SuggestionIndexTests` (`Piege57_…`), `SuggestionIndexTextTests`.
58. **Un réglage à chaud se lit à l'usage, jamais par une instantanée** : `IOptionsMonitor<T>.CurrentValue` au moment de s'en servir, jamais `IOptions<T>`, `IOptionsSnapshot<T>` ni une valeur copiée dans un champ (l'écran d'admin dirait « enregistré » et le jeu garderait l'ancienne valeur jusqu'au redémarrage) ; seules les classes d'options techniques (`FrozenOptions` de `HotSettingsTests`) sont lues au démarrage, plus les clés techniques de `DeezerOptions` que lit `DeezerClient` (`AllowedSnapshotReaders`). Détail et délais d'effet : `.claude/rules/back/reglages.md`. Tests : `HotSettingsTests` (architecture et intégration, `Piege58_…`).
59. **Une adresse d'extrait mène à l'extrait entier : le Daily ne donne que celle du morceau en cours** : `POST /api/daily/sessions` ne renseigne `previewUrl` que pour le premier morceau sans réponse (`null` pour les autres, vide quand Deezer n'a pas d'extrait), et la réponse au morceau en cours rend celle du suivant (`SubmitAnswerResponse.NextPreviewUrl`, `null` après le dernier morceau, une seconde tentative ou une panne de Deezer, qui ne fait jamais échouer la réponse déjà notée, piège 16 : le front la redemande par la reprise de la partie, le même appel que le renouvellement du piège 14). Un joueur qui lit les échanges réseau ne peut donc plus écouter d'avance les morceaux à venir ; le morceau en cours reste lisible en entier par ce moyen (extraits Deezer de 30 s, rien de stocké, piège 47) et l'extrait suivant ne se précharge plus pendant le morceau en cours. Le Blind test maison n'est pas concerné (les extraits y sont publics, par le lien). Détail : `.claude/rules/back/daily.md`, `.claude/rules/front/daily.md`. Tests : `StartSessionTests` (`Piege59_…`), `SecondAttemptTests`, `DailyEdgeCasesTests`, `daily-round.store.spec.ts`.
60. **Un défi varié, qui ne tombe jamais** : le tirage ne prend qu'un morceau par artiste (un « feat » compte pour chaque artiste), par genre et par décennie ; si le pool ne le permet pas, il lâche le genre, puis la décennie, l'artiste en dernier (`DiversityRelaxation`), jamais le défi, et les imposés de l'admin ne sont jamais refusés. Une règle lâchée = journal 1321 (sans artiste ni titre) et alerte « ! » de Système (`relaxation` du compte rendu de `daily-generate-challenge`). Pas de réglage, pas de table. Détail : `.claude/rules/back/daily.md`. Tests : `DiversitySelectionTests` (`Piege60_…`).

## Ce que fait l'application

Une ligne par surface ; le détail fonctionnel est dans la doc citée, les libellés dans `public/i18n/{fr,en}.json`.

- **Défi du jour** (`/` pour l'accueil, qui porte aussi le résultat du jour, `/daily` pour la manche) : accueil, manche par paliers avec seconde tentative, indices du défi (piège 55) et autocomplétion, révélation, résultat du jour (la carte de l'accueil : barres, « Détail » qui déplie les morceaux et les scores du jour), partage, série et gels (comptes seulement). [`docs/regles-du-jeu.md`](docs/regles-du-jeu.md).
- **Historique du défi** (`/history/daily`, `?mois=aaaa-mm`) : le calendrier du mois (une case par jour, teintée selon le score), les réponses d'un jour passé (`/history/daily/aaaa-mm-jj` : publiées dès le lendemain, montrées d'office même à qui ne l'a pas joué, en pourcentages, **rien sous 5 joueurs**, plus « Tes amis ce jour-là »), « À réécouter » (`/history/daily/a-reecouter` : ses morceaux ratés) et « Ton profil d'oreille » (`/history/daily/profil`, repris en carte sur l'historique). Pas de mode entraînement. [`docs/regles-du-jeu.md`](docs/regles-du-jeu.md).
- **Coque V4** (pour tout le monde, invité compris) : accueil (la carte du défi, la carte amis d'un compte : qui a joué dans son groupe puis le haut du classement du jour, ou « Créer un groupe » ; la tuile « Créer un compte » d'un invité, sous la carte du défi), barre du bas (Jouer, Groupes, Historique, Profil ou Connexion), historique `/history/daily`. Les emplacements de l'accueil (`HOME_MODE_ENTRIES`) attendent le prochain mode.
- **Groupes et classements** (`/ranking`, `?period=today`, `/ranking/new`, `/ranking/join/<code>`) : ouverts à tout compte ; le classement d'un groupe est celui du Défi du jour (« Cette semaine », « Aujourd'hui » fermé tant que le joueur n'a pas fini son défi) ; seuls les membres d'un groupe voient ses pseudos ; il n'y a pas de classement général. [`docs/regles-du-jeu.md`](docs/regles-du-jeu.md#les-groupes).
- **Contribuer** (`/contribuer`, droit `catalogue.contribute`) : le bouton « Contribuer » de l'en-tête de l'accueil, à côté d'« Admin », l'écran « Proposer » (recherche Deezer sans pochette, ▶, « Au catalogue » ou « À valider » sur ce qui est déjà connu, coche pour « Reçu », piège 54) et l'écran « À voter » (`/contribuer/voter` : « Tu le reconnais ? », pastille du nombre à voter sur le bouton). `.claude/rules/front/contribution.md`.
- **Compte** (`/account/**`) : lien magique, pseudo, changement d'email, appareils, « Tes données » (export, suppression). [`docs/conformite/rgpd.md`](docs/conformite/rgpd.md).
- **Admin** (`/admin/**`, droit `players.admin`), trois domaines : **Pilotage** (Jour : le jour choisi au calendrier de la date, ses joueurs et morceaux, le recalcul des stats d'un jour figé ou de tous, et la réparation du défi du jour (générer, remplacer un morceau, tout refaire) ; Historique : les défis d'un mois, un toucher ouvre Jour ; Système : alertes, panneau technique ; Réglages : tout ce que les modules annoncent modifiable à chaud, rangé par rubrique), **Contenu** (Morceaux, Thèmes, À valider, Sources, Playlists : les playlists déposées par les joueurs, en lecture seule), **Communauté** (Joueurs, Audience, Groupes), plus le pied de menu (identifiant du navigateur et déconnexion) et une recherche globale (joueurs, groupes, morceaux) côté navigateur. `.claude/rules/front/admin.md`.
- **Transverse** : FR/EN, PWA (nouvelle version appliquée à un moment sûr ; proposition d'installation sur téléphone : ligne d'accueil après la 2e partie, entrée du Profil), overlay « Service indisponible », pages `/legal` et `/privacy`, page `/how-it-works` (« Comment ça marche » : une phrase d'accueil, trois étapes avec le barème par défaut recopié dans la page, puis six questions repliées ; prérendue, indexable et dans le sitemap ; entrée par une petite tuile sous la carte du défi tant que le joueur n'a terminé aucune partie, et par « Règles » dans la ligne du bas), anciennes adresses redirigées en gardant la query string.
- **Observabilité** : OpenTelemetry vers Grafana Cloud **en prod seulement** ; **jamais d'email, de pseudo, de réponse saisie, de cookie ni d'`Authorization` dans la télémétrie** (testé : `LogParameterRulesTests` refuse un paramètre ou un emplacement de journal qui porte un tel nom, `PlayerDataLogsTests` lit les journaux d'un parcours complet). Tableaux dans `deploy/grafana/` : renommer une métrique ou un texte de journal qu'ils lisent les vide (`GrafanaDashboardsTests` refuse une métrique `inseconds_*` ou un texte de journal que les tableaux lisent et que le code ne déclare plus).

## Reste à faire et décisions

- Reste à faire : [`docs/taches.md`](docs/taches.md).
- Décisions déjà prises et leur raison (pas de mot de passe, monolithe modulaire, Wolverine, Hangfire, élément audio HTML…) : [`docs/architecture/decisions.md`](docs/architecture/decisions.md). **À lire avant de proposer une fonctionnalité**, pour ne pas rediscuter une décision prise.
