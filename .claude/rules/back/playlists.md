---
paths:
  - "src/back/InSeconds.Api/Modules/Playlists/**"
  - "src/back/tests/**/Playlists/**"
---
# Module Playlists

Le « Blind test maison » : un compte colle une playlist Deezer publique, 5 morceaux sont tirés et figés dans un défi partageable par lien. Mode, au même titre que Daily : il **implémente** `IPlayerDataContributor` et ne voit aucun autre mode. Point d'entrée `PlaylistsModule.AddPlaylists()` et `AddPlaylistsPlayerData()`. Aujourd'hui : fondations seulement (pas de route, pas de purge : `PurgeAfterDays` et `LastPlayedAt` ne servent pas encore, voir `docs/taches.md`).

## Ce que le module garde

- `playlists.playlist_challenges` : `Code` (8 caractères, alphabet sans 0, O, 1, I, L ; `ChallengeCode`), `CreatorId` (clé étrangère `RESTRICT` vers `players.players`), `PlaylistId` Deezer, titre tronqué à 100, `Seed`, dates de création et de dernière partie (pour la purge à `PurgeAfterDays`).
- `playlists.playlist_challenge_tracks` : les morceaux figés (id Deezer, artiste, titre, titre affiché, pochette). **Jamais d'audio** (piège 47) ni d'adresse d'extrait (signée, 15 min, piège 14) : elle se redemande à chaque partie par `IPlaylistSource.GetPreviewUrlsAsync`. Le pool de la playlist n'est pas stocké : le tirage se fait à la création, d'après `ChallengeDraw.Pick(joués, n, graine, ISeededShuffle)`.
- Le texte collé par le joueur ne va jamais dans un journal (piège 36).

## RGPD (piège 48)

`PlaylistsPlayerData` exporte les défis du créateur (section `playlists`) et les efface (`ExecuteDelete`, les morceaux partent en cascade). Toute colonne joueur nouvelle entre ici. Tests : `PlaylistsDataTests` (`Piege48_…`).

## Réglages

`Playlists:*` (`PlaylistsRules` : bornes, repli sur le défaut), tableau dans `reglages.md`.
