# YouTube, indicateur de fiabilité des candidats du sas « À valider »

Conception du 07/12/2026, **alignée sur le ticket #816** (lot 2 de l'epic #814, décisions de Clément du 04/12/2026) et complétée par les décisions du 07/12/2026. Rien n'est codé. En cas de contradiction avec #816, ce document dit pourquoi (section « Écarts »).

## Intention

Dans le sas « À valider », l'admin décide pour chaque candidat s'il entre au pool. Il juge aujourd'hui sur le rang et les fans Deezer, le taux « Trouvé » de l'artiste et le vote des contributeurs. Il manque un second avis sur la **notoriété du morceau** : les **vues de son clip YouTube**, et la chaîne qui confirme un clip officiel. YouTube est une **source d'informations sur la carte**, au même titre que Deezer. Il ne dépose aucun candidat : le candidat reste un morceau Deezer déjà dans le sas, et le sas reste la seule porte du pool.

## Objectifs

- Chaque candidat du sas à traiter reçoit en arrière-plan l'identifiant de sa vidéo YouTube et un état : **trouvée**, **ambiguë** (plusieurs vidéos plausibles), **introuvable**, ou **retirée** par l'admin. Une vidéo collée à la main est une vidéo trouvée : pas de distinction de source.
- La carte du sas montre une pastille YouTube (fond rouge léger, logo blanc officiel) placée **après celle de Deezer, en bout de ligne** : les **vues en entier avec séparateur de milliers** quand la vidéo est lue, un repère pour « plusieurs vidéos », « introuvable » ou « vidéo indisponible ».
- Le panneau déplié donne le titre, la chaîne, la durée, l'âge de la lecture, puis : **voir la vidéo** (popup avec le lecteur intégré), **ouvrir sur YouTube** (nouvel onglet), **changer la vidéo** (coller un lien), **retirer la vidéo**, **chercher sur YouTube** (lien).
- **Changer la vidéo** : on colle une adresse ou un identifiant seul ; avant d'enregistrer, la carte montre titre, chaîne et vues de la vidéo collée ; « C'est le bon » enregistre. Formats : `youtube.com/watch?v=`, `m.youtube.com`, `music.youtube.com/watch?v=`, `youtu.be/<id>`, `youtube.com/shorts/<id>`, `/embed/<id>`, `/live/<id>`, `youtube-nocookie.com/embed/<id>`, identifiant seul de 11 caractères `[A-Za-z0-9_-]` ; paramètres en trop ignorés ; playlist seule, chaîne et autre site refusés ; hôtes **exacts**, aucune redirection suivie.
- **Chercher sur YouTube** : un lien `youtube.com/results?search_query=` sur l'artiste et le titre, construit côté navigateur, ouvert par l'admin : aucun appel de notre part.
- Ouvrir la popup **arrête l'extrait Deezer** en cours.

## Hors périmètre et contre-objectifs

- YouTube ne propose ni ne dépose de candidats ; aucune décision automatique ; **aucun score, aucun tri, aucun historique à partir des vues** (règle YouTube : un score dérivé des vues est interdit).
- **Aucune donnée YouTube en base hors l'identifiant de la vidéo, notre état, la date de vérification et le nombre de recherches faites.** Ni vues, ni titre, ni chaîne, ni durée. Aucun audio, aucune image, aucune miniature.
- Pas de recherche à la demande sur la carte (décision du 07/12) : la seule recherche est celle de la tâche.
- Rien pour les contributeurs ni les joueurs : l'admin seulement. Les morceaux du pool (onglet Morceaux) sont un suivi séparé.
- Contre-objectifs : présenter une vidéo ambiguë comme certaine ; bloquer le sas ou l'ajout au pool parce que YouTube ne répond pas ; écrire un artiste, un titre, une clé ou une adresse de vidéo dans un journal (piège 36) ; changer l'état d'un candidat sur une erreur de YouTube (piège 16).

## Contraintes

