---
paths:
  - "src/back/InSeconds.Api/Modules/Playlists/**"
  - "src/back/tests/**/Playlists/**"
---
# Module Playlists

Le « Blind test maison » : un compte colle une playlist Deezer publique, 5 morceaux sont tirés et figés dans un défi partageable par lien. Mode, au même titre que Daily : il **implémente** `IPlayerDataContributor` et ne voit aucun autre mode. Point d'entrée `PlaylistsModule.AddPlaylists()` et `AddPlaylistsPlayerData()`. Aujourd'hui : fondations, création d'un défi et nouveau tirage, parties serveur et purge.

## Ce que le module garde

- `playlists.playlist_challenges` : `Code` (8 caractères, alphabet sans 0, O, 1, I, L ; `ChallengeCode`), `CreatorId` (clé étrangère `RESTRICT` vers `players.players`), `PlaylistId` Deezer, titre tronqué à 100, `Seed`, dates de création et de dernière partie (pour la purge à `PurgeAfterDays`).
- `playlists.playlist_challenge_tracks` : les morceaux figés (id Deezer, artiste, titre, titre affiché, pochette). **Jamais d'audio** (piège 47) ni d'adresse d'extrait (signée, 15 min, piège 14) : elle se redemande à chaque partie par `IPlaylistSource.GetPreviewUrlsAsync`. Le pool de la playlist n'est pas stocké : le tirage se fait à la création, d'après `ChallengeDraw.Pick(joués, n, graine, ISeededShuffle)`.
- Le texte collé par le joueur ne va jamais dans un journal (piège 36).

## RGPD (piège 48)

`PlaylistsPlayerData` exporte les défis du créateur (section `playlists`) et les efface (`ExecuteDelete`, les morceaux partent en cascade). Toute colonne joueur nouvelle entre ici. Tests : `PlaylistsDataTests` (`Piege48_…`).

## Réglages

`Playlists:*` (`PlaylistsRules` : bornes, repli sur le défaut), tableau dans `reglages.md`.

## Création : `POST /api/playlists` (`Application/CreateChallenge.cs`)

