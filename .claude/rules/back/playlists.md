---
paths:
  - "src/back/InSeconds.Api/Modules/Playlists/**"
  - "src/back/tests/**/Playlists/**"
---
# Module Playlists

Le « Blind test maison » : un compte colle une playlist Deezer publique, 5 morceaux sont tirés et figés dans un défi partageable par lien. Mode, au même titre que Daily : il **implémente** `IPlayerDataContributor` et ne voit aucun autre mode. Point d'entrée `PlaylistsModule.AddPlaylists()` et `AddPlaylistsPlayerData()`.

Ce fichier porte ce qui vaut pour tout le module. Le reste est dans `playlists-sources.md` (Spotify, playlist à la main, extraits muets et remplacés, préparation en file), `playlists-suivi.md` (« Tes playlists », vérifications, écran de l'admin, signalement, journal) et `playlists-jeu.md` (jouer, défi de groupe), chargés quand on lit un fichier concerné. **`PlaylistsPersistence.cs` et `Domain/Challenge.cs` servent aux trois** : lire celui du sujet touché.

## Qui y accède (`PlaylistsAccess`)

« Accès au mode » ci-dessous : un compte, soit que `Playlists:OpenToAll` est ouvert (à chaud, fermé par défaut), soit qu'il a le droit testeur ; un invité jamais. Le front le lit dans les droits de `GET /api/players/me` (`playlists.access`, contrat `IPlayerFeatures` de Players). Jouer par le lien ne demande rien. Refermer l'interrupteur retire aussi aux non-testeurs la liste et la suppression de leurs playlists ; les liens déjà envoyés restent jouables. Tests : `PlaylistsAccessTests`. `prepare` ne lit pas une playlist à convertir (elle passe par la file) ; le signalement par mail a aussi un plafond par IP (10 par jour, `IpCaps.Report`).

## Ce que le module garde

- `playlists.playlist_challenges` : `Code` (8 caractères, alphabet sans 0, O, 1, I, L ; `ChallengeCode`), `CreatorId` (clé étrangère `RESTRICT` vers `players.players`), `PlaylistId` Deezer, titre tronqué à 100, `Seed`, dates de création et de dernière partie (pour la purge à `PurgeAfterDays`), et deux nombres du tirage (jamais un morceau) : `playable_tracks` (morceaux jouables de la playlist à ce tirage, le « sur N » du panneau « i ») et `announced_tracks` (la taille que Deezer annonçait, Deezer pur seulement ; comparée à la taille de `playlist_sources`, elle donne les nouveaux titres). Nuls pour un défi tiré avant leur ajout.
- `playlists.playlist_challenge_tracks` : les morceaux figés (id Deezer, artiste, titre, titre affiché, pochette). **Jamais d'audio** (piège 47) ni d'adresse d'extrait (signée, 15 min, piège 14) : elle se redemande à chaque partie par `IPlaylistSource.GetPreviewUrlsAsync`. Le pool d'une playlist Deezer n'est pas stocké (celui d'une playlist faite à la main et les ajouts d'une playlist Spotify le sont : `playlist_pool_additions`, `playlists-sources.md`) ; le tirage se fait à la création, d'après `ChallengeDraw.Pick(joués, n, graine, ISeededShuffle)`.
- Le texte collé par le joueur ne va jamais dans un journal (piège 36).

## Décennie des indices

Un morceau de défi ne porte pas d'année : elle se lit par le contrat Catalogue `ITrackReleaseYears` au moment de rendre un indice (prise et reprise). La recherche se met en file à la création d'un défi (tirage, « Tirer 5 autres », playlist à la main), pour ses seuls morceaux figés, et de nouveau au démarrage d'une partie non terminée (défis plus anciens, morceaux échangés depuis, réponses manquées) ; rien ne l'attend. Sans année connue, le niveau 1 donne les initiales de l'artiste. L'année connue à la prise est gardée (`play_sessions.current_hint_year`) : l'indice se fige avec son contenu (piège 55). Pour un morceau de remplacement, la plus ancienne année de lui et de l'original. Tests : `PlayPlaylistChallengeTests` (`Indice_NiveauUn_…`, `Demarrage_ChercheLesAnnees…`), `ReleaseYearTests`.

## RGPD (piège 48)

`PlaylistsPlayerData` exporte les défis du créateur (section `playlists`) et les efface (`ExecuteDelete`, les morceaux partent en cascade). Toute colonne joueur nouvelle entre ici. Tests : `PlaylistsDataTests` (`Piege48_…`).

## Réglages

`Playlists:*` (`PlaylistsRules` : bornes, repli sur le défaut), tableau dans `reglages.md`.

## Création : `POST /api/playlists` (`Application/CreateChallenge.cs`)

- Corps `{ playlist }` (le texte collé, 300 caractères au plus) ; réponse `PlaylistChallengeResponse` : `code`, `playlistTitle`, `playlistCoverUrl` (l'image de la playlist, voir « Image de la playlist »), `playableTracks`, `seenTracks` (morceaux de la playlist que ce créateur a déjà vus, ce défi compris) et `smallPlaylist` (moins de `Playlists:SmallPlaylistTracks` morceaux, les jouables plus les titres sans extrait dont on cherche encore une version, `PlaylistContent.Pending` : la création ne l'attend pas) ; **aucun morceau** (piège 31 : ni artiste, ni titre, ni pochette de morceau).
- **Accès** : celui du mode (`PlaylistsAccess`, voir « Qui y accède »).
- **Limite** : `Playlists:MaxChallengesPerPlayer` (409 `playlists.limit_reached`) est comptée une première fois avant Deezer (sans verrou), puis recomptée sous le verrou consultatif du créateur (`IChallengeStore.LockCreatorAsync`, espace `PLCR`, exige la transaction Wolverine) **après** la lecture Deezer, pour ne pas tenir la transaction pendant cet appel : deux créations simultanées ne la dépassent pas. Test : `Limite_DeuxCreationsSimultanees_…`.
- **Deezer** : un seul `IPlaylistSource.ReadAsync` par essai, après le droit et la limite. Erreurs : 400 `invalid_playlist` (ni identifiant ni lien), 404 `playlist_not_found` (inexistante **ou privée** : Deezer ne distingue pas, nous non plus), 503 `deezer_unavailable` (panne, rien ne s'en conclut, piège 16), 409 `not_enough_tracks` (moins de `TracksPerChallenge` morceaux jouables).
- **Tirage** : `ChallengeDraw.Pick` avec une graine neuve gardée dans le défi, qui **préfère les morceaux que ce créateur n'a jamais tirés sur cette playlist, puis les moins récemment tirés** (`IChallengeStore.LastDrawnByCreatorAsync` : les morceaux de ses défis précédents sur la même playlist, aucune table de plus ; le mélange de la graine départage les égalités) ; code par `ChallengeCode.Generate` (5 essais contre `CodeExistsAsync`, sous le verrou consultatif `LockCodeAllocationAsync` (espace `PLCD`, tenu jusqu'à la validation qui ajoute le défi) : deux créations simultanées ne tirent pas le même code ; l'index unique reste le dernier filet). Test : `Creation_PlusieursJoueursEnMemeTemps_…`.
- **Lecture d'une playlist** : par pages de 200 (`index=`), jusqu'à `Playlists:MaxPlaylistTracksRead` (1200 par défaut) et jamais au-delà du plafond dur `DeezerClient.MaxPlaylistTracks` (1200, soit 6 appels au plus, quelle que soit la limite demandée ni la taille de la playlist). Une page en échec rend toute la lecture indisponible, jamais une liste partielle (piège 16). Les morceaux sans extrait sont écartés après la lecture : le pool jouable est donc plus petit que la playlist (souvent la moitié). Une playlist Deezer qui annonce plus de morceaux que `MaxPlaylistTracksRead` rend `truncatedFrom` (annoncés) et `truncatedAt` (lus au plus) dans la réponse de création, d'où l'avertissement « Playlist très longue » avant de jouer (jamais pour une playlist faite à la main ni Spotify). Tests : `DeezerClientTests` (`Playlist_*`).
- **Débit** : politique `playlists-write`, 10 en 10 minutes par joueur (chaque création lit Deezer, jusqu'à 6 appels, gardés en cache ; une playlist faite à la main relit jusqu'à 50 morceaux, cinq à la fois : au pire 500 appels en 10 minutes sur le quota partagé).
- **Journaux** : `PlaylistsLog.ChallengeCreated` (identifiants seulement). Test : `Piege36_…`.
- **Piège de test** : le code Wolverine généré construit lui-même ce que le conteneur sait construire ; `IPlaylistSource` est donc dans `AlwaysUseServiceLocationFor` (`WolverineSetup`), sinon un test ne peut pas y mettre un faux Deezer (`ScriptedPlaylistSource`).
- **Titre** : le titre de la playlist (texte libre de Deezer, ou le nom saisi par le créateur d'une playlist faite à la main, montré à qui a le lien par `GET /api/playlists/{code}`) passe par `IReservedNames` ; un nom qui prête à confusion (« InSeconds officiel ») est remplacé par `Challenge.GenericTitle` (« Playlist Deezer »), jamais refusé : le créateur ne peut pas changer le titre chez Deezer. Test : `Creation_UnTitreQuiSeFaitPasserPourLeJeu_EstRemplace`.

## Nouveau tirage : `POST /api/playlists/{code}/redraw` (« Tirer 5 autres », même fichier)

Réservé au créateur du défi : un code inconnu, mal écrit ou d'un autre joueur répondent pareil (404 `playlists.challenge_not_found`, sans lecture chez Deezer). Même déroulé que la création (`ChallengeCreationFlow` : accès au mode, limite, un `ReadAsync`, tirage, code), sur la même playlist : un **nouveau défi, un nouveau lien**, qui compte dans la limite. Quand tout a été vu, le tirage **reboucle sans le dire** (les moins récemment tirés d'abord) ; c'est l'écran qui suggère d'ajouter une autre playlist (`seenTracks` égal à `playableTracks`). Pas de table des morceaux vus : le calcul lit les défis du créateur. Tests : `Redraw_…` (`CreatePlaylistChallengeTests`), `Draw_…` (`ChallengeTests`).

## Image de la playlist (exception assumée au piège 31)

`Challenge.PlaylistCoverUrl` garde **l'adresse** (jamais l'image : piège 47) de `picture_medium` de la playlist, seulement si elle est en https sur `*.dzcdn.net` (`DeezerClient.ImageUrl`, 300 caractères au plus : la CSP n'affiche rien d'autre). Elle est montrée en petit à qui a le lien (`GET /api/playlists/{code}`) et à son créateur. C'est une exception connue et voulue (décision du 09/12/2026) : l'image d'une playlist Deezer peut être une mosaïque des pochettes de ses morceaux, ce qui en dit un peu plus que le piège 31 ; elle ne nomme aucun morceau. Aucune autre pochette n'est rendue avant la réponse. Tests : `Creation_GardeLImageDeLaPlaylist_…`, `DeezerClientTests.InfoPlaylist_NeGardeQue…`, `Piege31_…`.

