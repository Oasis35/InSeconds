---
paths:
  - "deploy/**"
  - ".github/**"
  - "docker-compose*.yml"
  - "**/Dockerfile*"
  - "src/front/InSeconds.Client/nginx/**"
  - "src/front/InSeconds.Client/scripts/check-nginx-headers.sh"
  - "docs/exploitation/**"
---
# Déploiement, CI et VPS

Référence complète (durcissement, stacks, staging, sauvegardes, restauration, commandes) : [`docs/exploitation/deploiement.md`](../../docs/exploitation/deploiement.md) ; CI : [`docs/exploitation/ci.md`](../../docs/exploitation/ci.md). Ce fichier ne garde que les règles et pièges à avoir en tête avant de toucher à ces fichiers.

## Règles

- **L'IP publique du VPS n'est jamais écrite dans le dépôt** (ni doc, ni code, ni workflow) : elle vit dans `~/.ssh/config` (alias `vpsovh`), le secret `VPS_HOST` et le DNS Cloudflare.
- **Connexions PostgreSQL gardées ouvertes en prod** (`Minimum Pool Size=4` dans la chaîne de `docker-compose.prod.yml`) : sans lui, une requête sur dix environ en ouvrait une neuve (25 à 60 ms). Deux groupes de connexions (Hangfire, puis EF et Wolverine qui ajoutent le schéma `extensions`), sur un Postgres partagé ; rien au staging.
- **La CI ne touche jamais `deploy/infra`, `deploy/caddy` ni `deploy/cloudflared`** : Postgres partagé, Caddy, timers de sauvegarde et terminal web se déploient à la main (`deploy/infra/README.md`, `deploy/caddy/README.md`, `deploy/cloudflared/README.md`). Le VPS est partagé avec d'autres projets.
- **Tout passe par `deploy/vps/deploy.sh`** (prod sur `main`, staging sur `env/staging`, après « CI OK ») : certificat Data Protection vérifié, migrations par `--migrate-only` avant de remplacer les conteneurs, test de fumée (`smoke-test.sh`), santé.
- **Staging** : `ASPNETCORE_ENVIRONMENT=Staging` (jamais `Development` ni `Testing`, l'API est publique), `EmailRedirect:To` obligatoire (l'API refuse de démarrer sans : la base est une copie de la prod), aucune variable `OTEL_*`, `catalogue-refresh` jamais lancé, `catalogue-youtube-clips` en pause (aucune clé YouTube au staging, le quota serait celui de la prod) et `Catalogue:Waveform:ComputeOnAdd=false` (même IP que la prod, même quota Deezer, piège 16), tâches de nuit 30 min après la prod. Projet healthchecks.io à part (« [Dev]InSeconds »).
- **Copie prod → staging** (workflow « Copy prod DB to staging », `copy-prod-db-to-staging.sh`) : schémas de l'application seulement, jamais `infra.data_protection_keys` ; puis `staging-anonymize.sql` et une clé Data Protection neuve. **Toute nouvelle colonne de texte libre ou d'identité doit être anonymisée par ce script** (`MigrationTests/StagingAnonymizeTests`).
- **Sauvegardes** (`deploy/infra/backup.sh` à 3 h, `backup-verify.sh` à 4 h, timers systemd installés à la main, prod seulement) : chaque passage écrit une ligne dans `infra.backup_runs` par `record_run` de `backup-common.sh` ; **une colonne de `BackupRun` changée doit suivre dans ce script** (`MigrationTests/BackupScriptsTests`).
- **Redémarrage du VPS** (`deploy/infra/reboot.sh`, timers systemd installés à la main, prod seulement) : à 5 h UTC, seulement si une mise à jour l'exige, annoncé par email la veille, et jamais sans sauvegarde réussie dans la nuit ni pendant un déploiement ou une copie de la base (verrou `~/.inseconds-vps.lock`, pris en partage par `deploy.sh` et `copy-prod-db-to-staging.sh` : tout nouveau script qui ne doit pas être coupé le prend aussi). Une tâche planifiée ne se place pas entre 4 h 30 et 5 h 30 UTC (`MigrationTests/RebootScriptTests`).
- **`/sitemap.xml`** du domaine du front est envoyé par Caddy à l'API (prod et staging) : un changement de cette route se redéploie à la main avec `deploy/caddy`.
- **Un nouveau job CI entre dans les `needs` de « CI OK »**, seul check exigé par le ruleset.

## Pièges

**Piège 2 : healthcheck PostgreSQL** - `pg_isready` dans le conteneur (`docker-compose.yml`, `deploy/infra`) ; sans lui, l'API démarre avant que la base n'accepte les connexions.

