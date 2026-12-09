---
paths:
  - "src/front/InSeconds.Client/src/app/playlists/**"
---
# Domaine front `playlists`

Le « Blind test maison » : la tuile de l'accueil (`feature/home-entry`, `.claude/rules/front/home.md`) et l'écran de création. Règles du serveur : `.claude/rules/back/playlists.md`.

- **Routes** : `/playlists/new` (`PLAYLISTS_ROUTES`, chargées à la demande avec `providePlaylistsApi()`, jamais à la racine). Le lien d'un défi est `/p/<code>` (`challengePath`, `challengeUrl` dans `domain/challenge.ts`) ; son écran de jeu n'existe pas encore, le « défi prêt » n'a donc pas de bouton « Jouer ». Le code est un secret : `link-path.ts` (préfixe `/p/`) le masque avant toute remontée.
- **Création** (`NewChallengePage`) : un champ pour le lien Deezer collé, le serveur décide de tout (droit testeur, limite, playlist valide). Un invité voit « Créer un compte » sans formulaire. Pendant la lecture chez Deezer, champ et bouton sont fermés (« Lecture de la playlist… »). Un refus garde le texte collé et montre `errors.playlists.<code>` (`too_many_requests` : `errors.common.too_many_requests` ; autre échec : `playlists.create.failed`). Le texte collé n'est jamais gardé ni remonté.
- **Défi prêt** : image de la playlist en petit (`PlaylistCoverComponent`, 56 px, décorative, retirée si elle ne charge pas), titre, « Morceaux vus : N sur M », la ligne « Petite playlist » si le serveur la dit (`smallPlaylist`), « Envoyer à mes amis » (`ChallengeShare` : menu du téléphone, sinon presse-papier), « Tirer 5 autres » (nouveau lien, même playlist). Quand tout a été vu (`isLooping`), « Ajoute une autre playlist pour varier » ramène au formulaire vide ; aucun message de fin.
- **Texte « 5 »** : « 5 morceaux » est écrit en dur dans les libellés (`playlists.create.subtitle`, `ready.redraw`, `share.text`) ; si `Playlists:TracksPerChallenge` change, les adapter.
- **Image** : seule adresse en `*.dzcdn.net` (CSP `img-src`), jamais gardée côté navigateur (`ngsw-config.json` sans `dataGroups`, piège 47).
- Tests : `new-challenge.page.spec.ts`, `playlist-cover.component.spec.ts`, `domain/challenge.spec.ts`.
