# InSeconds - Reste à faire

> Ce fichier ne liste que ce qui reste à faire : l'histoire de ce qui est livré vit dans git et les PR, l'état courant dans [`CLAUDE.md`](../CLAUDE.md) (§ Ce que fait l'application). Une tâche terminée est retirée d'ici, pas cochée.

## En cours

- [ ] **Recette iPhone : page zoomée et son qui coupe** - lire les messages `Viewport:` et `AudioStall:` dans Grafana (`/api/client-errors`), corriger si besoin, puis retirer ces deux diagnostics ([`.claude/rules/front/core-pwa.md`](../.claude/rules/front/core-pwa.md) § Remontée des erreurs)
- [ ] **Nettoyage hors du dépôt** - retirer l'exclusion `**/v1-schema.sql` de l'UI SonarCloud (Source File Exclusions : ce fichier n'existe plus) ; sur le checkout de prod, supprimer `docker-compose.prod-v2.yml` (non suivi) s'il traîne
- [ ] **Fin de la reprise des anciens cookies** (#237, vers le 14/01/2027) - `legacy_tokens`, `LegacyCookieTransitionMiddleware`, anciennes clés Data Protection non chiffrées
- [ ] **Petites dettes du front** - clés i18n de l'admin qui ne servent plus ; formats de date numériques qui ne suivent pas la langue

## Rétention & engagement

> Inspiré des mécaniques Wordle / Heardle / NYT Connections. Priorité décroissante.

- [ ] **Badges de difficulté** - récompense visuelle selon la durée moyenne écoutée (ex : « Légende » si moyenne ≤ 1 s, « Explorateur » si ≤ 3 s)
- [ ] **Meilleur score personnel** - stocker et afficher le record du joueur sur chaque morceau (écran « déjà joué »)

## Infra & exploitation

- [ ] **Grafana Cloud : alertes** - l'export OpenTelemetry (prod seulement) et les trois tableaux de [`deploy/grafana/`](../deploy/grafana/README.md) sont en place ; reste à configurer côté Grafana : alerte mail sur les logs `Error` (API + erreurs front), sonde externe de `https://api.inseconds.cc/health` (Synthetic Monitoring, prévient même si le VPS est à terre)
- [ ] **Bruit des erreurs de validation** - Wolverine peut loguer en `Error` (avec stack) chaque échec FluentValidation alors que l'API répond un 400 normal : à vérifier (validation par Wolverine.Http) avant de créer les alertes « erreurs »
- [ ] (optionnel) Collecteur Grafana Alloy sur le VPS pour remonter aussi les logs Caddy/nginx
- [ ] **Tâche récurrente de nettoyage des invités jamais joués** - tâche Hangfire nocturne (ou une étape de plus de `players-purge-expired-tokens`, qui supprime déjà leurs appareils au bout de 91 jours) qui supprime les invités sans aucune partie au-delà d'un seuil (ex : 30 jours). Attention : la règle croise Players et Daily, qui ne se lisent que par leurs contrats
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

## Décisions définitives (ne pas réimplémenter)

Cf. [`architecture/decisions.md`](architecture/decisions.md).
- Playlists : l'écran Système de l'admin (`NIGHTLY_JOBS`) ne surveille pas `playlists-purge-challenges` (seul healthchecks.io la suit). Le test de création simultanée ne prouve pas le verrou d'attribution des codes (le tirage est aléatoire) : un générateur de code injectable le permettrait.
- Playlists : aucun moyen de supprimer un défi ni liste « Tes défis » : seule la purge à 90 jours libère la limite de 100. `LastDrawnByCreatorAsync` relit tous les défis du créateur sur la playlist (pas de table des morceaux vus).
- Playlists : `PlaySession` recopie la machine d'état de `DailySession` (verrou du morceau, indice, seconde tentative) et `PlayTurn`, `TurnOf`, `ForTurn`, `KindName` doublent ceux du Daily : les remonter dans `Gameplay/Contracts`. Pas de test de concurrence sur les routes de partie (deux démarrages, deux réponses). `MarkPlayed` écrit sur le défi à chaque réponse.
- Playlists Spotify (risque et décision : `architecture/decisions.md`). Suites : un contrat neutre `PlaylistOrigin` à la place de `SpotifyId` et `SpotifyTrackLimit` dans `IPlaylistSource` et de l'URL Spotify reconstruite dans `Challenge.SourceInput`, un identifiant de source explicite à la place de l'id négatif, `SpotifyOptions` (adresse, délai), un test d'intégration du 503 de bout en bout et un plafond de concurrence de la conversion (≈14 s par création de 100 morceaux), pochette de la playlist Spotify (exige une origine de plus dans la CSP), proposer de chercher à la main sur Deezer les morceaux perdus, E2E d'une playlist Spotify (faux Spotify à scénario dans `InSeconds.Api.Testing`).
