---
paths:
  - "src/front/InSeconds.Client/src/app/home/**"
---
# Domaine home : l'accueil

L'accueil (`/`) est la page `HomePage` (`home/feature/home`) : l'en-tête (marque, compte, son, Instagram), l'annonce (`HomeAnnounceSlotComponent`), **la carte du défi**, les cartes des autres modes (`<app-home-mode-entries>`, jeton `HOME_MODE_ENTRIES` de `core/shell`), la ligne d'installation et les mentions légales. `home` ne connaît aucun mode et n'importe que `core` et `ui` (`DOMAIN_DEPENDENCIES` de `sheriff.config.ts` : aucune dépendance de domaine).

- **La carte du défi** arrive par le jeton `HOME_CHALLENGE` (`home/data-access/home-challenge.ts`) : le domaine qui la fournit donne son composant (`card`, qui reçoit l'entrée `leading`), son avancement (`phase` : `loading`, `play`, `done`, `error`) et le nombre de parties jouées. La page ne lit que la phase : `loading` cache les liens d'en-tête, l'annonce, les cartes des modes et le pied ; `play` met la carte du défi puis toutes les cartes des modes ; `done` met d'abord les cartes de tête (`placement="lead"`), puis le résultat, puis les autres cartes et la ligne d'installation ; `error` ne garde que la carte d'erreur. `leading` dit à la carte qu'une carte de tête est posée au-dessus : le résultat n'est plus la tuile du moment (`focus` de `home-done-card`).
- **Aujourd'hui seul `daily` fournit la carte** : `DailyShellComponent` fournit `provideDailyHome()` (`daily/feature/home-card`, composant `DailyHomeCardComponent`, phase `homePhaseOf`) avec l'état du jour (`HomeStore`) que la manche (`/daily`) partage ; c'est pourquoi la route racine reste `DAILY_ROUTES`, dont la route vide monte `HomePage`. Un second mode public au centre de l'accueil fournirait son propre `HOME_CHALLENGE` sous sa coquille.
- **Aucune importation de la manche** : `scripts/check-home-split.mjs` scanne `home` et `daily` (hors manche) ; `lint:arch` échoue si l'accueil embarque le lecteur, la forme d'onde ou l'autocomplétion.
- **La tuile « Blind test maison »** (`playlists/feature/home-entry`, clés `playlists.tile.*`) est une entrée `HOME_MODE_ENTRIES` rangée après la carte amis (`HOME_ENTRY_ORDER.playlists`). Elle ne s'affiche qu'au droit `players.tester` ; elle porte le champ « Coller » et « Jouer », et les deux dernières playlists à rejouer (`.claude/rules/front/playlists.md`). Test : `playlists-home-entry.component.spec.ts`.
- **La tuile « crée un compte » d'un invité** est celle du domaine `account` (`account/ui/guest-account-tile` : titre, phrase et icône en entrée, croix, « Créer un compte » et « J'ai déjà un compte », clés `account.guestTile.*`) ; le défi du jour lui donne son texte et son icône (`daily/ui/guest-tile`, `daily.guestTile.*`).

Tests : `home.page.spec.ts`, `provide-daily-home.spec.ts`, `guest-account-tile.component.spec.ts`, `daily-guest-tile.component.spec.ts`, `check-home-split.test.mjs`, E2E `login-nudges.spec.ts` et `streak-freeze.spec.ts` (tuile invité), `home-friends.spec.ts` (cartes des modes).