- **Quota** (page lue le 03/12 et relue le 07/12) : 10 000 unités par jour, mais **100 appels de recherche par jour au plus** par défaut ; `videos.list` coûte 1 unité pour 50 identifiants au plus. Le quota se remet à zéro à minuit heure du Pacifique. **YouTube ne dit pas le quota restant** : on s'arrête sur la réponse « quota épuisé », on ne compte pas ; rien ne doit dépendre du chiffre 100 (les limites réelles se lisent dans la console Google Cloud de Clément).
- **30 jours** : une donnée d'API se supprime ou se rafraîchit avant 30 jours. Le cache des lectures vit en mémoire, 24 h ; l'identifiant stocké est revérifié chaque semaine.
- **Lecteur** : au moins 200 x 200 px (480 x 270 conseillé), **rien devant le lecteur** (fermeture en dehors), pas de lecture automatique, aucune modification, pas de lecture en arrière-plan, **en-tête Referer conservé**, paramètre `origin`. L'origine du lecteur (`youtube.com` ou `youtube-nocookie.com`) se choisit **après lecture de la page Player Parameters** : la version sans cookies n'est pas confirmée.
- **CSP** : ajouter l'origine du lecteur en `frame-src` ; **la CSP reste en report-only**, jamais en enforce sans Clément. Piège 49 : `Dockerfile.prod` ajoute l'empreinte de la CSP pour réinstaller le service worker ; tester la mise à jour.
- **`/privacy`** (FR et EN) : l'usage des services d'API YouTube, avec les liens vers la politique de confidentialité de Google et les conditions de YouTube ; l'adresse IP de **l'admin seul** part vers YouTube avec le lecteur. Nouveau `docs/conformite/conditions-api-youtube.md`. Section III.E.4 de la politique développeur à relire avant le code.
- **Clé d'API** dans la configuration (`.env.prod`), **jamais** dans `infra.settings`, un journal ou le dépôt, une clé par environnement conseillée. **Clé absente (staging par défaut) : la fonction est masquée** (aucun bloc YouTube sur la carte, aucun bouton), rien ne plante. Pas de recherche au staging.
- Architecture (règles dures) : projet `InSeconds.YouTube` calqué sur `InSeconds.Deezer` ; logique dans Catalogue ; endpoints Wolverine en `LoadAsync` / `Validate` / `Post`, jamais d'`IResult` ni de `SaveChangesAsync` dans un handler ; code Wolverine, OpenAPI et NSwag régénérés ; réglages à chaud, contrôlés au démarrage ; cache dédié à `SizeLimit` avec `Size` à chaque `Set` (piège 24) ; le prochain piège prend le **56** (le 54 de #816 est pris).

## Approches

- **A. Lien manuel seulement** : aucune recherche. Écartée : l'admin chercherait à la main.
- **B. Recherche automatique par l'API officielle plus lien manuel** *(choisie)*.
- **C. Lecture des pages de recherche sans clé** : fragile, contraire aux conditions. Écartée.
- **Stockage** : mon premier jet gardait vues, titre, chaîne et durée en base avec un rafraîchissement. Écarté au profit de #816 : **identifiant et état en base, le reste relu chez YouTube et gardé 24 h en mémoire** (décision de Clément du 07/12), ce qui évite tout stockage soumis à la règle des 30 jours.

## Conception

### Données (colonnes de `catalogue.candidates`)

