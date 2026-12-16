---
paths:
  - "src/back/**/*Options*.cs"
  - "src/back/**/Settings/**"
  - "src/back/**/appsettings*.json"
  - "src/back/InSeconds.Api/Modules/*/Application/*Support.cs"
  - "src/back/InSeconds.Api/Modules/*/Application/*Rules.cs"
  - "docs/regles-du-jeu.md"
---
# Réglages

## Mécanisme (`InSeconds.Api/Infrastructure/Settings`)

- Table `infra.settings` : `key` = chemin de configuration complet (`Daily:RetryScorePercent`), `value` en `jsonb`. `DatabaseSettingsConfigurationProvider` l'aplatit dans `IConfiguration` (`SettingsJsonFlattener` : objet → `clé:propriété`, tableau → `clé:0`, `clé:1`…). Il n'ignore que « base, schéma ou table absents » ; toute autre erreur SQL empêche le démarrage (piège 8).
- Lecture par `IOptionsMonitor<T>` : **tout est relu à chaud**. Écrire : `SettingsStore.SetAsync(key, value)` (upsert puis rechargement ; appelant `[NonTransactional]`). Après une écriture SQL directe : `ISettingsReloader.Reload()`.
- **Lu à l'usage, jamais copié** (piège 58) : un réglage se lit par `IOptionsMonitor<T>.CurrentValue` au moment de s'en servir, jamais par `IOptions<T>`, `IOptionsSnapshot<T>` ni copié dans un champ ou un singleton : l'écran d'admin dirait « enregistré » et le jeu garderait l'ancienne valeur jusqu'au redémarrage. Seules les classes d'options **techniques** (`AppOptions`, `HealthchecksOptions`, `YouTubeOptions`, `BrevoOptions`, `EmailRedirectOptions`, `RateLimitingOptions` : la liste `FrozenOptions` de `HotSettingsTests`) sont lues une fois au démarrage ; toute autre classe `…Options` est un réglage à chaud. Tests : `HotSettingsTests` (architecture : ni instantanée ni copie en champ ; intégration : un cas par module, `SetAsync` puis lecture par le service singleton).
- **Quand une valeur prend effet** : tout de suite pour une requête ou un traitement qui commence. Une tâche déjà en cours (contrôle de nuit, passage de suggestion, recherche de clips, formes d'onde) garde les valeurs qu'elle a lues à son départ. La durée du cache Deezer (`CacheSlidingHours`, `CacheMaxHours`, `CacheStaleDays`) : au niveau **mémoire**, elle ne touche que les nouvelles entrées (l'échéance est posée à l'écriture) ; au niveau **base** (playlists), les nouvelles durées s'appliquent tout de suite à la lecture, anciennes lignes comprises (une playlist écrite il y a 30 h n'est plus servie fraîche si `CacheMaxHours` passe de 48 à 24). Le budget d'appels Deezer remplace son limiteur à chaud, l'ancien vit encore 30 s pour ne refuser aucun appel en file. Les listes de noms réservés reconstruisent leur règle au changement.
- Ajouter un réglage = une propriété avec sa valeur par défaut, aucune ligne en base. **Pas de valeur initiale sur une liste ou un dictionnaire** (le binder ajoute les éléments lus à ceux de la valeur initiale : défaut dans une propriété `Effective…`, seule lue par le code). **Pas de clé de dictionnaire décimale** (le binder laisse le dictionnaire vide sans erreur : liste d'objets, comme `DurationScores`) ; clés `string`, entières ou `enum` permises.
- Contrôle : `DailyOptionsStartupCheck` (`DailyOptionsChecks.Problems`) refusent le démarrage sur une valeur incohérente ; à chaud, la valeur fautive retombe sur le défaut (`DailyRules`, `SocialRules`), erreur journalisée une fois par valeur. Un réglage du jeu changé ne fait jamais tomber une partie en cours.

**Modifiables depuis l'admin** (page Système, `GameSettingDefinitions` dans `Daily/Application/Admin/AdminGameSettings.cs`) : `Daily:TracksPerChallenge` (1 à 20), `TrackCooldownPoolPercent` (10 à 90), `RetryScorePercent` (0 à 100), `StreakFreezeEveryDays` (0 à 365), `StreakFreezeMax` (0 à 10), `HintsPerChallenge` (0 à 5) et les quatre seuils d'indices `HintLevel1Seconds` à `HintLevel4Seconds` (secondes entières, 1 à 99 : chacun est un élément de la liste `Daily:HintUnlockDurationsSeconds`, que l'écriture réécrit en entier ; une liste qui ne croît plus est refusée par `DailyOptionsChecks`, on règle le plus haut d'abord ; `GameSettingDefinition.Stored` porte la clé et la valeur réellement écrites). Valeur contrôlée avant l'écriture (bornes + `DailyOptionsChecks` appliqué aux réglages **en vigueur** avec la valeur : un problème déjà en base sur un autre réglage ne la bloque pas, seul ce qu'elle ajoute ; `TracksPerChallenge` refusé en plus si le pool jouable hors cooldown ne suffit pas, `GameSettingDefinitions.PoolProblem` ; le plancher de `TracksPerChallenge` n'est que dans la liste : le démarrage le tolère et retombe sur le défaut), journal 1306. Le reste se règle en SQL. Les seuils d'alerte de l'admin (sauvegarde 26 h, tâches de nuit) sont des constantes du front, pas des réglages.

## Réglages du jeu (`infra.settings`)

| Clé | Défaut | Bornes, remarque |
|---|---|---|
| `Daily:TracksPerChallenge` | `5` | au moins 1 ; ne change que les défis à venir (piège 38) |
| `Daily:TrackCooldownPoolPercent` | `75` | 10 à 90 ; cooldown en jours = ⌊ jouables × part ÷ `TracksPerChallenge` ⌋, recalculé à chaque tirage ; modifiable depuis l'admin |
| `Daily:AllowedDurationsSeconds` | `[0.5,1,1.5,2,3,5,10]` | positifs, moins de 100 s, deux décimales au plus (`numeric(4,2)`) |
| `Daily:DurationScores` | `[{"seconds":0.5,"score":1000},{"seconds":1,"score":850},{"seconds":1.5,"score":700},{"seconds":2,"score":550},{"seconds":3,"score":400},{"seconds":5,"score":250},{"seconds":10,"score":100}]` | liste d'objets ; secondes positives, points non négatifs |
| `Daily:RetryScorePercent` | `70` | 0 à 100 ; part du score de la seconde tentative, 0 la désactive (piège 51) |
| `Daily:HintsPerChallenge` | `2` | 0 à 5 ; indices pour tout le défi (0 : aucun), piège 55 |
| `Daily:HintUnlockDurationsSeconds` | `[1,3,5,10]` | de 1 à 4 durées positives et strictement croissantes, de moins de 100 s, deux décimales au plus (liste : pas de valeur initiale, propriété `EffectiveHintUnlockDurationsSeconds`) ; le niveau `n` s'ouvre à la `n`-ième durée |
| `Daily:StreakFreezeEveryDays` / `StreakFreezeMax` / `StreakLostNudgeMinDays` | `7` / `2` / `2` | non négatifs ; 0 jour : aucun gel gagné |
| `Playlists:RefreshOnOpenAfterSeconds` / `RefreshOnOpenMax` / `RefreshQueueMax` / `RefreshSpacingMs` / `WarmOnOpenMax` | `45` / `5` / `200` / `150` / `3` | 0 à 86400 (0 : plus de vérification, le ▶ relit comme avant ; sous le battement de 60 s du front pour qu'il vérifie à chaque fois) / 1 à 20 / 10 à 2000 / 50 à 2000 / 0 à 10 (0 : seule la vérification légère part à l'ouverture) ; hors bornes : le défaut (`PlaylistsRules`) ; voir `.claude/rules/back/playlists.md` |
| `Playlists:GroupChallengeDays` | `2` | 1 à 14 ; jours pleins après le jour d'ouverture, fin à minuit UTC ; hors bornes : le défaut (`PlaylistsRules`) |
| `Playlists:TracksPerChallenge` / `MaxChallengesPerPlayer` / `PurgeAfterDays` / `MaxPlaylistTracksRead` / `SmallPlaylistTracks` | `5` / `100` / `90` / `1200` / `15` | 1 à 10 / 1 à 500 / 7 à 365 / 10 à 1200 (plafond dur du client Deezer, lecture par pages de 200) / 0 à 100 (0 : jamais de ligne « petite playlist ») ; hors bornes : le défaut (`PlaylistsRules`) ; le minimum de morceaux jouables d'une playlist est `TracksPerChallenge` |
| `Security:OriginCheck:Mode` | `Observe` | `Off` / `Observe` / `Enforce` (autre valeur : `Observe`) ; contrôle d'origine des POST, PUT, PATCH et DELETE sous `/api` (hors `/api/csp-reports`), relu à chaud : `Observe` journalise (1120, Warning) sans bloquer, `Enforce` refuse (403 `common.forbidden`) ; passer en `Enforce` quand le journal 1120 ne montre plus que des origines étrangères (piège 22) |
| `Deezer:RequestBudgetEnabled` / `RequestsPerWindow` / `RequestWindowSeconds` / `MaxQueuedRequests` | `true` / `35` / `5` / `14` | 1 à 1000 / 1 à 60 / 0 à 200 ; hors bornes : le défaut (`DeezerOptions.Effective…`) ; budget d'appels à l'API de Deezer, relu à chaud (piège 16) ; `false` le coupe ; staging : `RequestsPerWindow` à 10 |
| `Deezer:PreviewCacheEnabled` / `PreviewMinRemainingMinutes` | `true` / `12` | 1 à 14 ; hors bornes : le défaut ; mémoire des adresses d'extrait selon leur expiration (piège 14), `false` la coupe |
| `Deezer:CacheSlidingHours` / `CacheMaxHours` / `CacheStaleDays` | `14` / `48` / `30` | 1 à 168 / de la durée glissante à 720 / 0 à 90 ; hors bornes : le défaut (`DeezerOptions.EffectiveCache`, `EffectiveCacheStale`) ; durée du cache des recherches et des playlists : sans lecture, puis plafond après écriture ; `CacheStaleDays` : combien de temps une playlist périmée reste en base pour être servie en dernier recours au ▶ du Blind test maison (0 : jamais) |
| `Social:MaxMembersPerGroup` / `MaxGroupsPerPlayer` / `MaxNameLength` | `15` / `5` / `24` | 2 à 100 / 1 à 50 / 3 à 40 ; hors bornes : défaut |
| `Players:ReservedContains` / `ReservedWords` / `ReservedExact` | listes de départ de `ReservedNameDefaults` | listes de termes ; une liste renseignée remplace celle de départ en entier, une liste vide la garde ; relues à chaud (voir `players-auth.md`) |
| `Catalogue:CoverUrlTemplate` | `https://cdn-images.dzcdn.net/images/cover/{hash}/250x250-000000-80-0-0.jpg` | pochette reconstruite depuis `cover_hash` |
| `Catalogue:SuggestionIndex:Enabled` / `MinLocalResults` | `true` / `10` | index local de l'autocomplétion (piège 57) : interrupteur (fermé, la recherche passe toujours par Deezer et rien n'est écrit) ; nombre de morceaux connus (de 1 à 10) à partir duquel Deezer n'est plus appelé |
| `Catalogue:SuggestionIndex:RetentionDays` / `MaxEntries` | `90` / `200000` | purge nocturne de l'index : durée sans repasser chez Deezer (de 7 à 730 jours), puis plafond de lignes (de 1 000 à 2 000 000), les moins récemment revues d'abord ; hors bornes : le défaut |
| `Catalogue:Refresh:BatchSize` / `BatchDelay` | `10` / `00:00:01.5` | cadence du contrôle nocturne et des candidats (Deezer : ~50 requêtes / 5 s) |
| `Catalogue:Spotify:Address` / `TimeoutSeconds` | `https://open.spotify.com` / `8` | site lu pour une playlist Spotify du Blind test maison (https seulement, sans chemin ; délai de 1 à 60 s) ; une valeur invalide retombe sur le défaut ; la conversion est limitée à 2 à la fois par processus (constante `SpotifyPlaylistSource.MaxConcurrentConversions`) |
| `Catalogue:Suggestions:Enabled` | `false` | interrupteur du passage de suggestion, lancé par « Lancer maintenant » de Sources (fermé : rien n'est lu chez Deezer) |
| `Catalogue:Suggestions:YearTargetPercents` | liste vide : `15, 25, 30, 20, 10` | part visée du pool par tranche d'années (≤ 2009, 2010-2014, 2015-2019, 2020-2022, 2023 et +), 5 valeurs qui font 100, pour la jauge de l'écran « Sources » ; autrement : défaut (liste : pas de valeur initiale, propriété `EffectiveYearTargets`). Les playlists suivies ne sont plus un réglage : table `catalogue.followed_playlists` |
| `Catalogue:Suggestions:PerRun` / `PerListFetch` | `20` / `100` | candidats déposés au plus par passage (le plafond du sas, `Catalogue:Contributions:MaxSasToTreat`, limite aussi le passage) ; morceaux lus par liste (1 à 500) |
| `Catalogue:Suggestions:MinRank` / `IncludeChart` | `0` / `false` | rang Deezer minimal d'un morceau suggéré (à calibrer) ; lire aussi le palmarès du moment |
| `Catalogue:Youtube:Enabled` | `false` | interrupteur général de YouTube (fermé : aucune requête, recherche comme revérification) ; la clé d'API reste hors base (`YouTube:ApiKey`, secret) |
| `Catalogue:Youtube:FindClipsEnabled` | `false` | interrupteur de la recherche automatique des clips (tâche `catalogue-youtube-clips` et recherche à la lecture d'un candidat) ; le bouton « Chercher les clips maintenant » de Sources l'ignore (il exige `Enabled` et une clé) |
| `Catalogue:Youtube:MaxSearchesPerRun` / `CheckIntervalDays` | `100` / `7` | recherches au plus par passage (garde-fou : le vrai plafond est le quota, qu'YouTube ne dit pas ; valeur non positive : défaut) ; âge en jours d'un clip noté avant sa revérification par `catalogue-youtube-clips` (de 1 à 28, la tâche passant chaque nuit : **l'API refuse de démarrer** hors de ces limites, `YoutubeOptionsStartupCheck` ; relu à chaud, une valeur invalide retombe sur 7) |
| `Catalogue:Contributions:Enabled` | `false` | interrupteur des propositions des contributeurs : fermé, la recherche rend une liste vide, toute proposition est ignorée sans le dire et l'écran « Proposer » affiche « fermé pour le moment » (`GET …/contrib/status`) |
| `Catalogue:Contributions:MaxSasToTreat` | `100` | **le plafond du sas, un seul pour les suggestions automatiques et les contributeurs** (champ « Plafond du sas » de Sources) : le sas ne reçoit plus de proposition ni de suggestion (à quelques unités près si deux arrivent ensemble) tant qu'il a déjà autant de candidats à traiter (ignorée en silence) |
| `Catalogue:Contributions:MaxProposalsPerPlayer` | `50` | nombre maximal d'envois non annulés par contributeur, sans repère de temps (à quelques unités près si deux arrivent ensemble ; au-delà, ignorée en silence ; annuler un envoi libère une place) ; pas d'écran admin, à écrire dans `infra.settings` |
| `Catalogue:Votes:MaxOpen` / `MinVotes` | `20` / `3` | morceaux soumis au vote en même temps (l'admin n'en ouvre pas plus) ; total de voix à partir duquel l'écran de l'admin montre un résultat (`voteResultReady`) |
| `Catalogue:Waveform:ComputeOnAdd` / `DelayMinutes` | `true` / `15` | `false` au staging (piège 50) |

## Configuration technique (fichiers `appsettings*.json`, variables d'environnement)

Ces clés sont lues **une fois au démarrage** (ou à l'enregistrement d'un client HTTP) : un changement demande un redémarrage, ce ne sont pas des réglages à chaud (piège 58). Exceptions : `Auth:TrustedOrigins` et `Cors:AllowedOrigins` sont relues à chaque appel par le lien magique et le contrôle d'origine (`AllowedOrigins`), alors que la politique CORS du navigateur se construit au démarrage (`CorsSetup`). Les clés techniques d'une classe qui mêle les deux (`Deezer:BaseUrl`, `ResilienceEnabled`, `PreviewHostSuffix` dans `DeezerOptions`) sont lues par le seul client HTTP, listé dans `AllowedSnapshotReaders` de `HotSettingsTests`.

| Clé | Défaut | Remarque |
|---|---|---|
| `App:PublicUrl` | aucun | adresse absolue exigée au démarrage (liens des emails, sitemap) |
| `Auth:TrustedOrigins` | vide | fronts locaux autorisés à vérifier un lien magique (piège 22) |
| `Cors:AllowedOrigins` | vide | prod et staging seulement |
| `Deezer:BaseUrl` / `ResilienceEnabled` / `PreviewHostSuffix` | `https://api.deezer.com` / `true` / `.dzcdn.net` | `false` et `localhost` dans l'hôte de test et `ApiFactory` |
| `Jobs:Server:Enabled` / `Jobs:Server:WorkerCount` | `true` / `2` | serveur coupé dans les tests d'intégration |
| `Jobs:<id>:Cron` | cron de la tâche | staging décalé de 30 min, `catalogue-refresh` jamais au staging |
| `Healthchecks:PingKey` / `BaseUrl` | vide / `https://hc-ping.com` | sans clé, aucun signal ; clé propre au staging |
| `RateLimiting:Enabled` | `true` | `false` en test |
| `EmailRedirect:To` | vide | obligatoire au staging |
| `Brevo:ApiKey` / `SenderEmail` / `SenderName` | vide | `ApiKey` et `SenderEmail` vérifiés au démarrage en prod et staging |
| `DataProtection:CertificatePath` / `CertificatePassword` | vide | exigés en prod et staging (piège 17) |
| `Database:MigrateOnStartup` | `true` | `false` : migrations par `--migrate-only` seulement |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | absent | export OTLP, prod seulement |
