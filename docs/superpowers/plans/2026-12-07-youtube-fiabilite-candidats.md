# YouTube, indicateur de fiabilité des candidats : plan d'implémentation

> **Pour les agents** : sous-compétence obligatoire : `superpowers:subagent-driven-development` (recommandée) ou `superpowers:executing-plans`. Les étapes utilisent des cases à cocher (`- [ ]`).

**Objectif** : pour chaque candidat du sas « À valider », trouver sa vidéo YouTube, montrer ses vues (en entier) dans une pastille rouge après celle de Deezer, et laisser l'admin changer la vidéo en collant un lien.

**Architecture** : un projet client `InSeconds.YouTube` (ports, cache mémoire des lectures de 24 h), quatre colonnes sur `catalogue.candidates` (identifiant, état, date de vérification, essais), une recherche en file dès la lecture d'un candidat plus une tâche quotidienne à 6 h 30 UTC, une vérification hebdomadaire des identifiants. Côté Angular : une source `youtube` de plus dans la bande d'indicateurs, son panneau, une popup avec le lecteur et un groupe dans Sources.

**Technologies** : .NET 10, Wolverine, EF Core, Hangfire, Angular 22 zoneless, Vitest, Playwright.

**Spec** : [`docs/superpowers/specs/2026-12-07-youtube-fiabilite-candidats-design.md`](../specs/2026-12-07-youtube-fiabilite-candidats-design.md), alignée sur le ticket #816 (lot 2 de l'epic #814) ; à lire avec ce plan, y compris sa section « Écarts ».

