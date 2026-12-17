# Réglages : nouvelle disposition (PC et téléphone)

## Intention
La page Pilotage > Réglages (`HotSettingsListComponent`, `settings.page.ts`) est illisible : grille à 2 colonnes pleine de trous, champs de largeurs inégales, lignes qui grandissent quand une valeur est modifiée, 800 px de marge perdue de chaque côté sur PC. On la range pour qu'elle se lise comme un écran de réglages : une rubrique = une carte, des lignes de hauteur constante, toute la largeur utilisée.

## Objectifs
- Lecture verticale par colonne, aucun trou entre rubriques.
- Champs de largeur fixe et alignés (6 rem pour un nombre, 3,5 rem par élément de liste).
- Une ligne garde sa hauteur quand elle est modifiée (hors édition en cours sur téléphone).
- Toute la largeur de l'écran utilisée sur PC.
- Mobile first : tout atteignable en deux touchers.

## Hors périmètre
- Logique des brouillons, validation, confirmation (`ModalService.confirm`), `changeRequested`, API : inchangées.
- Aucun nouveau réglage, aucune clé i18n supprimée.

## Approches considérées
1. **Domaines en onglets + cartes en colonnes (retenue)** : lecture naturelle, largeur exploitée, regroupement en 5 domaines.
2. Colonne unique avec sommaire collant : refusée, le rail de l'admin est déjà une colonne de navigation et la page resterait étroite.
3. Tableau dense : refusé, mal adapté au téléphone et aux aides par réglage.
Choix de Clément : onglets de domaine (17/12/2026).

## Design
**Domaines** (contrôle segmenté, dans la page, sous la recherche sur téléphone) :
Deezer (Deezer, Contrôle de nuit, Formes d'onde) ; Catalogue (Contributeurs, Votes, Suggestions, Index des suggestions, Clips YouTube) ; Jeu (Défi du jour, Indices, Série et gels) ; Social (Groupes) ; Playlists (Blind test maison, Lecture Spotify). « Tous » (filtre) ou une recherche affiche tout. Une rubrique inconnue va dans « Autres ». L'appartenance rubrique -> domaine vit dans `domain/hot-settings.ts` (pur, testé).

**PC (`lg`, 1024 px)** : le plafond `max-w-5xl` de `settings.page.ts` saute, largeur fluide plafonnée vers 1600 px. Cartes en CSS multi-colonnes (`columns-1`, 2 dès `lg`, 3 dès `2xl`), `break-inside: avoid`. Rubriques ouvertes par défaut, repliables.

**Téléphone** : une colonne, domaines en segments qui défilent, rubriques repliées (une seule ouverte à la fois), point ambre sur une rubrique repliée qui contient une valeur modifiée.

**Ligne** : libellé à gauche (une ligne, coupée proprement), « i » collé au libellé, ↺ puis contrôle à droite. Hauteur 52 px, cibles 44 px.
- Valeur modifiée : point ambre devant le libellé. Fin de la pastille « défaut X » et de la ligne « Défaut » (option 1 choisie).
- ↺ remet le défaut ; son `aria-label` et son infobulle disent « Remettre le défaut : X » ; sur téléphone le défaut est écrit dans l'aide dépliée par « i ».
- « Enregistrer » : sur PC sur la ligne, à gauche du champ ; sur téléphone une ligne « Annuler / Enregistrer » sous la ligne, seulement pendant l'édition.
- Listes (seuils d'indices, parts par tranche d'années) : champs de largeur égale sur une rangée (sur téléphone, sous le libellé).

**CSS** : nouvelle classe `app-input-sm` dans `styles.scss` (largeur propre, remplace le `w-24` écrasé par `width:100%` de `.app-input`), 16 px au toucher.

**Libellés** : libellés courts pour les listes et les unités (clés `admin.settings.short.*`, FR et EN).

## À la charge du builder
- Fichiers : `hot-settings-list.component.ts` (+ spec), `settings.page.ts`, `domain/hot-settings.ts` (+ spec), `styles.scss`, `fr.json` / `en.json`.
- Tests : specs adaptées (domaines, ↺, point ambre, accordéon), E2E admin si un sélecteur change, `lint:arch`, `build`, `gardien-da`, `relecteur-pr`.
- Une PR = ce brief : brouillon vers `env/staging`.
