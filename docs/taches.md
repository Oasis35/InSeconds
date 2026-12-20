# InSeconds - Reste à faire

> Ce fichier ne liste que ce qui reste à faire : l'histoire de ce qui est livré vit dans git et les PR, l'état courant dans [`CLAUDE.md`](../CLAUDE.md) (§ Ce que fait l'application). Une tâche terminée est retirée d'ici, pas cochée.

## En cours

- [ ] **Recette iPhone : page zoomée et son qui coupe** - lire les messages `Viewport:` et `AudioStall:` dans Grafana (`/api/client-errors`), corriger si besoin, puis retirer ces deux diagnostics ([`.claude/rules/front/core-pwa.md`](../.claude/rules/front/core-pwa.md) § Remontée des erreurs)
- [ ] **Nettoyage hors du dépôt** - retirer l'exclusion `**/v1-schema.sql` de l'UI SonarCloud (Source File Exclusions : ce fichier n'existe plus) ; sur le checkout de prod, supprimer `docker-compose.prod-v2.yml` (non suivi) s'il traîne
- [ ] **Fin de la reprise des anciens cookies** (#237, vers le 14/01/2027) - `legacy_tokens`, `LegacyCookieTransitionMiddleware`, anciennes clés Data Protection non chiffrées
- [ ] **Petites dettes du front** - clés i18n de l'admin qui ne servent plus ; formats de date numériques qui ne suivent pas la langue

## Playlists : rafraîchissement universel

Étude du 20/12/2026, rien codé tant que Clément n'a pas donné son go. Aujourd'hui seules les playlists Deezer pures sont vérifiées, réchauffées et comptées ; Spotify et les playlists faites à la main n'ont rien, et l'extrait d'un titre n'est jamais revérifié titre par titre.

- [ ] **A1 Pool normalisé** - état jouable / muet / inconnu de chaque titre, contrôle des extraits d'un pool stocké dans la file existante (`playlist_pool_additions` : `preview_state`, `preview_checked_at`), tirage qui écarte les muets sans appeler Deezer, muet vu au jeu marqué
- [ ] **A2 Port et vérification universels** - registre d'adaptateurs de source (Deezer, Spotify), empreinte Spotify par une lecture de page, plus de filtre sur la source dans la réservation et le réchauffage, `GET /api/playlists/mine` étendu (jouables, muets, annoncés ; « nouveaux » en jouables)
- [ ] **A3 Ordonnanceur** - fraîcheur adaptative par playlist, budget et interrupteur par adaptateur, compteurs par origine au tableau Grafana « Activité »
- [ ] **A4 Front** - « N jouables sur M » pour toutes les origines, pastille et panneau des titres sans extrait
- [ ] **A5 Cache de la liste Spotify convertie** - le ▶ d'une playlist Spotify n'attend plus la conversion
- [ ] Ajouter un service (YouTube Music, Tidal) = un adaptateur de lecture, l'apparieur Deezer est partagé

## Rétention & engagement

> Inspiré des mécaniques Wordle / Heardle / NYT Connections. Priorité décroissante.

- [ ] **Badges de difficulté** - récompense visuelle selon la durée moyenne écoutée (ex : « Légende » si moyenne ≤ 1 s, « Explorateur » si ≤ 3 s)
- [ ] **Meilleur score personnel** - stocker et afficher le record du joueur sur chaque morceau (écran « déjà joué »)

## Infra & exploitation

- [ ] **Grafana Cloud : alertes** - l'export OpenTelemetry (prod seulement) et les trois tableaux de [`deploy/grafana/`](../deploy/grafana/README.md) sont en place ; reste à configurer côté Grafana : alerte mail sur les logs `Error` (API + erreurs front), sonde externe de `https://api.inseconds.cc/health` (Synthetic Monitoring, prévient même si le VPS est à terre)
- [ ] **Bruit des erreurs de validation** - Wolverine peut loguer en `Error` (avec stack) chaque échec FluentValidation alors que l'API répond un 400 normal : à vérifier (validation par Wolverine.Http) avant de créer les alertes « erreurs »
- [ ] (optionnel) Collecteur Grafana Alloy sur le VPS pour remonter aussi les logs Caddy/nginx
- [ ] **Tâche récurrente de nettoyage des invités jamais joués** - tâche Hangfire nocturne (ou une étape de plus de `players-purge-expired-tokens`, qui supprime déjà leurs appareils au bout de 91 jours) qui supprime les invités sans aucune partie au-delà d'un seuil (ex : 30 jours). Attention : la règle croise Players et Daily, qui ne se lisent que par leurs contrats
- [ ] **Quota YouTube lisible à l'ouverture de Sources** - le panneau Système lit déjà le quota (`GET /api/admin/catalogue/health`), mais l'écran Sources devrait aussi l'exposer (`quotaExhausted` dans `SourcesResponse.youtube`) : il ne le connaît que par le refus d'un clic sur « Chercher les clips maintenant » et l'oublie à chaque rechargement de l'écran
- [ ] Cache Redis en remplacement de `DeezerCache` (utile seulement en multi-instances : les playlists survivent déjà aux redémarrages par `infra.deezer_cache`)

## Mobile

- [ ] Tests sur vrai appareil iOS (Safari + Chrome iOS)
- [ ] Tests sur vrai appareil Android (Chrome)
- [ ] Vérifier l'audio en mode silencieux iOS (lecteur sur élément `Audio`)
- [x] Installation de la PWA sur l'écran d'accueil (iOS et Android) : ligne d'accueil et entrée du Profil, à recetter sur vrais appareils (cases ci-dessus)

## Polish & conformité

- [ ] Soft 404 : les URLs inexistantes renvoient 200 (fallback SPA), la page 404 n'est rendue que côté Angular
- [ ] Charte graphique / `@theme` Tailwind (palette déjà centralisée en variables CSS `:root`)
- [ ] Audit accessibilité WCAG 2.1 AA
- [ ] CGU minimales (les mentions légales sont sur `/legal`)

## Dette connue

Les décisions déjà prises vivent dans [`architecture/decisions.md`](architecture/decisions.md).

- Playlists : l'écran Système de l'admin (`NIGHTLY_JOBS`) ne surveille pas `playlists-purge-challenges` (seul healthchecks.io la suit). Le test de création simultanée ne prouve pas le verrou d'attribution des codes (le tirage est aléatoire) : un générateur de code injectable le permettrait.
- Playlists : « Tes playlists » liste déjà les playlists (une ligne par playlist), mais aucun moyen de supprimer un défi ou de retirer une playlist de la liste, et l'état « à réparer » ne vit que sur l'appareil : seule la purge à 90 jours libère la limite de 100. `LastDrawnByCreatorAsync` relit tous les défis du créateur sur la playlist (pas de table des morceaux vus).
- Playlists : `ForTurn` (le refus d'un tour en `ProblemDetails`) est écrit dans `DailyErrors` et dans `PlaylistsSupport`, avec chacun ses codes. Pas de test de concurrence sur les routes de partie (deux démarrages, deux réponses). `MarkPlayed` écrit sur le défi à chaque réponse.
- Playlists Spotify (risque et décision : `architecture/decisions.md`). Suites : un identifiant de source explicite à la place de l'id négatif (laissé : l'id négatif sert de clé stable du tirage, le lien relisible est déjà dans `origin_reference`), un test d'intégration du 503 de bout en bout.
