# Les contrats entre modules (`Contracts/`)

Règle résumée dans le [`CLAUDE.md`](../../CLAUDE.md#règles-dures-vérifiées-en-ci).

## 1. L'idée en une phrase

Chaque module (Players, Catalogue, Gameplay, Daily, Playlists, Live, Social, Notifications) a une partie privée et une partie publique. La partie publique, c'est son dossier `Contracts/`. Un autre module n'a le droit d'utiliser **que** ce dossier, jamais le reste.

```
Modules/Players/
├── Domain/        privé : Player, DeviceSession, règles métier
├── Application/   privé : les endpoints Wolverine et leurs handlers
├── Persistence/   privé : EF, tables du schéma players, IPlayerStore
├── Email/         privé : gabarits des mails
├── Contracts/     PUBLIC : ce que les autres modules peuvent appeler
└── PlayersModule.cs   privé : AddPlayers / MapPlayers (branché par la composition de l'API)
```

C'est le principe d'une « API interne » : `Contracts/` est la vitrine, le reste est la cuisine.

Quatre modules sont des **noyaux** : Players (le joueur), Catalogue (les morceaux), Social (les groupes entre amis et leurs classements) et Notifications (les notifications sur le téléphone). Daily (le défi du jour), Playlists (les défis sur playlist) et Live (le train, en test) sont les **modes de jeu**. Gameplay porte la mécanique d'une manche, faite pour être partagée par les modes, sans table ni route. Un noyau ne connaît aucun mode : quand il a besoin de ce qu'un mode sait, il déclare un contrat dans ses propres `Contracts/` et le mode l'implémente.

## 2. Ce qu'on met dans `Contracts/`

Trois sortes de choses, et rien d'autre :

1. **Des interfaces** (des « ports ») : ce qu'un module sait faire pour les autres. Exemple : « donne-moi le joueur courant », « accorde un gel ».
2. **Des DTO et des règles pures** : les données qui traversent la frontière (des `record` simples, sans comportement, jamais une entité EF), et quelques règles sans état partagées (`PseudoRules`).
3. **Des événements** Wolverine, quand un léger décalage est sans effet. Aucun n'existe aujourd'hui : tous les besoins croisés actuels veulent leur réponse dans la même transaction.

L'implémentation de l'interface reste dans la partie privée du module (souvent `Persistence/`), et l'injection de dépendances fait le lien.

## 3. Les contrats du code

| Contrat | Module propriétaire | Implémenté par | Utilisé par |
|---|---|---|---|
| `ICurrentPlayer` | Players | `ClaimsCurrentPlayer` (`Players/Auth`, claims du cookie) | Players, Daily, Social, Live |
| `IPlayerSessions` | Players | `EfPlayerSessions` | l'authentification par cookie (`Players/Auth`) |
| `IPlayerDirectory` | Players | `EfPlayerDirectory` | Daily, Social, Playlists, Live (pseudos affichés) ; Playlists aussi pour l'adresse du joueur qui signale un problème (`FindContactAsync`) |
| `IPlayerFeatures` | Players | les accès qu'un mode ouvre sans ligne en base (Playlists : `playlists.access`) | `GET /api/players/me` |
| `IPlayerPermissions`, `IPermissionDeclaration` | Players | `EfPlayerPermissions` ; chaque module déclare ses droits par `IPermissionDeclaration` (Players : `players.tester`, Catalogue : `catalogue.contribute`) | les modes en test, Live et Playlists (le droit `players.tester`) |
| `IPlayerDevices` | Players | `EfPlayerDevices` | Notifications (les appareils encore connectés) |
| `IPlayerActivitySource` | Players | `DailyActivitySource`, `PlaylistActivitySource`, `LiveActivitySource` (les jours où un joueur a joué dans le mode, qui y avait déjà joué, combien de temps ses parties sont gardées) | Players, par `PlayerActivity`, qui réunit les modes : les joueurs différents d'un jour, comptés chaque nuit, ceux de chaque mode pour la page Jour de l'admin, et l'audience d'un mode ou de tous (page Audience) |
| `INotificationSource` | Notifications | `DailyNotifications` ; chaque mode déclare ses notifications | Notifications |
| `PseudoRules` | Players | règle pure (caractères permis) | Players (pseudos), Social (noms de groupe) |
| `IReservedNames` | Players | `ReservedNames` | Players (pseudos), Social (noms de groupe), Playlists (titres de playlist) |
| `IPlayerDataContributor` | Players | `DailyPlayerData`, `SocialPlayerData`, `CataloguePlayerData` (les propositions et votes des contributeurs), `PlaylistsPlayerData`, `NotificationsPlayerData`, `LivePlayerData`, enregistrés en un seul endroit (`ApiComposition.AddPlayerDataContributors`, partagé par l'API et les commandes de secours) | Players (`PlayerDataExporter`, `AccountErasure` : export et effacement d'un compte), commandes `--export-player` / `--delete-player` |
| `ITrackDirectory` | Catalogue | `EfTrackDirectory` | Daily, commande `--export-player`, Live (tirer et corriger un morceau) |
| `ITrackPreviews` | Catalogue | `DeezerTrackPreviews` | Daily (adresse de l'extrait), Live (au départ d'un morceau) |
| `IPlaylistCovers` | Catalogue | `DeezerPlaylistCovers` | Playlists (l'image de l'aperçu d'un lien) |
| `ITrackSubstitutions` | Catalogue | `TrackSubstitutions` | Playlists (le pool stocké, l'écran de l'admin, les titres indisponibles, le réalignement des défis déjà tirés sur les couples refusés) |
| `ISubstitutionUsage` | Catalogue | `PlaylistSubstitutionUsage` **dans Playlists** (les titres d'origine qu'une playlist utilise, les playlists qui utilisent un titre ; lecture seule, rien d'appelé chez Deezer ni Spotify, ni pseudo ni code de lien) | Catalogue, la revue des remplacements de l'admin (`?playlist=`, « Utilisé dans »), par `SubstitutionPlaylistLinks`, qui réunit les modes |
| `ITrackFeedback` | Catalogue | `EfLiveVoteStore` **dans Live** (les votes « Encore » et « Moins souvent » par morceau : des totaux, jamais un joueur) | Catalogue, la liste des morceaux de l'admin, par `TrackFeedbackTotals`, qui additionne les modes |
| `ITrackDifficulty` | Catalogue | `EfLiveResultStore` **dans Live** (par morceau : réponses, réussites, secondes écoutées ; des totaux, jamais un joueur) | Catalogue, la liste des morceaux de l'admin, par `TrackFeedbackTotals` |
| `IPlaylistSearchListener` | Catalogue | `PlaylistCountsAfterSearch` **dans Playlists** (recompte les jouables et les muets) | Catalogue, à la fin de la recherche en arrière-plan des versions jouables d'une playlist Deezer (`ResolveSubstitutionsHandler`) |
| `IPlaylistSource` | Catalogue | `PlaylistSourceRouter` (Deezer, Spotify, Apple Music) | Playlists (lire et vérifier une playlist collée, chercher un morceau ; `PeekAsync` : ce que le cache garde, sans appel ni écriture, pour l'admin et les titres indisponibles) |
| `IPlaylistConversions` | Catalogue | `PlaylistConversions` | Playlists (préparation en file des playlists Spotify et Apple Music ; « Tes playlists », qui dit aussi si un service est ouvert, `IsOpen`) |
| `ITrackReleaseYears` | Catalogue | `TrackReleaseYears` | Playlists (l'année des indices) |
| `ITrackWaveforms` | Catalogue | `EfTrackWaveforms`, enveloppé par `LoggedTrackWaveforms` | Daily (forme d'onde envoyée avec le morceau), Live |
| `ITrackUsage` | Catalogue | `EfTrackUsage` **dans Daily**, ajouté au conteneur (un futur mode ajoute le sien) | Catalogue, par `ITrackPoolUsage` |
| `ITrackPoolUsage` | Catalogue | `TrackPoolUsage` (réunit l'`ITrackUsage` de chaque mode) | Catalogue (pool de l'admin, suppression et désactivation d'un morceau déjà utilisé, actualisation depuis Deezer avec noms gardés, taux « Trouvé » de l'artiste d'un candidat du sas : un agrégat calculé à la lecture de la liste), Live (jamais un morceau d'un défi en cours) |
| `TrackRound`, `RoundOutcome`, port de correction | Gameplay | Gameplay | Daily, Playlists, Live |
| `IRoundRules` | Gameplay | `DailyRules` **dans Daily** (les réglages du défi du jour) | Playlists, Live (mêmes paliers et même barème) |
| `IAccountCreationHook` | Players | `DailyStreakGrants` **dans Daily** (le gel offert) | Players, à la création d'un compte (`AccountSignIn`), dans sa transaction |
| `IGroupMemberships` | Social | `GroupMemberships` **dans Social** | Playlists (un défi proposé à un groupe : seul un membre voit le groupe), Live (reconnaître les amis de groupe d'un joueur, classer son groupe en fin de partie), Daily (résultat du lundi des groupes) |
| `IMemberScoreSource` | Social | `DailyMemberScores` **dans Daily** | Social (le classement d'un groupe par score, jour, semaine et jour passé, un par mode) |
| `ISitemapContributor` | `Infrastructure/Seo` | `DailySitemapContributor` **dans Daily** (les jours passés publiés) | `/sitemap.xml` (pages fixes, puis celles de chaque module) |

`TrackTitles` (le titre montré au joueur, sans parenthèses ni crochets) est aussi dans `Catalogue/Contracts` ; il n'est lu aujourd'hui que par Catalogue, qui remplit `TrackInfo.DisplayTitle` avec.

Exemple : `IPlayerSessions.GetStatusAsync` renvoie un `DeviceSessionStatus(IsActive, IsAdmin, LastSeenAt, Permissions)`. L'authentification n'a pas besoin de savoir qu'il existe une table `players.device_sessions`, une colonne `revoked_at` ou une suppression du joueur : elle reçoit juste « actif ou pas ». Si Players change ses tables, l'authentification ne bouge pas.

`ITrackUsage` montre l'inversion : Catalogue a besoin de savoir si un morceau a déjà servi, mais l'usage se calcule sur les tables des modes (`daily.challenge_tracks`, et les parties de chaque futur mode). Catalogue déclare le port dans ses propres `Contracts`, chaque mode l'implémente, et `ITrackPoolUsage` les réunit : Catalogue ne connaît aucun mode. Un consommateur n'injecte jamais `ITrackUsage` seul (il recevrait celui du dernier mode enregistré). `IPlayerDataContributor`, `IMemberScoreSource` et `IPlaylistSearchListener` suivent le même schéma.

## 4. Comment la règle est vérifiée

C'est un test qui casse la CI, pas une convention. Les tests sont dans `src/back/tests/InSeconds.ArchitectureTests/` (NetArchTest) :

- `ModuleDependencyTests.cs` : un module n'utilise des autres que leur dossier `Contracts` (les modules sont découverts sous `InSeconds.Api.Modules`, un nouveau module est contrôlé dès qu'il existe), et les règles de voisinage entre noyaux, modes et Gameplay ;
- `HandlerRulesTests.cs` : les règles des handlers, et qu'un noyau ne voit aucun mode (`UnNoyau_NeVoitAucunMode`) ;
- `ModuleRules.cs` : la liste des noyaux et des modes.

Les autres fichiers du dossier (`PersistenceTests`, `ClockUsageTests`, `InfrastructureDependencyTests`, `ProjectDependencyTests`) tiennent les autres règles dures.

Côté front, Sheriff (`sheriff.config.ts`) tient le même principe : `gameplay` et `social` ne connaissent aucun mode, deux modes ne s'importent jamais ; `daily` importe `gameplay` et `account`.

## 5. Les modes et Social

Partager un noyau ne veut pas dire lire ses tables. Un mode utilise Players et Catalogue **par leurs contrats**, comme Daily. Il n'a pas besoin d'un dossier `Contracts/` s'il n'expose rien : il implémente les contrats des noyaux.

```
              Daily  (un autre mode ne le verra jamais)
                │
        ┌───────┼──────────────┐
        ▼       ▼              ▼
   Gameplay   Players/Contracts   Catalogue/Contracts   Social/Contracts
                  ▲                                          ▲
                  └──────────────── Social ──────────────────┘
                                    Daily implémente IMemberScoreSource
```

- **Le joueur** : `ICurrentPlayer` pour savoir qui joue, `IPlayerDirectory` pour afficher un pseudo, sans jamais voir les appareils ni le rôle admin. Pour un joueur, l'email n'en sort que par `FindContactAsync`, et seulement pour un mail qu'il envoie lui-même (le « Répondre à » d'un signalement) : jamais dans une réponse ni un journal. `ListAccountsAsync`, réservée à l'admin, le porte aussi.
- **Les morceaux** : `ITrackDirectory` (rang Deezer, année, état de l'extrait, genres de l'album, thèmes), `ITrackPreviews`, `ITrackWaveforms`, `ITrackReleaseYears` (l'année de première sortie d'un morceau Deezer, au pool ou non, cherchée en arrière-plan), `IPlaylistSource` (une playlist Deezer collée par un joueur : morceaux jouables seuls, rien n'est gardé), `ITrackSubstitutions` (la version jouable d'un titre Deezer sans extrait : appliquer en lot en lecture seule, mettre en file la recherche, refuser un couple, lire les couples refusés d'originaux (`PeekRejectedAsync`, que Playlists relit pour réaligner un défi déjà tiré) ; aucun interrupteur).
- **L'effacement d'un compte** : Players expose `IPlayerDataContributor`, chaque module qui garde des données d'un joueur l'implémente, `AccountErasure` et `PlayerDataExporter` les appellent tous dans la même transaction.
- **Le classement** : Social ne connaît aucun mode ; les scores du jour, de la semaine et d'un jour passé de chaque membre arrivent par `IMemberScoreSource`, que Daily implémente (un classement par mode, jamais une moyenne des modes). Un mode ne voit de Social que ses contrats.

Si un mode lisait directement les entités de Players ou de Catalogue, une évolution faite pour lui dans ces noyaux pourrait casser un autre mode.

## 6. Ce qu'on perdrait sans `Contracts/`

- **Aucune frontière vérifiable.** Tout le monde pourrait injecter `IPlayerStore`, charger un `Player` et le modifier, comme un `DbContext` injecté partout.
- **Des modules soudés.** Renommer une colonne de Players obligerait à corriger chaque mode ; l'indépendance des modes ne tiendrait qu'à la discipline.
- **Des invariants contournables.** Piège 30 : un compte connecté a déjà été converti par erreur parce que n'importe quel code touchait `Player`. Seul Players modifie un `Player`, par ses méthodes métier ; les autres demandent par contrat.

## 7. Garder les contrats légers

- **Pas de `Contracts/` par principe** : un module qui n'expose rien n'en a pas.
- **Un contrat naît d'un besoin réel**, pas « au cas où ».
- **Des DTO étroits** : `PlayerSummary(Id, Pseudo)`, pas l'entité entière.
- **Synchrone ou événement ?** Interface quand l'appelant a besoin de la réponse tout de suite ou dans la même transaction (le gel doit être visible au récap, d'où `IAccountCreationHook`). Événement Wolverine par l'outbox quand un léger décalage est sans effet.
- **Clés étrangères entre schémas** : déclarées par le nom du type, sans navigation EF. La base garde son intégrité sans que le code traverse la frontière.

## 8. Point d'attention

Aucun contrat d'un **mode** n'est vu par un **noyau** : le gel offert à la création d'un compte passe par `Players.Contracts.IAccountCreationHook`, que Daily implémente (plus aucune exception nommée).
