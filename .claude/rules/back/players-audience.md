---
paths:
  - "src/back/InSeconds.Api/Modules/Players/Application/{AdminAudience*,PlayerActivity}.cs"
  - "src/back/InSeconds.Api/Modules/Players/Domain/{AudienceReport,ArrivalSources,ReturnCohorts}.cs"
  - "src/back/InSeconds.Api/Modules/Players/Contracts/IPlayerActivitySource.cs"
  - "src/back/InSeconds.Api/Modules/**/*ActivitySource.cs"
  - "src/back/tests/**/{AdminAudience*,AudienceReport*,ArrivalSources*,ReturnCohorts*}.cs"
---
# L'audience, tous modes

Players lit les jours joués de chaque mode par `IPlayerActivitySource`, sans en nommer aucun : `PlayerActivity` réunit les sources. Un joueur compte une fois par jour, quel que soit le nombre de modes.

- `GET /api/admin/players/audience/stats?days=7|30|90&mode=` (`AdminAudienceStats.cs`, page Audience ; sans `mode` : tous) : tout le calcul est dans `Domain/AudienceReport.cs`, pur, sur les jours joués (`PlayerActivity.ReadPlaysAsync`) et les arrivées (`IPlayerDirectory.ListArrivalsAsync`), à la lecture, rien de stocké, que des comptes. La période = les N derniers jours **terminés** (aujourd'hui exclu). Joueurs par jour (moyenne, jamais sur un jour d'avant le premier jour du mode) ; habitués (au moins `RegularDays` = 4 jours sur les 7 derniers de la période, **tous modes mêlés** sans `mode`) ; nouveaux restés (ont joué 7 jours après leur arrivée, sur ceux dont ce jour tombe **dans la période**, pour que 7 jours ait un sens).
- `Previous` = la période d'avant, vide si le premier jour du mode est plus récent que son début, **ou si le mode purge ses parties avant deux périodes et sept jours** (`IPlayerActivitySource.KeptDays` ; tous modes : le plus court ; les nouveaux restés sont arrivés jusqu'à sept jours avant la période). Avec 90 jours de conservation, le Live et les playlists n'ont donc pas de comparaison sur 90 jours, ni « tous ». Assumé : sur 90 jours, les nouveaux restés de ces modes perdent les arrivées déjà purgées, et la période entière est incomplète si `Playlists:PurgeAfterDays` descend sous 90.
- Semaines pleines de 7 jours finissant hier (4 au moins, 12 sur 90 jours), chaque joueur une fois : habitué (la dernière semaine donne donc le chiffre du haut), sinon nouveau (son tout premier jour, dans ce mode ou tous modes, parmi ce qui est encore en base), sinon autre.
- Sources regroupées à la lecture par `ArrivalSources` (`l.instagram.com` avec `instagram`, moteurs de recherche en `search`, site inconnu en `other`, `unknown` sans source), retours J+1 / J+7 par `ReturnCohorts` (éligible si `jour + n < aujourd'hui`). **Un mode qui n'est pas celui de l'accueil** (`CountsEveryArrival` à `false`) ne compte que les arrivées de qui l'a joué le jour même, et la réponse le dit (`everyArrival`, texte propre à l'écran) ; le Défi, et « tous », comptent toutes les arrivées.
- Période hors 7/30/90 : 400 `admin.invalid_period` ; mode inconnu : 400 `admin.invalid_mode`.

Tests : `AudienceReportTests`, `ArrivalSourcesTests`, `ReturnCohortsTests`, `AdminAudienceStatsTests`, `AdminAudienceTests`.