**Livraison (découpage de #816)** : **PR 2a** = tâches 0 à 10 (back), **PR 2b** = tâches 11 à 15 (front, CSP, `/privacy`, E2E). 2b part de `env/staging` une fois 2a fusionnée.

## Contraintes globales

- Quota Google : `search.list` plafonné à **100 appels par jour** par défaut, remise à zéro à minuit **heure du Pacifique** (8 h UTC l'hiver, 7 h UTC l'été) ; `videos.list` coûte **1 unité** pour **50 identifiants** au plus ; **YouTube ne donne pas le quota restant** : on s'arrête sur la réponse « quota épuisé », on ne compte rien d'autre que pour l'affichage ; rien ne dépend du chiffre 100. Relire <https://developers.google.com/youtube/data/determine_quota_cost> avant de coder.
- **Aucune donnée YouTube en base hors** `youtube_video_id`, `youtube_state`, `youtube_checked_at`, `youtube_search_attempts` (jamais de vues, titre, chaîne ni durée) ; **aucun score, tri ni historique à partir des vues** ; vues **affichées en entier**, jamais abrégées. Cache mémoire des lectures : **24 h**, valeur périmée servie **7 jours au plus** en cas de panne.
- Clé d'API : configuration (`.env.prod`), jamais dans `infra.settings`, un journal ou le dépôt. **Clé absente : la fonction est masquée** (aucun bloc YouTube sur la carte, aucun bouton). Pas de recherche au staging.
- Jamais d'artiste, de titre, de clé ni d'adresse de vidéo dans un journal (piège 36) ; une erreur de YouTube ne change jamais l'état d'un candidat (piège 16) ; le prochain piège est le **56**.
- Lecteur : au moins 200 x 200 px, rien devant, pas de lecture automatique, Referer conservé, paramètre `origin`, l'extrait Deezer s'arrête à l'ouverture ; origine (`youtube.com` ou `youtube-nocookie.com`) choisie **après lecture de Player Parameters**. CSP : `frame-src` ajouté, **CSP laissée en report-only**.
- Formats de lien acceptés : `youtube.com/watch?v=`, `m.youtube.com`, `music.youtube.com/watch?v=`, `youtu.be/<id>`, `youtube.com/shorts/<id>`, `/embed/<id>`, `/live/<id>`, `youtube-nocookie.com/embed/<id>`, identifiant seul ; hôtes **exacts**, aucune redirection suivie.
- Règles du dépôt : `CLAUDE.md` (racine, `src/back`, `src/front`), commit par Clément (variables `GIT_*`, message en fichier, jamais de `Co-Authored-By`, jamais de tiret cadratin), code Wolverine régénéré avant les tests, OpenAPI et NSwag régénérés et commités avec le reste.
- Test ciblé : `dotnet test --project tests/InSeconds.UnitTests/InSeconds.UnitTests.csproj --filter-class "*NomDeClasse"` (idem `InSeconds.IntegrationTests`, Docker requis).

## Review Focus (chacun testé dans la tâche qui le possède)

1. Un candidat **supprimé ou ajouté au pool pendant une recherche** ne fait jamais échouer le lot, et un identifiant déjà posé n'est jamais écrasé par la recherche (tâches 5 et 7).
2. Un lien collé **piégé** : hôte ressemblant, identifiants dans l'URL, `javascript:`, identifiant de 10 ou 12 caractères, identifiant seul (tâche 2).
3. **Quota épuisé au milieu d'un lot** : résultats déjà obtenus gardés, plus aucune recherche jusqu'à minuit du Pacifique, bascule d'heure d'été comprise (tâche 7).
4. **Vidéo supprimée ou privée** : au rafraîchissement du cache (« indisponible »), et à la vérification hebdomadaire (identifiant effacé) (tâches 4 et 8).
5. **Panne de YouTube avec cache** : valeur périmée servie avec son heure, jamais au-delà de 7 jours ; jamais de vue en base (test du modèle, piège 56) (tâches 4 et 5).

## Structure des fichiers

- Créer `src/back/InSeconds.YouTube/` : `InSeconds.YouTube.csproj`, `Ports.cs`, `YouTubeClient.cs`, `VideoDetailsCache.cs`, `YouTubeLinks.cs`, `YouTubeServiceCollectionExtensions.cs`.
- Dans `InSeconds.Api/Modules/Catalogue/` : créer `Application/VideoMatcher.cs`, `Application/FindClips.cs` (options, porte du quota, message, tâche), `Application/CheckClips.cs`, `Application/CandidateVideos.cs` (routes admin) ; modifier `Domain/Candidate.cs`, `Domain/ICandidateStore.cs`, `Persistence/EfCandidateStore.cs`, `Persistence/CatalogueConfigurations.cs`, `Application/Candidates.cs`, `Application/CatalogueSupport.cs`, `Application/Sources.cs`, `CatalogueModule.cs`, `Infrastructure/Messaging/WolverineSetup.cs`, `appsettings.Staging.json`.
- Créer `src/back/InSeconds.Api.Testing/YouTube/FakeYouTubeHandler.cs`.
- Front (`src/front/InSeconds.Client/src/app/admin/`) : `domain/candidates.ts`, `domain/youtube-links.ts`, `data-access/catalogue.api.ts`, `data-access/candidates.store.ts`, `data-access/sources.store.ts`, `ui/candidates/candidate-indicators/`, `feature/candidates/candidate-video-dialog/`, `feature/sources/sources.page.ts` ; plus `public/logos/`, `public/i18n/{fr,en}.json`, `src/styles.scss`, `nginx/csp.conf.template`, `scripts/check-nginx-headers.sh`, `/privacy`.

---

## PR 2a : le back

### Task 0 : Branche de travail

- [ ] Créer un worktree `feat/youtube-clips-back` depuis `env/staging` (skill `superpowers:using-git-worktrees`) : la branche actuelle porte du travail sans rapport.
- [ ] Y copier la spec et ce plan ; PR brouillon vers `env/staging` avec le brief (`.github/ISSUE_TEMPLATE/brief.md`), liée à #816 ; dire dans le corps de la PR que le « go » est donné par l'approbation de la spec.

### Task 1 : La durée du morceau chez Deezer

**Fichiers** : modifier `InSeconds.Deezer/Ports.cs` (`DeezerTrack`), `InSeconds.Deezer/DeezerClient.cs` (DTO ~370), `Modules/Catalogue/Domain/Track.cs` (`TrackMetadata`), `Domain/Candidate.cs`, `Persistence/EfCandidateStore.cs` (`SaveCandidateReadsAsync`), `Persistence/CatalogueConfigurations.cs`, `Application/CatalogueSupport.cs` (`TrackMapping.ToMetadata`), `InSeconds.Api.Testing/Deezer/FakeDeezerHandler.cs` (`TrackJson`) ; migration `AddCandidateDuration` (skill `migration-ef`). Tests : `DeezerClientTests`, `tests/InSeconds.IntegrationTests/Catalogue/CandidateTests.cs`.

**Interfaces** : produit `DeezerTrack.DurationSeconds : int?` et `TrackMetadata.DurationSeconds : int?` (dernier paramètre, défaut `null`), `Candidate.DurationSeconds : int?` (colonne `duration_seconds`, vide = inconnu).

- [ ] Écrire `DeezerClientTests.GetTrack_LitLaDuree` (`"duration": 213` → 213) et `GetTrack_SansDuree_RendNull`, et `CandidateTests.Lecture_GardeLaDuree` (un candidat lu sur le faux Deezer a `duration_seconds`).
- [ ] Lancer : attendu **échec**.
- [ ] Ajouter `duration` au DTO, à `DeezerTrack`, `TrackMetadata`, `Candidate.RecordRead`, `SaveCandidateReadsAsync`, `TrackMapping.ToMetadata`, à la configuration EF, et au faux Deezer (`TrackJson`, valeur déduite de l'identifiant) ; migration générée et relue ; code Wolverine régénéré.
- [ ] Lancer `*DeezerClientTests` et `*CandidateTests` : **succès**. Commit « Deezer : lire la duree du morceau ».

### Task 2 : Le projet `InSeconds.YouTube` et l'analyse des liens

**Fichiers** : créer `InSeconds.YouTube/InSeconds.YouTube.csproj` (calqué sur `InSeconds.Deezer.csproj`, aucune référence interne), `InSeconds.YouTube/YouTubeLinks.cs` ; modifier `InSeconds.slnx`, `InSeconds.Api/InSeconds.Api.csproj`, `ProjectDependencyTests` (le projet ne connaît rien d'autre). Test : `tests/InSeconds.UnitTests/YouTube/YouTubeLinksTests.cs`.

**Interfaces** : produit `public static bool YouTubeLinks.TryParseVideoId(string? input, out string videoId)`.

- [ ] Écrire `YouTubeLinksTests` : `[Theory]` des formats acceptés → `dQw4w9WgXcQ` (watch avec `&t=42s` et `&list=…`, `m.`, `music.`, `youtu.be/ID?si=x`, `shorts/ID`, `embed/ID`, `live/ID`, `youtube-nocookie.com/embed/ID`, **identifiant seul**, espaces autour) ; `[Theory]` des refus (playlist seule, `/channel/…`, `youtube.com.evil.com`, `evil.com/?v=ID`, `https://user:pw@youtube.com/watch?v=ID`, `javascript:…`, identifiant de 10 ou 12 caractères, vide, `null`, `ftp://`).
- [ ] Lancer : **échec**. Implémenter (`Uri.TryCreate` absolu, `http` ou `https`, pas d'`UserInfo`, hôte comparé **exactement** à une liste fermée, identifiant validé par `^[A-Za-z0-9_-]{11}$`, ou la valeur entière si elle est déjà un identifiant).
- [ ] Lancer : **succès**, puis `dotnet build InSeconds.slnx`. Commit « YouTube : projet client et analyse des liens ».

### Task 3 : Le client YouTube et son faux

**Fichiers** : créer `InSeconds.YouTube/Ports.cs`, `YouTubeClient.cs`, `YouTubeServiceCollectionExtensions.cs`, `InSeconds.Api.Testing/YouTube/FakeYouTubeHandler.cs` ; modifier `WolverineSetup.cs` (service location des ports), la composition (`AddYouTube`), l'hôte de test (transport remplacé comme `ReplaceDeezerHttpHandler`), `ApiFactory` (`FakeYouTube`). Test : `tests/InSeconds.UnitTests/YouTube/YouTubeClientTests.cs`.

**Interfaces** :
```csharp
public sealed record VideoDetails(string VideoId, string Title, string Channel, long? Views, int? DurationSeconds, DateTimeOffset? PublishedAt, bool Embeddable);
public abstract record VideoSearchLookup { Found(IReadOnlyList<string> VideoIds); QuotaExceeded; Unavailable; }
public abstract record VideoDetailsLookup { Found(IReadOnlyList<VideoDetails> Videos); QuotaExceeded; Unavailable; }
public interface IVideoSearch { Task<VideoSearchLookup> SearchAsync(string query, CancellationToken ct = default); }  // type=video, videoCategoryId=10, 5 résultats
public interface IVideoDetailsSource { bool IsConfigured { get; } Task<VideoDetailsLookup> GetVideosAsync(IReadOnlyCollection<string> videoIds, CancellationToken ct = default); } // découpe par 50
public sealed class YouTubeOptions { Section = "YouTube"; string? ApiKey; string BaseUrl; bool ResilienceEnabled = true; }
```

- [ ] Écrire `YouTubeClientTests` (transport factice) : recherche → identifiants ; `videos` → `VideoDetails` (durée ISO 8601 `PT3M33S` → 213, vues en texte → `long`, `status.embeddable`) ; une vidéo absente de la réponse est absente du résultat ; 403 `quotaExceeded` → `QuotaExceeded` ; autre 403, 5xx, délai → `Unavailable` ; **clé vide : `IsConfigured` faux et aucun appel réseau** ; 120 identifiants → 3 appels ; **aucune nouvelle tentative** d'une recherche ; la clé n'apparaît dans aucun journal capturé.
- [ ] Lancer : **échec**. Implémenter `YouTubeClient` (client HTTP typé, clé en paramètre `key`, résilience sans nouvelle tentative), `AddYouTube`, `ReplaceYouTubeHttpHandler`.
- [ ] Écrire `FakeYouTubeHandler` : conventions par mot de la requête (`ambiguous` rend deux vidéos proches, `missing` aucune, `quota` une 403 `quotaExceeded`, `down` une 503), état singleton gardant les requêtes et un `Intercept`.
- [ ] Lancer `*YouTubeClientTests` : **succès** ; code Wolverine régénéré. Commit « YouTube : client, faux et branchement ».

### Task 4 : Le cache des lectures

**Fichiers** : créer `InSeconds.YouTube/VideoDetailsCache.cs` ; modifier `YouTubeServiceCollectionExtensions.cs`. Test : `tests/InSeconds.UnitTests/YouTube/VideoDetailsCacheTests.cs`.

**Interfaces** :
```csharp
public sealed record CachedVideo(VideoDetails Details, DateTimeOffset ReadAt, bool Stale);
public sealed record VideoReadResult(IReadOnlyDictionary<string, CachedVideo> Videos, bool QuotaExceeded, bool Unavailable);
public sealed class VideoDetailsCache(IVideoDetailsSource source, TimeProvider time) {
    public Task<VideoReadResult> GetAsync(IReadOnlyCollection<string> videoIds, CancellationToken ct);
    public void Prime(IEnumerable<VideoDetails> details);   // appelé par la recherche, qui vient de lire ces détails
}
```
Cache mémoire **dédié** (`SizeLimit`, `Size` sur chaque `Set`, piège 24), TTL 24 h, valeur périmée servie 7 jours au plus.

- [ ] Écrire `VideoDetailsCacheTests` : deux lectures de suite = un seul appel ; 40 identifiants manquants = **un** appel groupé ; après 24 h un nouvel appel ; `Prime` évite l'appel ; panne avec valeur en cache de 30 h → servie avec `Stale = true` et son `ReadAt` ; valeur de 8 jours et panne → absente ; vidéo disparue (absente de la réponse) → absente du résultat et retirée du cache ; `QuotaExceeded` et `Unavailable` rapportés.
- [ ] Lancer : **échec** ; implémenter ; **succès**. Commit « YouTube : cache des lectures de 24 h ».

### Task 5 : Les colonnes du candidat

**Fichiers** : modifier `Domain/Candidate.cs`, `Domain/ICandidateStore.cs`, `Persistence/EfCandidateStore.cs`, `Persistence/CatalogueConfigurations.cs` ; migration `AddCandidateClips`. Tests : `tests/InSeconds.IntegrationTests/Catalogue/CandidateClipsTests.cs`.

**Interfaces** :
```csharp
public enum ClipState : short { Found = 0, Ambiguous = 1, Missing = 2, Cleared = 3 }
// Candidate : string? YoutubeVideoId (11), ClipState? YoutubeState, DateTimeOffset? YoutubeCheckedAt, short YoutubeSearchAttempts
public sealed record ClipTarget(int CandidateId, string Artist, string Title, int? DurationSeconds, int? Rank);
public sealed record ClipResult(int CandidateId, ClipState State, string? VideoId);
// ICandidateStore :
Task<IReadOnlyList<ClipTarget>> ListClipTargetsAsync(int limit, DateTimeOffset now, CancellationToken ct);  // lus, ni écartés ni en cours d'ajout, sans identifiant ni état ; puis Missing (essais < 2, vérifié il y a 7 jours ou plus) ; rang décroissant
Task<IReadOnlyList<ClipTarget>> FindClipTargetsAsync(IReadOnlyCollection<int> candidateIds, CancellationToken ct);  // sans identifiant ni état seulement
Task SaveClipResultsAsync(IReadOnlyCollection<ClipResult> results, DateTimeOffset now, CancellationToken ct);       // ExecuteUpdate par candidat, jamais sur un identifiant déjà posé, candidat supprimé ignoré
Task<IReadOnlyList<ClipCheck>> ListClipsToCheckAsync(DateTimeOffset olderThan, CancellationToken ct);              // (CandidateId, VideoId)
Task MarkClipsCheckedAsync(IReadOnlyCollection<int> candidateIds, DateTimeOffset now, CancellationToken ct);
Task ClearGoneClipsAsync(IReadOnlyCollection<int> candidateIds, CancellationToken ct);                              // identifiant et état effacés
Task<int> CountClipTargetsAsync(CancellationToken ct);
```
`Candidate` gagne `SetClip(string videoId, DateTimeOffset now)` (état `Found`, essais remis à zéro) et `RemoveClip(DateTimeOffset now)` (identifiant effacé, état `Cleared`), pour les routes de la tâche 9.

- [ ] Écrire `CandidateClipsTests` : `ListClipTargets` ne rend ni écarté, ni non lu, ni candidat qui a un identifiant ou un état `Cleared`, dans l'ordre du rang ; un `Missing` de 8 jours à 1 essai est rendu, à 2 essais ou de 3 jours non ; `SaveClipResults` d'un candidat supprimé entre-temps ne lève rien et enregistre les autres ; il **n'écrase pas** un identifiant posé entre-temps ; `ClearGoneClips` ; **test du modèle EF** : `candidates` n'a aucune colonne YouTube autre que les quatre (`Piege56_AucuneDonneeYouTubeEnBaseHorsIdentifiant`).
- [ ] Lancer : **échec** ; implémenter entités, configuration (`CHECK` sur la longueur de l'identifiant), store ; migration générée et relue ; code Wolverine régénéré.
- [ ] Lancer `*CandidateClipsTests` et `*PlayerDataTests` : **succès**. Commit « Catalogue : colonnes YouTube du candidat ».

### Task 6 : La règle de correspondance

**Fichiers** : créer `Application/VideoMatcher.cs`. Test : `tests/InSeconds.UnitTests/Catalogue/VideoMatcherTests.cs`.

**Interfaces** : consomme `ClipTarget`, `VideoDetails`, `TrackNameKey.Of`. Produit `public sealed record VideoMatch(ClipState State, string? VideoId)` et `public static VideoMatch VideoMatcher.Choose(ClipTarget target, IReadOnlyList<VideoDetails> results)`.

- [ ] Écrire `VideoMatcherTests` : un seul résultat dont titre et chaîne portent artiste **et** titre → `Found` ; chaîne « Artist - Topic » et titre de vidéo = titre du morceau → `Found` ; deux plausibles de durées proches → `Ambiguous` avec la mieux notée ; accents, casse, ponctuation, « feat. », « (Official Video) » ignorés ; titre absent de la vidéo → non plausible ; aucun résultat ou aucun plausible → `Missing` sans identifiant ; **durée absente côté candidat** : jugé sans elle ; la durée départage (écart de moins de 10 s) mais n'écarte jamais seule un résultat dont les noms correspondent.
- [ ] Lancer : **échec** ; implémenter (note par résultat, seuils en constantes nommées à calibrer) ; **succès**. Commit « Catalogue : regle de correspondance des clips ».

### Task 7 : La recherche des clips (file et tâche de 6 h 30 UTC)

**Fichiers** : créer `Application/FindClips.cs` ; modifier `Application/Candidates.cs` (`ReadCandidatesHandler` renvoie `OutgoingMessages`), `Application/Contributions.cs` et l'envoi au vote de `Votes.cs`/`VoteAdmin.cs` (messages pour les candidats déjà lus), `WolverineSetup.cs` (`LocalQueueFor<LookupCandidateVideos>().Sequential()`), `CatalogueModule.cs`, `appsettings.Staging.json` (cron mort), `CatalogueLog` (EventId suivants de la plage 12xx, compteurs seulement), `ScheduledJobsTests.ExpectedJobs`, tableau des tâches de `CLAUDE.md`, `reglages.md`. Tests : `tests/InSeconds.IntegrationTests/Catalogue/FindClipsTests.cs`, `tests/InSeconds.UnitTests/Catalogue/QuotaGateTests.cs`.

**Interfaces** :
```csharp
public sealed class YoutubeOptions { Section = "Catalogue:Youtube"; bool Enabled; bool FindClipsEnabled; int MaxSearchesPerRun = 100; int CheckIntervalDays = 7; }
public sealed class SearchQuotaGate(TimeProvider time) {   // singleton, en mémoire
    public bool IsExhausted { get; }                        // vrai jusqu'au prochain minuit heure du Pacifique
    public int SearchesToday { get; }                       // remis à zéro à ce minuit et au redémarrage
    public void RecordSearch(); public void MarkExhausted();
}
public sealed record LookupCandidateVideos(IReadOnlyList<int> CandidateIds);
public sealed record FindClips;   // lancé par la tâche, le bouton de Sources et /jobs
public sealed class FindClipsJob(IMessageBus bus) : IScheduledJob { const string Id = "catalogue-find-clips"; const string DefaultCron = "30 6 * * *"; }
```
Le handler (`[NonTransactional]`) : sort si `Enabled` ou `FindClipsEnabled` est faux, si la clé est absente ou si la porte est épuisée ; recherche chaque cible (au plus `MaxSearchesPerRun`), puis **un seul** `videos.list` pour tous les résultats du lot, les **amorce dans le cache** (`Prime`), applique `VideoMatcher`, enregistre ; sur `QuotaExceeded` : `MarkExhausted`, garde ce qui est obtenu, s'arrête ; sur `Unavailable` : rien ne change pour la cible ; chaque cible cherchée ajoute un essai.

- [ ] Écrire `QuotaGateTests` : épuisé à 07:59 UTC en décembre (le 6 décembre Pacifique) redevient libre à 08:00 UTC ; en juillet la bascule est à 07:00 UTC ; les nuits du 8 mars et du 1er novembre 2026 ne sautent ni ne répètent un jour ; le compteur repart à zéro à ce minuit.
- [ ] Écrire `FindClipsTests` (faux YouTube) : interrupteur fermé ou clé absente → aucune requête ; candidat lu → identifiant et `Found`, détails dans le cache ; deux résultats proches → `Ambiguous` ; aucun → `Missing`, `SearchAttempts = 1` ; `MaxSearchesPerRun` à 2 avec 3 candidats → 2 traités ; **quota épuisé au milieu** (faux `quota` au second) → premier gardé, porte épuisée, plus aucune recherche ensuite ; panne → aucun état changé ; candidat **supprimé pendant la recherche** → les autres sont enregistrés ; un identifiant posé à la main entre-temps n'est pas écrasé ; aucun journal capturé ne contient l'artiste, le titre, la clé ni une adresse ; `ScheduledJobsTests` connaît la tâche.
- [ ] Lancer : **échec** ; implémenter handler, tâche et envois du message (fin de `ReadCandidates` pour les candidats qui viennent d'être lus ; création d'un candidat de contributeur ou d'ajout manuel) ; `catalogue-find-clips` en pause au staging.
- [ ] Régénérer le code Wolverine ; lancer `*QuotaGateTests`, `*FindClipsTests`, `*ScheduledJobsTests`, `*CandidateTests` : **succès**. Commit « Catalogue : recherche des clips YouTube ».

### Task 8 : La vérification hebdomadaire des identifiants

**Fichiers** : créer `Application/CheckClips.cs` ; modifier `CatalogueModule.cs`, `appsettings.Staging.json`, `ScheduledJobsTests.ExpectedJobs`, le contrôle de démarrage des réglages (nouveau `YoutubeOptionsStartupCheck`, à la manière de `DailyOptionsStartupCheck`), `reglages.md`, `CLAUDE.md` (tableau des tâches). Tests : `tests/InSeconds.IntegrationTests/Catalogue/CheckClipsTests.cs`.

**Interfaces** : `CheckClipsJob` (`Id = "catalogue-check-clips"`, `DefaultCron = "0 5 * * 2"`) envoie `CheckClips` ; consomme `ICandidateStore.ListClipsToCheckAsync`, `MarkClipsCheckedAsync`, `ClearGoneClipsAsync`, `IVideoDetailsSource`.

- [ ] Écrire `CheckClipsTests` : identifiant présent → `youtube_checked_at` mis à jour ; vidéo disparue → identifiant et état effacés (le candidat est de nouveau cherchable) ; un identifiant vérifié il y a 3 jours n'est pas relu ; 120 identifiants → 3 appels ; panne ou quota → rien ne change ; `CheckIntervalDays` à 30 ou plus **refuse le démarrage** ; aucune vue en base.
- [ ] Lancer : **échec** ; implémenter ; **succès**. Commit « Catalogue : verification hebdomadaire des clips ».

### Task 9 : Les routes admin et la liste

**Fichiers** : créer `Application/CandidateVideos.cs` ; modifier `Application/CatalogueSupport.cs` (`CandidateItem`), `Persistence/EfCatalogueQueries.cs`, `CatalogueErrorCodes`/`CatalogueProblems`, `InSeconds.Api.Testing/openapi/catalogue.json`, client NSwag, `published-error-codes.json`, `error-messages.ts`, `fr.json`, `en.json`. Tests : `tests/InSeconds.IntegrationTests/Catalogue/CandidateVideosTests.cs`, `CatalogueOpenApiTests`, `PublishedErrorCodesTests`. Skill `nouvel-endpoint`.

**Interfaces** (policy Admin automatique) :
```csharp
// CandidateItem gagne : string? YoutubeVideoId = null, string? YoutubeState = null   ("found" | "ambiguous" | "missing" | "cleared")
public sealed record CandidateVideoDetail(int CandidateId, string VideoId, string Title, string Channel, long? Views, int? DurationSeconds, DateTimeOffset? PublishedAt, bool Embeddable, DateTimeOffset ReadAt, bool Stale);
public sealed record CandidateVideosResponse(bool Configured, bool Unavailable, IReadOnlyList<CandidateVideoDetail> Items);
// GET    /api/admin/catalogue/candidates/videos                OperationId "listCandidateVideos"   (lit par le cache ; une vidéo disparue est absente)
// POST   /api/admin/catalogue/youtube/preview   { value }      OperationId "previewVideo"          (détails d'une adresse ou d'un identifiant, rien d'enregistré)
// PUT    /api/admin/catalogue/candidates/{id}/video { value }  OperationId "setCandidateVideo"     (la vidéo doit exister ; état Found ; rend CandidateVideoDetail)
// DELETE /api/admin/catalogue/candidates/{id}/video            OperationId "removeCandidateVideo"  (identifiant effacé, état Cleared ; 204)
// POST   /api/admin/catalogue/youtube/find-clips               OperationId "findClips"             (rend { count } des cibles mises en file ; FindClipsEnabled ignoré : c'est le bouton)
// Erreurs : catalogue.youtube_invalid_link (400), catalogue.youtube_video_not_found (422), catalogue.youtube_unavailable (503), catalogue.youtube_quota_exceeded (503), catalogue.youtube_not_configured (503), catalogue.candidate_not_found (404)
```

- [ ] Écrire `CandidateVideosTests` : `GET …/videos` sans clé → `Configured = false` et aucun appel ; avec clé → un seul appel pour toute la liste, `Stale` vrai en panne avec cache, vidéo disparue absente ; `preview` d'une adresse valide, d'un identifiant seul, d'un lien invalide (400, aucune requête) et d'une vidéo inconnue (422) ; `PUT` valide → `Found`, remplace un identifiant `ambiguous`, ne cherche jamais ; `PUT` sans clé → `youtube_not_configured` et ligne inchangée ; `DELETE` → `Cleared` et la tâche ne le cherche plus ; `find-clips` met en file les cibles ; `GET …/candidates` porte `youtubeVideoId` et `youtubeState` ; aucune de ces routes n'est accessible sans le droit admin (`SecurityTests`).
- [ ] Lancer : **échec** ; implémenter en étapes `LoadAsync` / `Validate` / `Put` ou `Delete` (FluentValidation, `YouTubeLinks`, `IVideoDetailsSource`) ; régénérer code Wolverine, OpenAPI puis `npm run generate-api` ; codes ajoutés à `published-error-codes.json` (`UPDATE_PUBLISHED_ERROR_CODES=1`), à `ERROR_MESSAGE_KEYS` et aux deux fichiers de traduction.
- [ ] Lancer `*CandidateVideosTests`, `*CatalogueOpenApiTests`, `*PublishedErrorCodesTests`, `*OpenApiDocumentTests` : **succès**. Commit « Catalogue : routes admin des clips YouTube ».

### Task 10 : L'état YouTube de l'écran Sources (back)

**Fichiers** : modifier `Application/Sources.cs`, OpenAPI et client. Test : `tests/InSeconds.IntegrationTests/Catalogue/SourcesTests.cs`.

**Interfaces** : `SourcesResponse` gagne `YoutubeSourceStatus Youtube` ; `public sealed record YoutubeSourceStatus(bool Configured, bool Enabled, bool FindClipsEnabled, int SearchesToday, int PendingCount)` (`SearchesToday` : `SearchQuotaGate`, `PendingCount` : `CountClipTargetsAsync`).

- [ ] Écrire `SourcesTests.GetSources_PorteLEtatYouTube` (clé absente, interrupteurs, compteur du jour, candidats en attente) ; lancer : **échec** ; implémenter ; régénérer code Wolverine, OpenAPI et client ; **succès**. Commit « Sources : etat de la source YouTube ».
- [ ] Fin de la PR 2a : `dotnet test --solution InSeconds.slnx`, `relecteur-pr`, `gardien-code`, `gardien-rgpd` ; pousser en une fois, laisser la CI aller au bout, sortir du brouillon (skill `pr-staging`).

---

## PR 2b : le front

### Task 11 : Le domaine front et l'adaptateur

**Fichiers** : modifier `admin/domain/candidates.ts` (+ spec), `data-access/catalogue.api.ts` (+ spec), `candidates.store.ts` (+ spec), `data-access/testing` (faux) ; créer `admin/domain/youtube-links.ts` (+ spec).

**Interfaces** :
```ts
export type ClipState = 'found' | 'ambiguous' | 'missing' | 'cleared';
// Candidate gagne : youtubeVideoId: string | null; youtubeState: ClipState | null ; DataSource gagne 'youtube' (dernier de DATA_SOURCES)
export interface VideoDetail { videoId: string; title: string; channel: string; views: number | null; durationSeconds: number | null; embeddable: boolean; readAt: Date; stale: boolean }
export function youtubeWatchUrl(videoId: string): string;     // https://www.youtube.com/watch?v=ID
export function youtubeSearchUrl(artist: string, title: string): string;   // https://www.youtube.com/results?search_query=…
// CandidatesStore : videoDetails (signal : Map<candidateId, VideoDetail>), videosConfigured, videosUnavailable ; loadVideos() ; previewVideo(value) ; setVideo(candidateId, value) ; removeVideo(candidateId)  (issues typées, erreurs rendues et jamais levées)
```
`sourcesWithData` rend `'youtube'` si `videosConfigured` et que le candidat a un identifiant ou un état `ambiguous` ou `missing` (un `cleared` ou un candidat pas encore cherché n'a pas de pastille) ; `isExpandable` est vrai pour tout candidat lu dès que `videosConfigured` (le panneau sert aussi à coller un lien et à chercher sur YouTube).

- [ ] Écrire les specs : `sourcesWithData` ajoute `youtube` en dernier, **rien si `videosConfigured` est faux** ; `isExpandable` vrai pour un `missing` ; URLs (encodage de `&`, accents, espaces) ; l'adaptateur traduit `null` ↔ `null` et `ApiException` en issue typée ; le store lit la liste d'abord, **puis** les vidéos (la liste ne les attend pas) et relit après `setVideo` et `removeVideo`.
- [ ] Lancer `npx ng test --watch=false` : **échec** ; implémenter ; **succès** ; `npm run lint:arch`. Commit « Admin : la source YouTube dans le domaine du sas ».

### Task 12 : La pastille YouTube

**Fichiers** : modifier `ui/candidates/candidate-indicators/candidate-indicators.component.ts` (+ spec), `src/styles.scss` (`--rgb-youtube`), `public/i18n/{fr,en}.json`, `.claude/rules/front/direction-artistique.md` ; copier `yt_icon_white_digital.png` et `yt_logo_white_digital.png` (kit de Clément) en `public/logos/youtube-icon.png` et `youtube-logo.png`, réduits sans modifier le dessin.

**Interfaces** : la pastille lit `candidate().youtubeState` et le détail de `videoDetails`.

- [ ] Écrire les assertions : pastille `data-testid="candidate-data-youtube"` **après** celle de Deezer ; vue lue : logo et **vues en entier avec séparateur de milliers** (`Intl.NumberFormat` de la langue active, jamais abrégé) ; `ambiguous` : repère « plusieurs vidéos » ; `missing` : « introuvable » ; vidéo absente de la lecture : « vidéo indisponible » ; pendant la lecture : « chargement » sans bloquer la carte ; rien sans clé ; emplacement de largeur fixe dès `lg`, icône seule sous `lg`, logo complet dès `lg`.
- [ ] Lancer : **échec** ; implémenter (fond `rgb(var(--rgb-youtube) / 0.14)`, jamais `--color-fail`) ; **succès** ; `gardien-da` sur le diff, constats traités. Commit « Admin : pastille YouTube dans la bande du sas ».

### Task 13 : Le panneau, la popup, le lien collé, la CSP et `/privacy`

**Fichiers** : modifier `candidate-indicators.component.ts` (panneau), `feature/candidates/candidates.page.ts` (+ spec), `nginx/csp.conf.template`, `scripts/check-nginx-headers.sh`, `public/i18n/{fr,en}.json`, la page `/privacy` (FR et EN), `.claude/rules/front/admin.md` ; créer `feature/candidates/candidate-video-dialog/candidate-video-dialog.component.ts` (+ spec), `docs/conformite/conditions-api-youtube.md`.

**Interfaces** : `CandidateIndicatorsComponent` gagne `watchVideo = output<void>()`, `videoPreviewRequested = output<string>()`, `videoSaved = output<string>()`, `videoRemoved = output<void>()` ; la page ouvre `ModalService.open(CandidateVideoDialogComponent, { injector: inject(Injector), data: { videoId, title } })` et **arrête l'extrait Deezer** (`AudioPreviewPlayer`) ; l'iframe est **créée à l'ouverture seulement**.

- [ ] **Lire d'abord** la page Player Parameters et la section III.E.4 de la politique développeur de YouTube ; en tirer l'origine du lecteur (`youtube.com` ou `youtube-nocookie.com`) et la politique de référent, et les noter dans `conditions-api-youtube.md`.
- [ ] Écrire les specs : panneau avec titre, chaîne, durée et « lues à … » (valeur périmée marquée) ; « Voir la vidéo » grisé avec sa raison si `embeddable` est faux ; « Ouvrir sur YouTube » est un lien `target="_blank" rel="noopener noreferrer"` ; « Chercher sur YouTube » (visible aussi pour `missing`) sur `youtubeSearchUrl` ; « Changer la vidéo » : champ, aperçu (titre, chaîne, vues) **avant** enregistrement, « C'est le bon » enregistre, erreur lisible par code ; « Retirer la vidéo » ; le dialogue ne crée l'iframe qu'à l'ouverture, au moins 200 x 200 px, fermeture en dehors du lecteur, aucune lecture automatique, extrait Deezer coupé à l'ouverture.
- [ ] Lancer : **échec** ; implémenter ; ajouter `frame-src` (origine choisie) à la CSP **sans la passer en enforce** et la même valeur à `check-nginx-headers.sh` ; paragraphe `/privacy` FR et EN (services d'API YouTube, liens vers la politique de Google et les conditions de YouTube, adresse IP de l'admin seul) ; lancer `npx ng test --watch=false`, `npm run lint:arch`, `npm run build` : **succès**. Vérifier que le service worker se réinstalle (piège 49).
- [ ] `gardien-da` et `gardien-rgpd` sur le diff, constats traités. Commit « Admin : panneau YouTube, popup et lien colle ».

### Task 14 : Le groupe YouTube de l'écran Sources

**Fichiers** : modifier `data-access/sources.store.ts` (+ spec), `domain/sources.ts` (+ spec), `feature/sources/sources.page.ts` (+ spec), `public/i18n/{fr,en}.json`.

**Interfaces** : consomme `SourcesResponse.youtube` ; groupe après Deezer (logo YouTube comme intitulé) ; `SourcesStore.findClips()` appelle `findClips`.

- [ ] Écrire les specs : groupe masqué sans clé (« clé absente » seulement) ; état des deux interrupteurs ; « appels du jour N » ; « N candidats attendent leur clip » (absent à zéro) ; « Chercher les clips maintenant » (compte rendu « N mis en file », grisé sans clé).
- [ ] Lancer : **échec** ; implémenter ; **succès**. Commit « Sources : groupe YouTube ».

### Task 15 : E2E, documentation, revues et fin

**Fichiers** : `src/front/InSeconds.Client/e2e/specs/admin-candidates.spec.ts`, `.claude/rules/back/catalogue-deezer.md`, `.claude/rules/front/admin.md`, `CLAUDE.md` (piège **56**, tableau des tâches, structure), `docs/conformite/conditions-api-youtube.md`.

- [ ] Écrire le piège 56 dans `CLAUDE.md` (aucune donnée YouTube en base hors identifiant, état, date de vérification et essais) avec son test nommé `Piege56_…` (tâche 5).
- [ ] Écrire l'E2E (`e2e-local`) : un candidat lu reçoit sa pastille et ses vues en entier ; une vidéo ambiguë montre son repère ; coller un lien montre l'aperçu puis « C'est le bon » remplace la vidéo ; « Retirer » la fait disparaître ; la popup crée l'iframe au clic seulement (lecteur remplacé par un faux) et coupe l'extrait ; sans clé, aucun bloc YouTube ; PC (1280 px) et téléphone.
- [ ] Mettre à jour les règles et la documentation citées.
- [ ] Lancer toute la suite : `dotnet test --solution InSeconds.slnx`, `npx ng test --watch=false`, `npm run lint:arch`, `npm run build`, E2E ; régénérations propres (`git diff --exit-code` sur `Internal/Generated`, `openapi/`, clients NSwag).
- [ ] `relecteur-pr`, `gardien-code`, `gardien-da`, `gardien-rgpd` ; constats traités dans la même PR ; pousser en une fois, laisser un run de CI aller au bout ; sortir du brouillon (skill `pr-staging`).
- [ ] Clément crée la clé d'API Google (une par environnement conseillée) et la met dans `.env.prod` **au moment du branchement prod** ; ouvrir d'abord `Catalogue:Youtube:Enabled`, puis `FindClipsEnabled` avec un `MaxSearchesPerRun` bas.