- Corps `{ playlist }` (le texte collé, 300 caractères au plus) ; réponse `PlaylistChallengeResponse` : `code`, `playlistTitle`, `playlistCoverUrl` (l'image de la playlist, voir « Image de la playlist »), `playableTracks`, `seenTracks` (morceaux de la playlist que ce créateur a déjà vus, ce défi compris) et `smallPlaylist` (moins de `Playlists:SmallPlaylistTracks` morceaux jouables) ; **aucun morceau** (piège 31 : ni artiste, ni titre, ni pochette de morceau).
- **Droit** : `[Authorize]` puis `players.tester` relu par `IPlayerPermissions` (comme `catalogue.contribute`) ; un invité n'en a jamais, d'où « créer exige un compte ». Refus 403 `playlists.not_allowed`, **avant toute lecture chez Deezer**. L'ouverture à tous les comptes retirera ce contrôle.
- **Limite** : `Playlists:MaxChallengesPerPlayer` (409 `playlists.limit_reached`) est comptée une première fois avant Deezer (sans verrou), puis recomptée sous le verrou consultatif du créateur (`IChallengeStore.LockCreatorAsync`, espace `PLCR`, exige la transaction Wolverine) **après** la lecture Deezer, pour ne pas tenir la transaction pendant cet appel : deux créations simultanées ne la dépassent pas. Test : `Limite_DeuxCreationsSimultanees_…`.
- **Deezer** : un seul `IPlaylistSource.ReadAsync` par essai, après le droit et la limite. Erreurs : 400 `invalid_playlist` (ni identifiant ni lien), 404 `playlist_not_found` (inexistante **ou privée** : Deezer ne distingue pas, nous non plus), 503 `deezer_unavailable` (panne, rien ne s'en conclut, piège 16), 409 `not_enough_tracks` (moins de `TracksPerChallenge` morceaux jouables).
- **Spotify** (`Catalogue/Persistence/Spotify`) : `IPlaylistSource` est un routeur (`PlaylistSourceRouter`) : un lien `open.spotify.com/playlist/<id>` (ou `spotify:playlist:`) passe par `SpotifyPlaylistSource`, tout autre texte par `DeezerPlaylistSource`. `SpotifyEmbedClient` lit la page publique `open.spotify.com/embed/playlist/<id>` (JSON `__NEXT_DATA__`, **100 morceaux au plus**, artiste et titre seulement, sans compte) ; ce n'est pas une API et Spotify peut changer la page ou limiter le serveur : une page illisible est `Unavailable` (503 `playlists.spotify_unavailable`, journal 1950), jamais un « introuvable » (comme le piège 16). Chaque morceau est ensuite **cherché chez Deezer** (`SpotifyMatching` : premier artiste et titre nettoyé, premier résultat avec extrait dont titre et artiste concordent), par lots de `RefreshOptions.BatchSize` espacés de `BatchDelay` (aucun réglage de plus) ; au-delà de 20 % de recherches en panne, `Unavailable`. Audio, extraits et images restent ceux de Deezer ; **la pochette Spotify n'est jamais reprise** (la CSP ne l'autorise pas : suite possible). `playlists.playlist_challenges.spotify_playlist_id` garde l'identifiant pour « Tirer 5 autres » (`Challenge.SourceInput`) ; l'id Deezer du défi est un entier négatif stable dérivé de l'identifiant Spotify. La réponse de création rend `sourceTracks` (morceaux lus) et `sourceCapped` (100 atteints) : l'écran en tire « N / M retrouvés » et l'avertissement du « Jouer ». Rien d'autre n'est gardé de Spotify. Hôte de test : `FakeSpotifyPlaylists` (tout est introuvable, jamais d'appel réseau). Tests : `SpotifyPlaylistTests`, `CreatePlaylistChallengeTests` (`Spotify…`).
- **Tirage** : `ChallengeDraw.Pick` avec une graine neuve gardée dans le défi, qui **préfère les morceaux que ce créateur n'a jamais tirés sur cette playlist, puis les moins récemment tirés** (`IChallengeStore.LastDrawnByCreatorAsync` : les morceaux de ses défis précédents sur la même playlist, aucune table de plus ; le mélange de la graine départage les égalités) ; code par `ChallengeCode.Generate` (5 essais contre `CodeExistsAsync`, sous le verrou consultatif `LockCodeAllocationAsync` (espace `PLCD`, tenu jusqu'à la validation qui ajoute le défi) : deux créations simultanées ne tirent pas le même code ; l'index unique reste le dernier filet). Test : `Creation_PlusieursJoueursEnMemeTemps_…`.
- **Débit** : politique `playlists-write`, 10 en 10 minutes par joueur (chaque création lit Deezer).
- **Journaux** : `PlaylistsLog.ChallengeCreated` (identifiants seulement). Test : `Piege36_…`.
- **Piège de test** : le code Wolverine généré construit lui-même ce que le conteneur sait construire ; `IPlaylistSource` est donc dans `AlwaysUseServiceLocationFor` (`WolverineSetup`), sinon un test ne peut pas y mettre un faux Deezer (`ScriptedPlaylistSource`).
- **Titre** : le titre de la playlist (texte libre de Deezer, montré à qui a le lien par `GET /api/playlists/{code}`) passe par `IReservedNames` ; un nom qui prête à confusion (« InSeconds officiel ») est remplacé par `Challenge.GenericTitle` (« Playlist Deezer »), jamais refusé : le créateur ne peut pas changer le titre chez Deezer. Test : `Creation_UnTitreQuiSeFaitPasserPourLeJeu_EstRemplace`.

## Nouveau tirage : `POST /api/playlists/{code}/redraw` (« Tirer 5 autres », même fichier)

Réservé au créateur du défi : un code inconnu, mal écrit ou d'un autre joueur répondent pareil (404 `playlists.challenge_not_found`, sans lecture chez Deezer). Même déroulé que la création (`ChallengeCreationFlow` : droit testeur, limite, un `ReadAsync`, tirage, code), sur la même playlist : un **nouveau défi, un nouveau lien**, qui compte dans la limite. Quand tout a été vu, le tirage **reboucle sans le dire** (les moins récemment tirés d'abord) ; c'est l'écran qui suggère d'ajouter une autre playlist (`seenTracks` égal à `playableTracks`). Pas de table des morceaux vus : le calcul lit les défis du créateur. Tests : `Redraw_…` (`CreatePlaylistChallengeTests`), `Draw_…` (`ChallengeTests`).

## Image de la playlist (exception assumée au piège 31)

`Challenge.PlaylistCoverUrl` garde **l'adresse** (jamais l'image : piège 47) de `picture_medium` de la playlist, seulement si elle est en https sur `*.dzcdn.net` (`DeezerClient.ImageUrl`, 300 caractères au plus : la CSP n'affiche rien d'autre). Elle est montrée en petit à qui a le lien (`GET /api/playlists/{code}`) et à son créateur. C'est une exception connue et voulue (décision du 09/12/2026) : l'image d'une playlist Deezer peut être une mosaïque des pochettes de ses morceaux, ce qui en dit un peu plus que le piège 31 ; elle ne nomme aucun morceau. Aucune autre pochette n'est rendue avant la réponse. Tests : `Creation_GardeLImageDeLaPlaylist_…`, `DeezerClientTests.InfoPlaylist_NeGardeQue…`, `Piege31_…`.

## Jouer : une image du Daily

Mêmes règles et mêmes contrôles que le Daily (seconde tentative piège 51, indices piège 55, plancher d'écoute et verrou du morceau piège 35, barème et réglages `Daily:*` lus à chaud par `IRoundRules`) ; la seule différence : pas de limite d'un défi par jour. Rien ne compte (ni série, ni classement, ni points de groupe).

- **Public, sans joueur** : `GET /api/playlists/{code}` (titre, image, nombre de morceaux, paliers et points, `RetryScorePercent`, indices du défi et seuils d'écoute : de quoi dessiner la manche avant toute partie ; rien qui identifie un morceau, piège 31) et `GET /api/playlists/{code}/previews` (adresse fraîche par rang, jamais gardée piège 14 ; 503 `playlists.deezer_unavailable` si Deezer ne répond pas, piège 16 ; débit `playlists-preview`).
- **Partie serveur** (`Application/PlaySessions.cs`, `[Authorize]` : le cookie d'un invité suffit) : `POST /api/playlists/{code}/sessions` (démarre ou reprend ; une partie par joueur et par défi, `playlists.already_played` / reprise ; lit Deezer AVANT le verrou du joueur ; une partie terminée rend les réponses et aucun morceau à jouer ; `canRedraw` dit que le joueur est le créateur, pour « Tirer 5 autres »), `PATCH /api/playlists/sessions/{id}/listening`, `POST …/hints`, `POST …/answers`. Les routes de partie n'ont pas le code (secret) dans leur chemin. Débit `playlists-play`.
- **État** : `playlists.play_sessions` (statut 0 en cours, 1 terminée ; position, écoute vue par le serveur, tentatives ratées, artiste et titre trouvés, niveau d'indice) et `play_answers` (verdict et score seulement, **jamais le texte saisi**). Pas d'abandon ni d'expiration (choix assumé : le défi est privé).
- **Indices** : l'année des morceaux n'est pas connue du module, le niveau 1 retombe sur les initiales de l'artiste.
- **Règles** : `PlaylistsRules` enveloppe `IRoundRules` (enregistré par `DailyModule` : sans le Daily l'API ne démarre pas, voulu) ; les règles pures sont dans `RoundRuleChecks`.
- **RGPD (piège 48)** : les parties entrent dans l'export et l'effacement du joueur (`PlaylistsPlayerData`).
- Codes de refus : `playlists.session_not_found` (404), `already_played`, `already_answered`, `track_lock_not_released`, `hint_locked`, `hint_limit_reached` (409), `listened_duration_below_verified_minimum` (400), `invalid_answer` (400).
- Code inconnu ou supprimé : 404 `playlists.challenge_not_found`. Le code est un secret, masqué dans les traces (`LinkSecrets`, `/api/playlists` et `/playlists`).
- Tests : `PlayPlaylistChallengeTests` (`Piege31_…`, `Piege16_…`), `PlaylistsDataTests`, `DeezerPlaylistSourceTests`, `SecretPathsTests`.

## Purge : `Application/PlaylistsPurge.cs`

Tâche `playlists-purge-challenges` (`PlaylistsPurgeJob`, `45 3 * * *` UTC, 15 min après la purge des joueurs ; au staging `15 4 * * *`, tourne aussi : elle n'appelle pas Deezer). Une étape, par `bus.InvokeAsync` (`PurgeUnplayedChallenges`) : `IChallengeStore.DeleteUnplayedSinceAsync` supprime en un `ExecuteDelete` les défis dont `COALESCE(last_played_at, created_at)` est plus vieux que `Playlists:PurgeAfterDays` (90 jours, bornes 7 à 365, relu à chaud) ; les morceaux et les parties partent en cascade. Le signal healthchecks.io part tout seul (`JobHeartbeatFilter`). Journal 1901 (un nombre, jamais un code). Tests : `PlaylistsPurgeTests`, `ScheduledJobsTests`.
