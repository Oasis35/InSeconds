---
paths:
  - "src/front/**/*.html"
  - "src/front/**/*.scss"
  - "src/front/**/ui/**"
  - "src/front/**/feature/**"
---
# Direction artistique du front

Tokens dans `:root` de `src/front/InSeconds.Client/src/styles.scss`. Jamais de hex dans un gabarit : `var(--…)`, survols par `hover:` de Tailwind. Le sous-agent `gardien-da` relit tout écran ou style touché.

## Fond et surfaces

- Fond bleu nuit violacé sombre (`--rgb-bg`, `--bg-page`) sous une grille synthwave discrète (environ 14 % d'intensité, un halo à peine marqué ; `ui/decor-background`, classes `.da-bg`, `.da-grid`).
- Tuiles et cartes en verre dépoli bleu nuit (`--bg-surface`, 45 % de `--rgb-surface` ; `--bg-surface-2` / `--rgb-panel` opaques), filet plat bleuté `--border-medium`.
- **Le flou est le seul effet de verre permis** (flou seul, sans lueur ni reflet) : 8 px (`--blur-tile`) sur tout ce qui prend `--bg-surface` et sur les barres fixes du bas (`--bg-bar`). La grille se devine derrière en flou sans traverser le texte ; ne pas le remplacer par un fond plus opaque. Le flou est posé par un sélecteur d'attribut (`[style*="--bg-surface)"]`, `[class*="--bg-surface)"]`) : écrire le fond `background:var(--bg-surface)` pour qu'il s'applique. Sans `backdrop-filter`, `styles.scss` rend les fonds presque opaques ; en « moins de transparence » (iOS, ou Windows sans effets de transparence, que Chrome traduit ainsi), le verre s'épaissit (60 %) mais garde son flou.
- **Le fond et l'en-tête ne défilent pas, seul le contenu bouge** (décision du 23/12/2026, sur tous les écrans). Le décor (`.da-decor`) est fixe, à la taille de la fenêtre. Le bandeau IN//SECONDS (`ui/brand`, `BrandComponent`), sur chaque écran qui l'a, manche comprise, est collant, sans fond de barre, trait ni flou : un second exemplaire du décor, masqué à sa hauteur (`.brand-veil`), cache le contenu qui passe dessous. `<app-brand>` se pose en enfant direct du `<main>` (dans un `<header>`, il partirait avec lui), jamais sous un parent qui garde un `transform` ou un `filter` (le décor fixe se remettrait à défiler ; c'est pourquoi `.screen-enter` n'a pas de `forwards`). Tests : `brand.component.spec.ts`, `decor-background.component.spec.ts`, E2E `fixed-header.spec.ts`.
- **Décor du Nouvel An** (`ui/new-year` : `newYearSeason`, `NewYearBadgeComponent` ; les gerbes sont `ui/sparkle-burst`) : le 31 décembre (« 2026 ») puis du 1er au 5 janvier inclus (« 2027 »), d'après la date du téléphone ; tout s'arrête seul à minuit le 6. Une pastille ambre en tube à côté du logo (`BrandComponent`, partout où le logo est affiché, manche comprise), **fixe** partout sauf sur l'accueil (`lively`) : le 31 les deux barres du « // » clignotent en alternance, du 1er au 5 la pastille alterne l'année et « Bonne année » toutes les 4,2 s, en fondu de 1,2 s (les deux textes empilés dans une même case : largeur fixe) ; de petites gerbes près du logo et de la pastille, **à chaque affichage de l'accueil, les 1er et 2 janvier seulement** (`burstsAllowed` ; du 3 au 5, la pastille qui alterne reste seule ; décidé à l'ouverture de l'accueil, rien n'est gardé dans le navigateur, jamais la veille), vingt-quatre gerbes de vingt traits en une vingtaine de secondes, chacune ailleurs (décalage, taille et tour tirés au hasard dans un ciel d'environ 260 px de large autour du logo, délais au hasard). Aucun feu en plein écran, rien au prérendu, couleurs de la palette (ambre et texte), coupé en mouvement réduit. Pour tout retirer : supprimer `ui/new-year` et ses usages (`BrandComponent`, `HomePage`), **pas** `ui/sparkle-burst`, qui sert aussi à la fin du défi (sans-faute, jalon de série).

## Néon : une tuile de focus par écran

- Un tube = un cœur clair (`--core-orange`, `--core-cyan`) en filet et un halo serré de 4 à 12 px. Permis seulement sur : les ondes de la réponse (`--tube-wave-lit`) et du lecteur de manche (barres pleines sans filet clair, halo `--tube-wave-played` sur la seule partie jouée), l'onglet actif de la barre du bas, les barres « // » du logo (`.brand-slash`), le compte à rebours, et **une seule tuile de focus par écran**.
- La tuile de focus prend la classe `tube-amber` (ou le cadre cyan `--tube-frame` : le lecteur de « À réécouter », la carte d'un mode à écoute fixe) : la carte du niveau de fin. Le lecteur de manche et la révélation n'ont pas de cadre. Jamais de lueur ailleurs. Le tube de la tuile et le halo du bouton plein s'ajoutent.
- Un écran de fin n'a qu'une tuile pleine. Un seul bouton plein par écran.

## Sans tuiles

- Aucun cadre ni fond de carte (décisions du 23/12/2026) sur l'accueil, la manche (lecteur et révélation), les groupes, l'historique, le profil d'oreille, le profil du compte, l'arrivée sur une playlist, le live et l'espace contributeur (« Proposer » et « À voter », aux blocs plus serrés) : des sections posées sur un fond uni (`.da-bg--flat`), la grille forte sous l'en-tête puis effacée sur tout le reste de l'écran (la même classe `.da-bg--flat`, aussi portée par `/legal` et `/privacy` pour que la grille ne gêne pas les longs textes) : une seule grille, jamais de seconde en pied. La prochaine action n'est marquée que par le seul bouton plein (aucun `tube-amber`) ; sur l'accueil, seule autre forme pleine, le ▶ rond de chaque ligne de « Tes défis » (on t'attend) et le « + » rond de l'invitation d'un contributeur à proposer un morceau.
- Un écran sans cadre ne doit pas paraître vide : gros titres, gros chiffres, la couleur du sens (ambre le joueur, violet les autres, cyan le son). Les champs, boutons et fenêtres ne changent pas de forme ; un choix de période s'écrit en onglets soulignés d'ambre, les groupes en titres, « Inviter » en rond pointillé violet. À l'arrivée sur une playlist, la pochette est ronde et cerclée d'ambre, les morceaux à deviner sont des ronds « ? » cyan (le son).
- Les chiffres du joueur (« Tes chiffres », ceux du mois sous le calendrier, la carte du profil d'oreille) sont en ronds ambre (`daily/ui/stat-ring`) : un anneau mesure (part jouée, score sur le maximum), un disque teinté compte (nombre sans maximum).
- **Un bloc s'ouvre par sa petite tuile** (`ui/block-tile`, 52 px, décision du 23/12/2026) : un mot court et un vrai chiffre (« mer. / 23 », « joué / 2/5 », « à jouer / 5 »), à la couleur de celui dont parle le bloc (`tone` : ambre le joueur, violet les autres, cyan l'écoute), puis le titre en 20 px, une phrase d'info dessous (14 px) et, s'il mène quelque part, « Voir › » au bout de la ligne du titre (jamais un lien en bas de bloc ; deux exceptions : la carte du lundi, dont la croix occupe cette place, et la carte amis, un podium dans un rond violet qui dit « le classement de ce groupe-là »). C'est la seule tuile permise sur ces écrans. Jamais de chiffre inventé pour remplir la tuile : un bloc sans chiffre qui compte (le profil du compte, les sous-pages du profil d'oreille, la carte d'une partie abandonnée, un compte sans groupe ou sans playlist) garde un titre au « // » de la marque (`.slash-title`, couleur par `--mk`), et le résultat du défi s'ouvre par le score lui-même. Exception : l'invitation à proposer un morceau porte « pour toi / ♪ » (elle s'adresse à ce joueur-là).
- **Le même vide partout** : 36 px entre deux blocs (`--space-block`), 18 px au plus à l'intérieur (`--space-inner`), sur tous les écrans du joueur sauf la manche. Un emplacement resté vide ne compte pas pour un bloc. Une rangée (pochettes, barres) va d'un bord à l'autre ; celle des pochettes, qui défile, déborde jusqu'au bord de l'écran.
- Le lecteur de manche ne dessine que ce qui est joué : une ligne jusqu'au dernier palier, la forme au balayage, sa traîne claire et sa tête blanche (seule lueur avec la forme jouée).