## Purge : `Application/PlaylistsPurge.cs`

Tâche `playlists-purge-challenges` (`PlaylistsPurgeJob`, `40 3 * * *` UTC, 5 min après la purge des joueurs ; au staging `10 4 * * *`, tourne aussi : elle n'appelle pas Deezer). Deux étapes, par `bus.InvokeAsync` : `CloseExpiredGroupChallenges` (marque clos les défis de groupe périmés, voir « Défi de groupe » de `playlists-jeu.md` ; rapport `groupChallengesClosed`) et `PurgeUnplayedChallenges` : `IChallengeStore.DeleteUnplayedSinceAsync` supprime en un `ExecuteDelete` les défis dont `COALESCE(last_played_at, created_at)` est plus vieux que `Playlists:PurgeAfterDays` (90 jours, bornes 7 à 365, relu à chaud) ; les morceaux et les parties partent en cascade. Le signal healthchecks.io part tout seul (`JobHeartbeatFilter`). La même tâche retire les préparations de plus de 6 jours (`PlaylistImport.KeptFor`). Journal 1901 (un nombre, jamais un code). Tests : `PlaylistsPurgeTests`, `ScheduledJobsTests`.

## Supprimer une playlist (`DeletePlaylist.cs`)

Le créateur supprime « sa » playlist (tous ses défis de ce `playlist_id`) : `DELETE /api/playlists/{code}` (accès au mode, 404 `playlists.challenge_not_found` pour un autre joueur), 204. Sous le verrou du créateur, il efface ses défis (les clés en cascade emportent morceaux, **parties de tous les joueurs, amis compris**, et défis de groupe), ses `playlist_pool_additions` et, pour une playlist à la main, son journal ; une playlist Deezer ou Spotify garde sa ligne `playlist_sources` **marquée** (`deleted_at`, `title`) tant qu'**aucun autre créateur** n'a de défi dessus (`MarkDeletedAsync`, `NOT EXISTS`) : c'est la part sans joueur, gardée pour l'admin. `GET /api/playlists/{code}/deletion` dit d'avance ce qui s'arrêterait (`DeletionImpact` : liens **déjà joués par des amis**, défis de groupe en cours, parties d'amis). Redéposer la playlist (`RecordReadAsync`, `ClaimStaleAsync`, `ForceClaimAsync`) lève la marque et le titre. `DeleteOrphansAsync` et `EfRefreshJournal.PurgeAsync` épargnent une source marquée ; `playlists-purge-challenges` l'efface avec son journal après `PlaylistsRules.DeletedRetentionDays` (180) jours. Admin : `GET /api/admin/playlists/deleted` (liste, **aucun joueur**) et `DELETE /api/admin/playlists/deleted/{playlistId}` (404 `playlists.deleted_playlist_not_found` si déjà effacée ou redéposée). Tests : `PlaylistDeletionTests`.
