# Tableaux de bord Grafana

Tableaux de Grafana Cloud (stack UE), **pour la prod seulement** : le staging n'envoie rien à Grafana (`docker-compose.staging.yml` ne transmet aucune variable `OTEL_*`). À importer à la main : Dashboards > New > Import, puis choisir la source de logs Loki (`DS_LOGS`) et la source Prometheus (`DS_PROM`). Rien n'est déployé automatiquement ; l'export OpenTelemetry de l'API est décrit dans `.claude/rules/back/transverse.md` (« Télémétrie »).

| Fichier | Tableau | Sources |
|---|---|---|
| `inseconds-exploitation.json` | celui qu'on ouvre en premier : erreurs de l'API (avec la pile en dépliant une ligne), 5xx, erreurs du front (js, http), violations CSP à part, warnings, la nuit (défi, stats figées, extraits, purge), Deezer et emails, temps de réponse, mémoire | logs + métriques |
| `inseconds-joueur.json` | tout ce qui concerne un joueur (actions, erreurs, warnings), filtré sur l'attribut `PlayerId` et non sur le texte | logs |
| `inseconds-activite.json` | défi du jour : parties démarrées, terminées, abandonnées, expirées ; score ; nouveaux joueurs par source d'arrivée ; connexions et comptes créés ou effacés ; paliers, artiste et titre trouvés. Groupes entre amis (par événement, créés, rejoints) | métriques métier de l'API |

Ce sont les seuls tableaux : `InSeconds`, `Le jeu`, `Actions joueurs en direct`, `Erreurs et warnings` et `Santé technique`, s'ils traînent encore dans Grafana, sont à supprimer. Le détail par morceau n'est plus dans Grafana : l'admin le donne, calculé sur la base.

**Ce qui casse un panneau sans erreur** :
- « Activité » lit les compteurs de `DailyMetrics` et `PlayersMetrics` (`inseconds_daily_sessions_total`, `inseconds_daily_answers_total`, `inseconds_daily_session_score_bucket`, `_sum` et `_count`, `inseconds_players_guests_created_total`, `inseconds_players_sign_ins_total`, `inseconds_players_accounts_erased_total`), et de `SocialMetrics` (`inseconds_social_groups_total`) : renommer une métrique ou une étiquette le vide. Ces compteurs n'existent que depuis leur déploiement : rien avant. `inseconds_daily_answer_score_bucket` (points d'une réponse par palier écouté, `listened_seconds`) n'a pas encore de panneau. Les séries des compteurs de parties, d'invités, de connexions et d'effacements sont créées à zéro au démarrage : sans cela, `increase()` ne comptait pas la première valeur de chaque démarrage (3 invités affichés pour une trentaine) ; une valeur nulle n'est donc pas un manque. `SocialMetrics.cs` fait foi pour les noms et les étiquettes.
- « Exploitation » lit la jauge `inseconds_catalogue_waveforms_missing` (`CatalogueTelemetry`, formes d'onde en échec au dernier passage de `catalogue-refresh`) : la renommer vide le panneau des formes manquantes.
- « Exploitation » et « Un joueur » filtrent sur le texte de certains messages (« Erreur front », « Erreur front (csp) », « Réponse de », « Défi du », « Contrôle des previews »…, écrits dans les classes `*Log` de `src/back`) : changer un de ces textes vide le panneau, mettre le JSON à jour et le réimporter.
- Les diagnostics temporaires de la recette iPhone (`Viewport:`, `AudioStall`) sont journalisés comme des erreurs du front : ils sont exclus des compteurs et ont leur propre panneau, à retirer avec eux.

Les tâches planifiées et la sauvegarde sont surveillées par healthchecks.io, qui prévient par email (cf. [`deploy/infra/README.md`](../infra/README.md#surveillance-healthchecksio)) ; « Exploitation » n'en montre que les journaux.