`youtube_video_id` (11 caractères, vide = pas d'identifiant), `youtube_state` (`found`, `ambiguous`, `missing`, `cleared`), `youtube_checked_at`, `youtube_search_attempts`. S'y ajoute `duration_seconds` : la durée du morceau lue chez Deezer, qui départage les résultats (jamais exigée). Un candidat qui a un identifiant n'est **jamais recherché de nouveau** ; un `cleared` non plus.

### Recherche des clips

- **Message `LookupCandidateVideos`** envoyé dès qu'un candidat est lu (fin de `ReadCandidates` pour une suggestion ; à la création pour un candidat de contributeur ou d'ajout manuel, déjà lus), sur une file locale `Sequential`, par lots espacés.
- **Tâche `catalogue-find-clips`** (Hangfire, jamais au staging sans clé) : planifiée à **6 h 30 UTC** (30 minutes à 1 h 30 avant la remise à zéro du quota, été et hiver), lançable à la volée par « Chercher les clips maintenant » (volet YouTube de Sources) et depuis `/jobs`. Elle prend les candidats sans identifiant et sans état (puis les `missing` à retenter) et **s'arrête quand YouTube répond « quota épuisé »** ; une fois épuisé, plus aucune recherche jusqu'à minuit du Pacifique (drapeau en mémoire). Garde-fou `MaxSearchesPerRun` (100 par défaut). Compteur d'appels du jour en mémoire, affiché dans Sources.
- Une recherche : `search.list` (`type=video`, `videoCategoryId=10`, 5 résultats) sur « artiste titre », puis **un seul** `videos.list` pour les résultats du lot (`snippet`, `statistics`, `contentDetails`, `status`). Ces détails **remplissent le cache**.
- **Règle de correspondance** : artiste **et** titre normalisés (`TrackNameKey`) retrouvés dans le titre de la vidéo et le nom de la chaîne (une chaîne « Topic » ou « VEVO » apporte l'artiste) ; la durée départage. Un résultat net : `found`. Plusieurs proches : `ambiguous`, la mieux notée est gardée comme identifiant provisoire. Aucun : `missing`, **retenté une fois après 7 jours**.
- Panne, quota ou clé absente : l'état ne change pas (piège 16).

### Lecture et cache

`GET` groupé des détails de tous les candidats qui ont un identifiant, **appelé par l'écran après l'affichage de la liste** (chargement puis « indisponible », sans bloquer la carte). Cache mémoire dédié, clé = identifiant, **24 h**, une seule lecture `videos.list` pour tout ce qui manque ; en panne de YouTube, la dernière valeur connue est servie **jusqu'à 7 jours** avec son heure (« lues hier à 14 h »). La réponse porte `configured` : faux, l'écran n'affiche rien de YouTube.

### Routes admin

`POST …/video-preview` `{ value }` (détails d'une vidéo collée, sans rien enregistrer), `PUT …/candidates/{id}/video` `{ videoId }` (la vidéo doit exister ; passe l'état à `found`), `DELETE …/candidates/{id}/video` (état `cleared`, identifiant effacé), `POST …/youtube/find-clips` (lance la tâche). Codes d'erreur stables : `catalogue.youtube_unavailable`, `catalogue.youtube_quota_exceeded`, `catalogue.youtube_invalid_link`, `catalogue.youtube_not_configured`, et `catalogue.youtube_video_not_found` (422, ajout). `GET …/candidates` porte `youtubeVideoId` et `youtubeState`.

### Tâche hebdomadaire `catalogue-check-clips`

Relit par `videos.list` (50 identifiants, 1 unité) les identifiants dont `youtube_checked_at` a plus de 7 jours : vidéo présente, la date est mise à jour ; supprimée ou privée, l'identifiant est effacé et l'état repasse à « sans identifiant » (le candidat est de nouveau recherché). Réglage `CheckIntervalDays` (7, **inférieur à 30**, vérifié au démarrage).

### Réglages

`Catalogue:Youtube:Enabled` (fermé par défaut : interrupteur général), `FindClipsEnabled` (fermé), `MaxSearchesPerRun` (100), `CheckIntervalDays` (7). Volet YouTube de Sources : clé présente ou non, interrupteur, appels du jour, candidats en attente, « Chercher les clips maintenant ».

### Écran

`DataSource` gagne `'youtube'` (dernier de la liste). Jeton `--rgb-youtube` (le rouge de la marque, environ 14 %, comme le violet de Deezer), jamais `--color-fail`, ajouté à `direction-artistique.md`. Logos blancs du kit : icône sous `lg`, logo complet dès `lg`, copiés dans `public/logos/`. Un candidat sans vidéo trouvée a quand même un panneau à déplier.

## Écarts avec #816 (décidés par Clément le 07/12/2026 ou conséquences)

1. Pas de bouton « Trouver le clip » sur la carte : « Changer la vidéo » est un champ où coller un lien.
2. Les vues, la chaîne et la durée sont **gardées 24 h en mémoire**, pas relues à chaque affichage (limiter les appels réseau pour des valeurs qui changent lentement).
3. États « ambiguë » et « introuvable » avec indicateur : notre information, dans `youtube_state`.
4. Recherche aussi **dès la lecture du candidat**, en plus de la tâche de 6 h 30 UTC.
5. `DELETE` met l'état `cleared` (pas de recherche de nouveau), car #816 se contredit (« revient à la recherche automatique » et « ne sera pas recherché de nouveau ») ; on retrouve la recherche en collant un lien. À confirmer.
6. Durée du morceau chez Deezer, pour départager (dépendance au seul rôle de départage ; retirable sans autre effet).
7. Un code d'erreur de plus : `catalogue.youtube_video_not_found`.
8. Piège 56 au lieu de 54.

## Laissé au builder

Seuils de « plausible » et écart de durée (à calibrer sur de vrais cas), noms exacts des colonnes et des routes, taille des lots, EventId, choix de l'origine du lecteur après lecture de Player Parameters, forme précise de la pastille et du panneau, taille du PNG des logos.