## Une couleur = un sens

- **Ambre** (`--rgb-accent-3`, `--color-accent-3`, une seule famille : plein, contour ou texte) : le joueur et ce qu'il fait (son score, sa ligne dans un classement, le bouton principal, la série, le focus au clavier : filet d'un champ `.app-input`, anneau de 2 px de tout bouton ou lien, posé une fois pour toutes dans `styles.scss`).
- **Cyan** (`--rgb-accent-2`) : le son et le temps (lecteur, extrait, chrono, compte à rebours), plus le gel (`--fill-ice`) et la grille.
  - **Exception, seconde tentative du défi du jour** (décision du 27/11/2026) : le lecteur prend l'ambre du joueur (ligne, forme d'onde `--wave-listened-retry` / `--wave-trail-retry` / `--tube-wave-played-retry`, repères de palier, chiffre des points en jeu) ; le rond « ▶ X s » reste cyan.
- **Violet** (`--rgb-violet`, `--avatar-1` à `--avatar-4`) : les autres joueurs (histogrammes, égaliseur, médiane, classement). Au Live, où tous se voient, il est réservé aux amis de groupe ; un inconnu est en gris (`--text-faint` pour son rond, `--text-muted` pour le texte). Le nombre de joueurs de l'entrée de l'accueil reste violet.
- **Bleu glace** (`--rgb-sky`, `--color-sky`) : dans le sas « À valider » de l'admin seulement, ce qui vient de nos joueurs et contributeurs (le violet y est réservé à Deezer : le filet de sa tuile dans le détail déplié).
- **Ambre d'avertissement** (`--color-warn`) dans le même sas : « Reprise » et « Live » de la fiche MusicBrainz, un point à vérifier avant d'ajouter.
- **Rouge YouTube** (`--rgb-youtube`, 255 0 0) : dans le sas « À valider » de l'admin seulement, le filet de la carte du clip dans le détail déplié (sur la ligne, l'icône officielle non modifiée suffit, sans fond). Jamais `--color-fail` pour cela, et jamais ce rouge pour dire « faux ».
- **Rouge du direct** (`--rgb-live`, `--color-live`) : le point et les mots « En direct » du Live (en capitales, comme le logo), et le contour de son entrée sur l'accueil (seul bloc de l'accueil avec un cadre, comme sur la maquette validée le 26/12/2026). Jamais `--color-fail` pour cela, et jamais ce rouge pour dire « faux ».
- **Vert / rouge** (`--color-success`, `--color-fail`) : juste ou faux, et l'état technique de l'admin (rien à signaler, ou des alertes : le point du bouclier de l'en-tête, comme dans le panneau technique).
- Une action sans sens propre (« Connexion » de l'en-tête, « Créer un compte », toasts de série) est en contour neutre (`--border-neutral`). **« Passer »** est un lien souligné discret sous « Valider » (`--text-light`, `data-testid="round-skip"`), le même dans tous les modes, porté par `TrackRoundComponent` ; **« Abandonner » est le même lien souligné, à côté de « Passer »** (`[roundLinks]`). À la seconde tentative, quand l'artiste ou le titre est trouvé, « Garder X pts » (`accent`) prend la place de « Passer ».
- Disques de niveau : `--disc-*`, seulement pour un disque.

## Boutons et formes

- Tout bouton d'action passe par `<button appButton variant=… size=…>` (`ui/button`) : `primary` (ambre uni `--fill-primary`, texte `--text-on-orange` à environ 8:1, filet `--core-orange`, un seul halo serré `--glow-primary` de 8 px, **sans dégradé** ; un bouton plein par écran, seul à briller), `accent` (contour ambre sans fond), `neutral` (contour `--border-neutral`), `secondary`, `danger`, `ghost` ; `lg` 60 px pour le bouton principal d'un écran, `md` 48 px par défaut, `sm`. Exception : les trois réponses de « À voter », en `accent` et en `lg`, en casse normale, sans aucun bouton plein sur l'écran (`contribution.md`).
- L'ambre est vif (#FF9500) : ne pas l'éclaircir, il virerait au pastel. Jamais de texte blanc sur l'ambre (2,4:1).
- La cloche, dans l'en-tête de l'accueil, est un dessin seul, sans contour : en gris (`--text-light`) au repos, avec ou sans le point ambre (à activer), et en `--text-hi` avec sa pastille violette seulement quand des nouvelles attendent ; sa bulle s'accroche dessous, nouvelles sur `--bg-surface-2`, réglages dans un pied plus sombre, sans titre ni croix ; les accès de l'en-tête passent à la ligne quand ils ne tiennent pas à côté du logo.
- Boutons en rectangle (`rounded-(--radius-button)`, 10 px), jamais `rounded-full` ni `rounded-2xl` sur un bouton, sauf les ronds voulus : commandes du lecteur (↺ en ambre, « ▶ X s » en cyan), ronds de la carte amis (podium, « Inviter »), « + » et croix de l'invitation à proposer un morceau. Les accès de l'en-tête sont des dessins au trait, gris, sans contour, fond ni lueur : le bouclier de l'admin, à gauche de la cloche, porte un point plein vert (rien à signaler) ou rouge (des alertes), sans halo.
- Pied de page : une seule ligne sans filet, deux liens en texte à gauche, trois logos officiels blancs à droite (`.claude/rules/front/core-pwa.md`) ; pas d'icônes au-dessus des liens, qui feraient bloc avec la barre du bas.
- Cartes aux coins réguliers (`--radius-card`, 16 px), pochettes rondes.
- Capitales réservées au logo et aux boutons (le bouton principal les garde) ; étiquettes et titres en casse normale.
- Chiffres du résultat : score en `--font-score`, compte à rebours en `--font-clock`.

## Champs, modales, mobile

- Mobile first : tout écran se pense d'abord pour un téléphone, puis s'élargit (`lg`, 1024 px, pour l'admin et le Live).
- Champs : classe `.app-input`, filet clair `--border-field`, jamais de halo. Sur écran tactile, 16 px au moins (règle `@media (pointer: coarse)` de `styles.scss`, hors couche donc devant `text-sm`) : sous 16 px, Safari sur iPhone zoome au toucher et garde le zoom. E2E `mobile-input-zoom.spec.ts`.
- Pas de zoom au double tap : `touch-action: manipulation` sur `html` (le pincement reste permis). Un conteneur défilant (`overflow: auto` ou `scroll`) côté jeu reprend `touch-manipulation`, Safari y repartant de zéro.
- Une fenêtre plus haute que l'écran défile dans son conteneur (`max-height: calc(100dvh - 2rem)` sur `.app-modal-panel` et `.app-sheet-panel` ; `.app-bubble-panel` s'arrête au-dessus de la barre du bas). L'aide derrière un « ? » est une bulle accrochée à son bouton (`ui/help-bubble`), jamais un panneau qui monte du bas. Jamais de modale maison : `ModalService` (`open`, `openSheet`, `openAnchored` pour une bulle sous un bouton du haut de l'écran, `confirm`).
- Sous la barre du bas, `html.has-bottom-bar` réserve sa hauteur : rien ne doit passer dessous.

## Durées et nombres

- Jamais une durée écrite à la main (`{{ x }}s`) : pipe `appSeconds` ou `formatSeconds` (`ui/format/`), « 0,5 s » en français. Rangs par `formatOrdinal` (« 2e », « 2nd »).

## Animations

- GSAP passe **uniquement** par la façade `ui/motion/motion.ts`, seul fichier qui importe `gsap` (`revealAnswer`, `pressIn`, `flyInto`, `slideIn`, `parade`, `fadeAway`, `cheer`, `flare`, `climb`, `fillTogether`, `turnPage`, `countDown`, `settleIn`, `tossAside`, `dealIn`, `growWhenSeen` (par la directive `appGrow`), `fillRing`, `fillCalendar`, `enterHomeCard`, `fillBarsInTurn`, `shake`, `pop`, `explainScore`, `glide`, `land`, `onEachFrame`). Une animation nouvelle s'y ajoute.
- **Chargement** : sur les écrans du joueur qui lisent une liste, un calendrier ou un profil (groupes, historique, profil d'oreille), la forme de ce qui arrive (`ui/skeleton`, `app-skeleton`), jamais « Chargement… » écrit ; elle attend 0,2 s pour ne pas clignoter, et son texte reste lu par les lecteurs d'écran. L'admin garde son texte.
- **Joyeux, jamais en travers** (décision du 01/01/2027) : entrées courtes et amorties, sans lueur ; un **rebond léger** est permis sur une réussite ou un moment fort, jamais sur un simple affichage. Rien ne retarde le son ni ne bloque un bouton : l'écran final est en place et utilisable dès la première image, l'animation joue par-dessus. Rien en mouvement réduit (`motionReduced()`).
- Vibrations par `vibrate()` (`ui/motion/haptics.ts`) : courtes, une par moment fort (la réponse, un jalon, un vote), muettes sur iPhone et en mouvement réduit.
- `clearProps` limité aux propriétés animées, **jamais `clearProps: 'all'`** : il effacerait les styles posés par Angular.
- Éléments ciblés par `data-motion="…"`. Les animations CSS (`.screen-enter`, `.toast-enter`, `[data-anim]`) tombent en fondu en mouvement réduit et s'arrêtent sous `.no-anim` (E2E).

## Graphiques

- Chart.js passe **uniquement** par la façade `ui/charts/chart.ts` (seul fichier qui l'importe) et le composant `app-bar-chart` : couleurs lues dans les tokens (`var(--color-…)`, jamais de hex ; relues si le navigateur change de jeu de couleurs, le jeu n'ayant pas de thème clair aujourd'hui), animation coupée en mouvement réduit (`motionReduced()`), `aria-label` et tableau `sr-only` des valeurs, légende seulement avec plusieurs séries. Une couleur = un sens, choisie par l'appelant (cyan pour le temps, violet pour les autres joueurs ; vert, jaune, rouge seulement pour l'état technique de l'admin et, dans Jour et Défi, pour les issues des parties, décision du 02/12/2026). Un nouveau type de graphique s'ajoute à la façade.

## Ce qui fait « généré par IA » (à éviter)

Dégradés arc-en-ciel, lueurs partout, emojis décoratifs dans les titres, confettis (seule fête permise : la courte gerbe de `ui/sparkle-burst`, pour un sans-faute ou un jalon de série), cartes empilées toutes identiques (icône, titre, phrase), texte creux (« Découvre », « Plonge », « Prêt à relever le défi ? »), badges ou pastilles sans information, tiret cadratin, capitales dans les titres. Un texte court, direct, tutoyé, qui dit quelque chose de précis. Ce fichier est la référence ; `.claude/agents/gardien-da.md` en est le résumé.
