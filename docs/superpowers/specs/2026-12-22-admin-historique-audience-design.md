# Admin : Historique à la place de Jeu, Audience allégée

Conception du 22/12/2026.

## Pourquoi

Les écrans Pilotage › Jeu et Communauté › Audience ne servent pas en l'état : ils comptent sans mener à une décision.

## Lot 1 : Pilotage › Historique (décidé)

L'onglet Jeu devient **Historique** et ne garde qu'un bloc : le tableau des défis du mois qui existe déjà (`ChallengeMonthComponent`). Toucher une ligne ouvre Jour à cette date.

- Navigation : Jour, Historique, Système, Réglages. Adresse `/admin/historique` ; `/admin/jeu` y redirige.
- Mêmes colonnes qu'aujourd'hui, mêmes règles de largeur (Comptes et Invités à partir de `lg`).
- Choix du mois : toucher le nom du mois ouvre une grille des mois par année, pour sauter directement à un mois. Les flèches ‹ › restent à côté. Seuls les mois qui ont un défi se choisissent (du lancement au mois en cours). Même principe que la liste des mois du calendrier de Jour ; pas de champ `type=month`, que Safari et Firefox sur PC n'affichent pas en sélecteur.
- Le mois affiché va dans l'adresse (`?mois=aaaa-mm`). Aujourd'hui, revenir de Jour ramène au mois en cours : le mois parcouru est perdu.
- Supprimés : le sélecteur 7 / 30 / 90 jours, le résumé des parties, les parties par jour, le score médian par jour, les réponses et paliers. Pas de remplacement, pas d'alerte dans Jour.
- Front seulement. Les composants et traductions qui ne servent plus sont retirés ; `StatsStore` reste pour Audience. Tests E2E du tableau du mois et règle `.claude/rules/front/admin.md` mis à jour.

## Lot 2 : Communauté › Audience (validé le 22/12/2026)

Trois blocs, périodes 7, 30 et 90 jours.

1. **Trois chiffres** : joueurs par jour (moyenne) ; habitués (au moins 4 jours joués sur les 7 derniers) ; nouveaux restés (rejoué 7 jours après leur arrivée, sur ceux qui en ont eu le temps). Écart avec la période précédente, sauf si le jeu n'existait pas encore à son début (le cas sur 90 jours : il a démarré le 15/09).
2. **Joueurs par semaine** : habitués, autres, nouveaux.
3. **D'où viennent les nouveaux**, en personnes : arrivés, revenus le lendemain, revenus une semaine après. Les adresses d'un même site sont regroupées, les moteurs de recherche sur une ligne.

Supprimés : arrivés / ont joué / actifs, connus et vus, les retours par appareil, les pourcentages sur de petits effectifs.

Demande un changement serveur (habitués, semaines, période précédente) sur `GET /api/admin/daily/stats`. Les réponses et paliers, que seul Jeu affichait, en sortent.

**Classe d'appareil** : plus d'usage dans l'admin, on cesse de la noter (`/privacy` et `docs/conformite/rgpd.md` suivent). Les valeurs déjà en base restent, sans être lues hors de la copie des données ; supprimer la colonne, irréversible, est une décision à part.

## Approches envisagées pour l'historique

- **A (retenue)** : tableau, puis redirection vers Jour. Peu de travail, les résultats d'un jour restent à un seul endroit.
- **B** : tableau à gauche, jour choisi à droite sur PC. Plus confortable pour comparer, mais répète Jour, retire des colonnes au tableau et revient à A sur téléphone.

## Hors périmètre

Jour, Joueurs, Groupes. Aucune nouvelle donnée collectée. Pas d'analyse de difficulté, de genres ou d'indices.

## Livraison

Deux PR vers `env/staging`, lot 1 d'abord.
