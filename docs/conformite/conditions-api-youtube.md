# InSeconds et les conditions de l'API YouTube

Lecture des textes de YouTube (décembre 2026). Ce n'est pas un avis juridique. Les règles qui en découlent pour le code sont résumées dans le piège 56 du [`CLAUDE.md`](../../CLAUDE.md#pièges-connus) ; le détail technique est dans `.claude/rules/back/catalogue-deezer.md` (section YouTube) et `.claude/rules/front/core-pwa.md` (CSP).

**Limite de cette lecture** : les pages de documentation (Player Parameters, IFrame Player API, politique développeur section III.E.4, conditions des services d'API) ont été lues par des **résumés produits par un petit modèle, pas dans leur texte intégral**. Les règles ci-dessous sont donc une interprétation prudente, à recouper avec les pages elles-mêmes avant tout changement de fond ou toute demande d'audit à YouTube. Ce qui n'est pas dit clairement (cookies du mode renforcé, portée exacte de la règle des 30 jours pour un identifiant) est marqué comme interprétation.

## Ce qui est utilisé

- **YouTube Data API v3, depuis le serveur seulement** : `search.list` (100 unités de quota, pour trouver le clip d'un candidat) et `videos.list` (1 unité, 50 identifiants au plus, pour le titre, la chaîne, la durée, les vues et le caractère « embarquable »). Le client est le projet `InSeconds.YouTube`. L'usage est interne : l'administrateur choisit un clip pour décider d'un morceau ; YouTube n'est pas une source de candidats ni de contenu pour les joueurs.
- **Le lecteur intégré** (iframe), dans la fenêtre « Voir la vidéo » du sas `/admin/a-valider`, vue par l'administrateur seul. Aucun joueur ne charge le lecteur, aucune miniature ni image de vidéo YouTube (seuls les logos de marque, copiés dans `public/logos`, sont affichés).

## Les règles suivies et où elles sont tenues

### 1. Ne garder aucune donnée de l'API au-delà d'un identifiant

Politique développeur, section III.E.4 : les données d'API non autorisées ne se conservent pas plus de 30 jours sans rafraîchissement. Un identifiant de vidéo fourni par l'administrateur, avec notre propre état, est lu comme hors du champ de la règle (**interprétation**).

- En base (`catalogue.candidates`) : seulement `youtube_video_id`, `youtube_state`, `youtube_checked_at` et `youtube_search_attempts` (piège 56). Jamais les vues, le titre, la chaîne ni la durée de la vidéo. Test : `CandidateClipsTests.Piege56_AucuneDonneeYouTubeEnBaseHorsIdentifiant`.
- Titre, chaîne, durée, vues : cache en mémoire dédié (`VideoDetailsStore`), frais 24 h ; une valeur périmée n'est servie, marquée « valeur de la veille » à l'écran, que si YouTube ne répond pas (quota ou panne), 7 jours au plus. Test : `VideoDetailsCacheTests`.
- Revérification : la tâche `catalogue-youtube-clips` (chaque nuit, 8 h 15 UTC, après la recherche) relit les clips notés pas vérifiés depuis `CheckIntervalDays` (réglage de 1 à 28 jours, l'API refuse de démarrer sinon : `YoutubeOptionsStartupCheck`). Un clip est relu au pire à l'intervalle plus 1 jour, donc avant 30 jours. Un clip disparu perd son identifiant. Tests : `CheckClipsTests`, `ScheduledJobsTests`.
- Limite assumée : la promesse ne tient que fonction ouverte, avec une clé, et YouTube répondant. Après une longue coupure ou une clé retirée, lancer `catalogue-youtube-clips` à la main depuis `/jobs`. Au staging, les identifiants copiés de la prod ne sont jamais revérifiés (tâche en pause) : un identifiant est une donnée publique.

### 2. Aucun score, tri ni historique tiré des vues

Le nombre de vues ne sert qu'à être **affiché**, jamais à classer, noter ou départager. À note égale, `VideoMatcher` suit l'ordre de YouTube. Test : `VideoMatcherTests.Piege56_LesVuesNeDepartagentJamais`. Aucune série de vues n'est gardée (rien en base, rien de relu en tendance).

### 3. Les vues s'affichent en entier

Jamais abrégées (« 12 438 912 », pas « 12,4 M »), avec le séparateur de la langue : pipe `appFullNumber` (`ui/format`). Specs : `format-full-number.spec.ts`, `candidate-video-dialog.component.spec.ts`.

### 4. Le lecteur intégré

Reprise des règles de la page Player Parameters et des règles du lecteur intégré :

| Règle | Où elle est tenue |
|---|---|
| Au moins 200 x 200 px, contrôles compris (480 x 270 recommandé) | Fenêtre `candidate-video-dialog` : 16:9, `min-height` et `min-width` de 200 px ; téléphone pleine largeur (320 x 200, 375 x 211, 412 x 232), PC environ 640 x 360 dans une fenêtre de 672 px (environ : le cadre de 1 px et la marge retirent quelques pixels ; sur téléphone, la largeur de l'écran moins 2 px) (`styles.scss`) |
| Rien par-dessus le lecteur | Titre et croix (44 px) au-dessus, chaîne, vues, lien et note en dessous ; fermeture par la croix, Échap ou un clic à côté. Spec : « le titre et la croix sont au-dessus du lecteur » |
| Pas de lecture en arrière-plan | L'iframe n'est créée qu'à l'ouverture de la fenêtre et détruite à sa fermeture (le composant disparaît avec elle). Spec : « l'iframe est détruite à la fermeture » |
| Pas de lecture automatique | `autoplay=0` dans l'adresse ; la page coupe en plus l'extrait Deezer à l'ouverture |
| Pas de modification du lecteur, des publicités ni des contrôles | Aucune modification du contenu ni des commandes du lecteur (pas d'overlay, pas d'`enablejsapi`) |
| Le Referer n'est jamais supprimé | `referrerpolicy="strict-origin-when-cross-origin"` sur l'iframe ; `Referrer-Policy: strict-origin-when-cross-origin` sur chaque `location` du front (`nginx/security-headers.conf`) |
| Une vidéo non embarquable ne s'ouvre pas | Bouton « Voir la vidéo » grisé avec sa raison ; la page refuse aussi. Reste « Ouvrir sur YouTube » (nouvel onglet) |
| Aucune adresse arbitraire dans l'iframe | `youtubeEmbedUrl` (domaine pur) ne rend une adresse que pour un identifiant de 11 caractères `A-Za-z0-9_-` ; elle est posée sur l'iframe par `setAttribute` après son rendu, jamais liée dans le gabarit : aucun contournement de la protection d'Angular (`DomSanitizer` n'est pas utilisé). Spec : un identifiant hostile ne donne aucune iframe |

**Origine du lecteur** : `https://www.youtube-nocookie.com/embed/<id>?autoplay=0&playsinline=1&rel=0`, le mode « privacy-enhanced » (option officielle du centre d'aide YouTube) : les vues n'alimentent pas les recommandations et les publicités ne sont pas personnalisées. La documentation lue ne dit rien des cookies de ce mode ; un guide tiers indique qu'ils ne sont posés qu'à la lecture et signale un identifiant en stockage local. `/privacy` annonce donc que YouTube peut déposer des cookies ou des données locales à la lecture (**interprétation prudente**).

**CSP** (`nginx/csp.conf.template`) : `frame-src https://www.youtube-nocookie.com`, rien d'autre (ni `img-src` ni `connect-src` pour une iframe simple). Elle reste en mode `report-only` ; son empreinte, ajoutée à `ngsw-worker.js` par `Dockerfile.prod`, change avec ce fragment (piège 49). Vérifié par `scripts/check-nginx-headers.sh`.

### 5. Information des utilisateurs

`/privacy` (section « Lecteur YouTube de l'administration », FR et EN) : le lecteur est réservé à l'administrateur, mode renforcé, cookies ou données locales possibles à la lecture, usage des services d'API YouTube par le serveur, liens vers les conditions d'utilisation de YouTube (https://www.youtube.com/t/terms) et la politique de confidentialité de Google (https://policies.google.com/privacy), ouverts dans un nouvel onglet. Spec : `privacy.page.spec.ts`.

### 6. Quota et clé

- Quota par défaut de 10 000 unités par jour : la recherche en coûte 100, soit au plus 100 recherches par jour. Un compteur du jour est affiché dans Sources, et l'état « quota épuisé » ferme la porte : le passage `catalogue-youtube-clips` s'arrête, le bouton répond 503 `catalogue.youtube_quota_exceeded`. Aucun rejeu automatique d'une recherche. Tests : `FindClipsTests`, `YouTubeClientTests`.
- Clé : `YouTube:ApiKey` (variable `YouTube__ApiKey`), jamais dans `infra.settings`, un journal ni le dépôt ; jamais d'artiste, de titre, de texte de recherche, d'adresse de vidéo ni de clé dans la télémétrie (piège 36). Sans clé (ou interrupteur `Catalogue:Youtube:Enabled` fermé), rien de YouTube n'apparaît nulle part. Au staging, les tâches sont en pause : aucun quota dépensé.

## Limites de ce qui a été vérifié

- Documentation lue par résumés (voir en tête), pas dans le texte intégral.
- Le comportement exact des cookies du mode `youtube-nocookie.com` n'est pas confirmé par la documentation officielle lue.
- La lecture « un identifiant avec notre état est hors de la règle des 30 jours » est une interprétation ; la revérification nocturne la rend sans objet tant que la fonction est ouverte.
- Les logos YouTube viennent du kit de marque fourni par le propriétaire (les versions numériques blanches officielles) ; ils n'ont pas été comparés aux règles de marque au-delà de cela.
- Aucune demande d'audit de conformité n'a été faite auprès de YouTube.

## Ce que fait le propriétaire (Clément)

- Créer le projet Google Cloud, activer YouTube Data API v3 et créer la clé d'API.
- **Restreindre la clé** : restriction d'API (YouTube Data API v3 seulement) et restriction d'adresse IP (celle du VPS, qui ne s'écrit pas dans le dépôt). La poser dans `.env.prod` (`YOUTUBE_API_KEY`) ; ne jamais la committer.
- Surveiller le quota dans la console Google Cloud ; demander une extension seulement si l'usage le justifie.
- Relire cette page si YouTube change ses conditions.
