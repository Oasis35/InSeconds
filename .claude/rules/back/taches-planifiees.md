---
paths:
  - "src/back/InSeconds.Api/Infrastructure/Jobs/**"
  - "src/back/InSeconds.Api/Modules/**/*Job.cs"
  - "src/back/InSeconds.Api/Modules/Daily/Application/Jobs/**"
  - "src/back/InSeconds.Api/Modules/Catalogue/Application/{PurgeSuggestionIndex,RefreshPreviews}.cs"
  - "src/back/InSeconds.Api/Modules/Playlists/Application/PlaylistsPurge.cs"
  - "src/back/InSeconds.Api/Modules/Players/Application/PlayersPurge.cs"
  - "src/back/InSeconds.Api/appsettings*.json"
  - "src/back/tests/**/Jobs/**"
---
# Tâches planifiées (Hangfire, schéma `jobs`)

Mécanique (enregistrement, battement, tableau de bord) : `transverse.md`. La liste courte est dans le `CLAUDE.md` racine : une tâche ajoutée ou retirée change aussi là-bas.

| Tâche | Cron prod (UTC) | Rôle |
|---|---|---|
| `catalogue-refresh` | `0 23 * * *`, jamais au staging (piège 16) | recontrôle extrait, rang et album du pool, formes d'onde manquantes, genres, puis année de première sortie et pays de l'artiste chez MusicBrainz, et les fiches MusicBrainz manquantes du sas |
| `catalogue-purge-suggestion-index` | `30 3 * * *` | purge de l'index local des suggestions de réponse : les morceaux que Deezer n'a plus renvoyés depuis `Catalogue:SuggestionIndex:RetentionDays` (90) jours, puis les plus anciens au-delà de `MaxEntries` (200 000) ; puis les remplacements d'extraits actifs pas lus depuis `Catalogue:Substitution:DormantDays` (730 par défaut), un couple refusé étant gardé et une ligne relue ou choisie par l'admin aussi |
| `catalogue-youtube-clips` | `15 8 * * *`, en pause au staging (cron mort) | chaque nuit, juste après la remise à zéro du quota YouTube (minuit heure du Pacifique, 8 h UTC l'hiver) : cherche chez YouTube le clip des candidats lus sans clip noté (puis les introuvables à retenter), s'arrête sur « quota épuisé » (porte en mémoire jusqu'à minuit heure du Pacifique), puis relit en un seul `videos.list` les clips notés pas vérifiés depuis `Catalogue:Youtube:CheckIntervalDays` jours : un clip disparu perd son identifiant et son état (le candidat est de nouveau cherché), une panne ou un quota épuisé ne change rien ; interrupteurs `Catalogue:Youtube:Enabled` et `FindClipsEnabled` fermés par défaut, sans clé : rien n'est fait |
| `daily-generate-challenge` | `0 0 * * *` | le défi du jour ; pool insuffisant : réessai toutes les 10 min pendant 24 h |
| `daily-close-day` | `5 0 * * *` | expire les parties restées en cours, fige les stats de la veille et avant |
| `playlists-purge-challenges` | `40 3 * * *` | compte les jours passés dans `playlists.day_stats`, marque clos les défis de groupe périmés, puis supprime les défis sur playlist sans partie depuis `Playlists:PurgeAfterDays` (90 jours : la dernière partie, sinon la création), avec leurs morceaux et leurs parties, puis efface les sources supprimées par leur créateur depuis `PlaylistsRules.DeletedRetentionDays` (180) jours, et les préparations de playlists Spotify vieilles de 6 jours |
| `live-purge-answers` | `45 3 * * *` | compte les jours passés dans `live.day_stats`, puis supprime les réponses du Live de plus de 90 jours (`LiveRetention.Answers`) ; le record et les totaux par morceau restent. Au staging, `15 4 * * *` (après la copie de la base) |
| `notifications-send` | `0 9,20 * * *`, **heure de Paris**, tiré de `NotificationPasses` | aux joueurs abonnés : à 9 h le rappel à qui n'a pas commencé le défi, à 20 h l'alerte à qui a une série d'au moins 3 jours, aucun gel et le défi pas fini |
| `players-purge-expired-tokens` | `35 3 * * *` | compte les joueurs différents des jours passés, tous modes (`players.day_activity`), puis applique les durées de conservation RGPD (jetons expirés, appareils à 91 jours, comptes inactifs à 3 ans, jamais un admin) |

**Compteurs par jour** (`CountPlaylistDays`, `CountLiveDays`, première étape des deux purges) : des totaux sans joueur, écrits **avant** l'effacement ; un compteur en échec arrête la tâche, la purge n'efface rien sans l'avoir compté (ce qu'un joueur supprime lui-même avant la nuit ne l'est pas). Chaque jour (UTC) fini s'écrit une fois, à zéro s'il n'a rien donné, du lendemain du dernier jour compté jusqu'à hier : une nuit manquée se rattrape, un jour compté ne se recompte jamais. `CountActivePlayers` (joueurs différents, tous modes, 3 h 35) suit la même règle des jours, mais son échec ne suspend que l'effacement des comptes inactifs : jetons, appareils et purges des modes tournent quand même. Tests : `PlaylistsPurgeTests` et `LiveTests` (`Compteurs_…`), `PlayersPurgeTests` (`JoueursDuJour_…`).

Au staging, les quatre purges tournent 30 min après la prod (même Postgres, jamais en même temps) ; entre minuit et 0 h 30, le défi du staging se génère au premier « Commencer ». La suggestion de morceaux (« Lancer maintenant » de Sources), « Relire les fans » (Sources) et « Revérifier » (Morceaux) ne sont plus des tâches mais des boutons de l'admin. Lancer une tâche à la main : tableau de bord `/jobs` (admin seulement).
