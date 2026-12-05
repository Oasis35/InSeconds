<!-- Une PR ne fait que son brief. Branche de travail vers `env/staging` (brouillon d'abord) ; `env/staging` vers `main` en merge commit, jamais en squash. -->

## Quoi et pourquoi

Une ou deux phrases : le résultat et la raison.

## Vérifié

- [ ] Tests lancés (back, Vitest, E2E selon la zone touchée) et `npm run lint:arch` si le front change
- [ ] Code Wolverine, migration EF et clients NSwag régénérés si un handler, une entité ou un endpoint a changé
- [ ] Doc mise à jour (`CLAUDE.md`, `docs/`, README FR/EN) ; hors `docs/historique/`, elle ne décrit que le présent
- [ ] Rien d'identifiant (email, pseudo, réponse saisie) dans les journaux ; tableaux Grafana à jour si un log ou une métrique change
- [ ] Nouvelle table avec `player_id` : ajoutée à l'effacement et à l'export
- [ ] `relecteur-pr` (et les gardiens concernés) passés avant de sortir du brouillon
- [ ] Avertissements Sonar traités dans cette PR

## À regarder au staging

Le staging (`dev.inseconds.cc`) est protégé : teste en local (voir `CLAUDE.md`) ou contacte le mainteneur pour le tester.