**Piège 20 : `Cache-Control` nginx** - bundles hashés en `public, max-age=31536000, immutable`, tout le reste (`index.html`, `i18n/`, fichiers du service worker, `manifest.webmanifest`) en `no-cache`, sinon un navigateur garde de vieilles traductions après un déploiement. nginx n'hérite pas des `add_header` du niveau `server` dans une `location` qui a les siens : les en-têtes de sécurité sont inclus dans chaque `location` (`security-headers.conf`). Vérifié par `scripts/check-nginx-headers.sh` (job CI `nginx-headers`, seul à servir l'image de prod).

**Aperçu des liens partagés** - le nginx du front joint l'API par le réseau Docker, au nom complet de son conteneur (argument de build `API_UPSTREAM` : `inseconds.api:8080` par défaut, `inseconds-staging.api:8080` au staging ; `SHARE_ORIGIN` y donne de même le site des images). Jamais `api` seul : les deux stacks partagent `caddy-net`, où ce nom désigne aussi l'API de l'autre. API absente : l'aperçu retombe sur ses textes et images fixes. Détail : `.claude/rules/front/core-pwa.md`.

**Connexion préparée** - la page envoie un en-tête `Link: <origine de l'API>; rel=preconnect; crossorigin=use-credentials` (`nginx/preconnect.conf.template`, servi sur `/` et les routes SPA seulement) et `index.html` porte un `preconnect` vers `cdnt-preview.dzcdn.net` (CDN des extraits), sans `crossorigin` : l'élément `Audio` est créé sans `crossOrigin`, sa requête part avec identifiants et ne réutiliserait pas une connexion anonyme. L'en-tête est dans un fichier à part, jamais dans `csp.conf` : l'empreinte de la CSP remplace le service worker de chaque joueur (piège 49). Vérifié par `check-nginx-headers.sh`. Si le nom du CDN des extraits change, `index.html` et ce script suivent.

**Piège 25 : cache Docker et horodatage du build** - une commande non déterministe dans un `RUN` n'est pas rejouée si les couches d'avant n'ont pas changé. `deploy.sh` exporte `BUILD_TIME` et `GIT_COMMIT` à chaque déploiement, passés en arguments de build au front (`ng build --define`) et à l'API (`BUILD_COMMIT`, lu par `GET /api/admin/system`), ce qui invalide la couche.

**Piège 26 : `caddy reload` ne suffit pas après un `git reset --hard` sur le Caddyfile** - le fichier est monté seul en bind mount, lié à l'inode d'origine ; git le remplace (nouvel inode) et Caddy relit l'ancien (`config is unchanged`). Faire `docker restart caddy` (certificats gardés dans leurs volumes).

**Piège 34 : `trusted_proxies` dans le Caddyfile** - sans lui, Caddy remplace `X-Forwarded-For` par l'IP du edge Cloudflare. Bloc global `servers { trusted_proxies cloudflare {…} }`, module `caddy-cloudflare-ip` dans l'image Caddy (`deploy/caddy/Dockerfile`), rebuild manuel. Côté API : piège 27.

**Piège 43 : déploiement par la CI** - clé d'hôte SSH épinglée (secret `VPS_SSH_HOST_KEY`, obligatoire : sans lui le job échoue), `docker image prune -f` (jamais `-a` : d'autres projets partagent le VPS), groupe de concurrency propre au déploiement (`cancel-in-progress: false` : un nouveau push ne coupe jamais un déploiement en plein rebuild ; seul le délai de 30 min du job l'arrête), santé vérifiée après. Les secrets SSH du VPS viennent de l'Environment GitHub `vps` (branches `main` et `env/staging` seulement) : tout job qui se connecte au VPS déclare `environment: vps`, et la clé ne se met jamais en secret du dépôt ([`secrets.md`](../../docs/exploitation/secrets.md)). Tout est dans `deploy/vps/deploy.sh` et l'action `.github/actions/vps-ssh`.

**Piège 49 : le service worker garde la CSP de son installation** - un service worker applique à ses propres requêtes la CSP reçue avec son script, et le navigateur ne le réinstalle que si ce script change. Toute origine tierce lue par la page (extraits, pochettes ; les polices sont auto-hébergées) doit donc aussi être en `connect-src` (`nginx/csp.conf.template`), et `Dockerfile.prod` ajoute l'empreinte de la CSP (ses en-têtes, sans les commentaires) à la fin de `ngsw-worker.js`. Côté front : `.claude/rules/front/core-pwa.md`.
