---
paths:
  - "src/back/InSeconds.Api/Modules/Playlists/**"
  - "src/back/tests/**/Playlists/**"
---
# Module Playlists

Le « Blind test maison » : un compte colle une playlist Deezer publique, 5 morceaux sont tirés et figés dans un défi partageable par lien. Mode, au même titre que Daily : il **implémente** `IPlayerDataContributor` et ne voit aucun autre mode. Point d'entrée `PlaylistsModule.AddPlaylists()` et `AddPlaylistsPlayerData()`. Aujourd'hui : fondations et création d'un défi (pas de route de jeu, pas de purge : `PurgeAfterDays` et `LastPlayedAt` ne servent pas encore, voir `docs/taches.md`).

## Ce que le module garde

- `playlists.playlist_challenges` : `Code` (8 caractères, alphabet sans 0, O, 1, I, L ; `ChallengeCode`), `CreatorId` (clé étrangère `RESTRICT` vers `players.players`), `PlaylistId` Deezer, titre tronqué à 100, `Seed`, dates de création et de dernière partie (pour la purge à `PurgeAfterDays`).
- `playlists.playlist_challenge_tracks` : les morceaux figés (id Deezer, artiste, titre, titre affiché, pochette). **Jamais d'audio** (piège 47) ni d'adresse d'extrait (signée, 15 min, piège 14) : elle se redemande à chaque partie par `IPlaylistSource.GetPreviewUrlsAsync`. Le pool de la playlist n'est pas stocké : le tirage se fait à la création, d'après `ChallengeDraw.Pick(joués, n, graine, ISeededShuffle)`.
- Le texte collé par le joueur ne va jamais dans un journal (piège 36).

## RGPD (piège 48)

`PlaylistsPlayerData` exporte les défis du créateur (section `playlists`) et les efface (`ExecuteDelete`, les morceaux partent en cascade). Toute colonne joueur nouvelle entre ici. Tests : `PlaylistsDataTests` (`Piege48_…`).

## Réglages

`Playlists:*` (`PlaylistsRules` : bornes, repli sur le défaut), tableau dans `reglages.md`.

## Création : `POST /api/playlists` (`Application/CreateChallenge.cs`)

- Corps `{ playlist }` (le texte collé, 300 caractères au plus) ; réponse `{ code, playlistTitle }` et **rien d'autre** (piège 31 : ni morceau, ni pochette).
- **Droit** : `[Authorize]` puis `players.tester` relu par `IPlayerPermissions` (comme `catalogue.contribute`) ; un invité n'en a jamais, d'où « créer exige un compte ». Refus 403 `playlists.not_allowed`, **avant toute lecture chez Deezer**. L'ouverture à tous les comptes retirera ce contrôle.
- **Limite** : `Playlists:MaxChallengesPerPlayer` (409 `playlists.limit_reached`) est comptée une première fois avant Deezer (sans verrou), puis recomptée sous le verrou consultatif du créateur (`IChallengeStore.LockCreatorAsync`, espace `PLCR`, exige la transaction Wolverine) **après** la lecture Deezer, pour ne pas tenir la transaction pendant cet appel : deux créations simultanées ne la dépassent pas. Test : `Limite_DeuxCreationsSimultanees_…`.
- **Deezer** : un seul `IPlaylistSource.ReadAsync` par essai, après le droit et la limite. Erreurs : 400 `invalid_playlist` (ni identifiant ni lien), 404 `playlist_not_found` (inexistante **ou privée** : Deezer ne distingue pas, nous non plus), 503 `deezer_unavailable` (panne, rien ne s'en conclut, piège 16), 409 `not_enough_tracks` (moins de `TracksPerChallenge` morceaux jouables).
- **Tirage** : `ChallengeDraw.Pick` avec une graine neuve gardée dans le défi ; code par `ChallengeCode.Generate` (5 essais contre `CodeExistsAsync` ; une égalité simultanée, 1 chance sur des milliards, lèverait l'index unique : 500).
- **Débit** : politique `playlists-write`, 10 en 10 minutes par joueur (chaque création lit Deezer).
- **Journaux** : `PlaylistsLog.ChallengeCreated` (identifiants seulement). Test : `Piege36_…`.
- **Piège de test** : le code Wolverine généré construit lui-même ce que le conteneur sait construire ; `IPlaylistSource` est donc dans `AlwaysUseServiceLocationFor` (`WolverineSetup`), sinon un test ne peut pas y mettre un faux Deezer (`ScriptedPlaylistSource`).
- Reste à faire côté création : le titre de la playlist ne passe pas par `IReservedNames` (il n'est montré qu'avec la route de jeu, à ajouter avec elle ; de même le masquage du code dans les chemins, `LinkSecrets`).
