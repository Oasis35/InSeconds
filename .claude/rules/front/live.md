---
paths:
  - "src/front/InSeconds.Client/src/app/live/**"
---
# Domaine front `live`

L'écran du train (`/live`, testeurs) ; les règles du jeu vivent côté serveur : `.claude/rules/back/live.md`. Il n'importe que `gameplay` (la manche du défi, sans seconde tentative ni indice).

- **`LiveStore`** (`data-access/live.store.ts`, fourni par la page avec `TrackRoundStore`) relit `GET /api/live` toutes les 2 s, une relecture à la fois (la suivante part 2 s après la réponse), pile à la fin du compte à rebours pour que les téléphones partent presque ensemble (`refreshDelay`), et tout de suite au retour sur la page. **Le serveur seul fait avancer le train** : les chronos de l'appareil décomptent des durées reçues (`performance.now()`), jamais une heure.
- **Seule la réponse à la dernière demande compte** (`epoch`) : une relecture partie avant une action, ou doublée par celle du retour sur la page, est ignorée. Un arrêt plus ancien que la manche en cours l'est aussi. Une relecture sans réponse est abandonnée après 5 s, sinon plus rien ne dirait la présence.
- **Le train peut repartir sans ce joueur** (trajet fini et les autres continuent, téléphone en veille) : son résultat reste à l'écran (`reveal` est gardé, pas relu de l'arrêt en cours) ; une manche restée sans réponse se ferme, il attend le suivant ou voit sa fin de trajet.
- **Il faut un clic pour jouer** (`joined`) : « Monter » déverrouille le son pour tout le trajet. Après un rechargement, le serveur a gardé le trajet mais l'écran repasse par « Reprendre », et le morceau en cours reprend avec son plancher d'écoute (piège 35).
- **La manche part une fois par arrêt** (`startedStop`) ; le résultat vient toujours de l'état du serveur (`reveal`) et s'affiche d'où que la manche en soit : réponse envoyée, envoi en échec, temps écoulé, extrait illisible. À la fin du temps (`timeUp`), le composant envoie la saisie telle quelle ; le serveur l'accepte encore 2 s.
- **Écrans** (`screen`) : à quai et en attente du départ (le même, seul le bas change), manche puis résultat, fin de trajet. Sous le résultat : une ligne violette par autre joueur (`LiveOthersComponent`, point plein une fois qu'il a fini, sans score ni classement ; le serveur ne les donne qu'après sa propre réponse), « Encore N joueurs, 21 s au plus », puis le compte à rebours, puis le morceau suivant arrive seul. « Voir le résultat » n'existe qu'au cinquième morceau. La barre du bas disparaît une fois à bord (`setImmersive`).
- **Le record** (`LiveRecord`, `localStorage` `inseconds.live.record`) vit sur l'appareil seulement, écrit une fois par trajet terminé, dès que le cinquième résultat est connu (pas au clic sur « Voir le résultat »), page rechargée entre-temps comprise ; `recordOutcome` dit s'il est posé, battu, égalé ou manqué. La fin (`LiveTripEndComponent`) montre aussi une barre par morceau et les temps moyens de réponse et d'attente, pour régler les durées pendant le test.
- **Cyan = le temps** : l'anneau (`LiveClockComponent`) est toujours cyan, et glisse à chaque image (`onEachFrame`) vers une heure de fin que les relectures recalent en douceur ; les segments du trajet et le score sont ambre (le joueur).
- **Bouton de l'accueil** (`LiveHomeEntryComponent`, `provideLive()`) : brut pendant le test ; il apporte son propre client d'API et ne demande `GET /api/live/access` que pour un testeur.

Tests : `live.store.spec.ts`, `live.api.spec.ts`, `live-state.spec.ts`, `record-outcome.spec.ts`, `live-record.spec.ts`, `live.page.spec.ts`, `live-home-entry.component.spec.ts`, E2E `live-players.spec.ts` (deux navigateurs) et `live.spec.ts` (trajet entier et record compris ; l'hôte de test ouvre le mode par `live-settings`).
