---
paths:
  - "src/back/InSeconds.Api/Modules/**/Domain/**"
  - "src/back/InSeconds.Api/Modules/**/Persistence/**"
  - "src/back/InSeconds.Api/Infrastructure/Persistence/**"
  - "src/back/tests/InSeconds.MigrationTests/**"
  - "deploy/vps/staging-anonymize.sql"
---
# Modèle de données : les tables, schéma par schéma

Base `inseconds` en prod, `inseconds_staging` au staging, `public` vide. La liste courte est dans le `CLAUDE.md` racine : une table ajoutée ou retirée change aussi là-bas. Migrations : `src/back/CLAUDE.md`.

| Schéma | Tables |
|---|---|
| `players` | `players`, `accounts` (`email` et `pseudo` en `citext` uniques), `account_permissions` (droits des comptes : `players.admin`, `players.tester`, `catalogue.contribute`), `device_sessions`, `legacy_tokens` (reprise des anciens cookies, à retirer), `auth_tokens` |
| `catalogue` | `tracks`, `candidates` (sas « À valider », jamais tiré, avec son ISRC et sa fiche MusicBrainz), `candidate_proposals` (historique des propositions des contributeurs), `candidate_votes` et `candidate_vote_history` (vote des contributeurs sur les candidats), `followed_playlists` (playlists Deezer suivies par les suggestions), `track_release_years` (année de sortie des morceaux hors pool, pour les indices des playlists : id Deezer, ISRC, années de Deezer et de MusicBrainz ; aucun joueur), `answer_suggestions` (l'index local de l'autocomplétion : artiste, titre, rang, dernier passage ; aucun joueur, piège 57), `deezer_substitutions` (le remplacement d'un titre Deezer sans extrait par une version jouable : ids et métadonnées des deux, ISRC, type, origine, statut, étape et raison de la recherche, décision de l'admin ; aucun joueur), `genres`, `track_genres`, `themes`, `track_themes` |
| `daily` | `challenges` (avec les règles figées à sa génération : seconde tentative, indices), `challenge_tracks`, `forced_tracks` (morceaux imposés par l'admin au défi de demain), `sessions` (0 en cours, 1 terminée, 2 abandonnée, 3 expirée), `answers`, `streaks`, `challenge_day_stats` |
| `social` | `groups`, `group_members` |
| `notifications` | `subscriptions` (un par appareil connecté : adresse et clés du navigateur, langue), `deliveries` (ce qui est déjà parti, 7 jours), `vapid_keys` (la paire qui signe les envois, clé privée chiffrée) |
| `playlists` | `group_challenges` (un défi proposé à un groupe : défi, groupe, dates ; aucun joueur), `playlist_challenges` (défi : code du lien, créateur, playlist, graine, `hand_made` pour une playlist composée à la main, `playable_tracks` et `announced_tracks` : deux nombres du tirage, pour le total affiché, le « i » et les nouveaux titres), `playlist_challenge_tracks` (les morceaux figés : ids Deezer, artiste, titre, pochette, date où Deezer l'a dit sans extrait ; jamais d'audio), `playlist_sources` (le titre et `deleted_at` quand le dernier créateur la supprime : la ligne reste pour l'admin, sans aucun joueur, effacée à 180 jours ou par l'admin ; la taille annoncée, le nombre de jouables et de muets, l'empreinte et l'accessibilité des playlists Deezer et Spotify déjà lues : `playlist_id` seul, aucun joueur ; revérifiées à l'ouverture de « Tes playlists »), `title_masks` (les playlists dont l'admin cache le titre et l'image aux joueurs : `playlist_id` et la date, aucun joueur ; part quand il ne reste ni défi ni source), `playlist_imports` (les playlists Spotify en préparation : créateur, lien, titre, image, code d'échec, dates ; la ligne part avec le défi créé), `refresh_runs` et `refresh_run_changes` (le journal des vérifications d'une playlist : seulement ce qui change, par `playlist_id`, aucun joueur ; purgé à 180 jours et avec la playlist), `playlist_pool_additions` (les morceaux Deezer qu'un créateur ajoute à la main : à la place des perdus d'une playlist Spotify, ou tous les morceaux d'une playlist composée à la main ; ids et métadonnées Deezer, empreinte du morceau remplacé, état de l'extrait : inconnu, jouable ou muet), `play_sessions` (statut 0 en cours, 1 terminée, 2 abandonnée) et `play_answers` (la partie d'un joueur sur un défi : verdicts et scores, jamais le texte saisi) |
| `live` | `track_votes` (« Encore » et « Moins souvent » par morceau : deux compteurs, ni joueur ni date), `answers` (une ligne par morceau joué et par joueur, 90 jours, `trip_id` = sa partie), `records` (le meilleur total d'un joueur), `track_tallies` (par morceau : réponses, réussites artiste ou titre, secondes écoutées ; ni joueur ni date, sans qui n'a rien écouté) |
| `infra` | `settings`, `data_protection_keys`, `backup_runs`, `deezer_cache` (second niveau du cache des playlists Deezer, sans donnée de joueur), `__ef_migrations_history` |
| `messaging` / `jobs` | Wolverine / Hangfire, créées par eux au démarrage (pas par les migrations) |
| `extensions` | `citext` (ce schéma doit être dans le `search_path`) |

- **L'usage d'un morceau** (dernière date, nombre, cooldown) n'est pas stocké : il se calcule sur les `challenge_tracks`. Cooldown du Daily = ⌊ morceaux jouables × `Daily:TrackCooldownPoolPercent` ÷ `Daily:TracksPerChallenge` ⌋ jours.
- **Statistiques** : un jour terminé (la veille et avant) est figé dans `challenge_day_stats` par `daily-close-day` à 0 h 05 UTC ; seul le jour même reste calculé en direct (piège 18).
