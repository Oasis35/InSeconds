---
paths:
  - "src/front/InSeconds.Client/src/app/live/**"
---
# Domaine front `live`

L'écran du train (`/live`, testeurs) ; les règles du jeu vivent côté serveur : `.claude/rules/back/live.md`. Il n'importe que `gameplay` (la manche du défi, sans seconde tentative ni indice).

- **`LiveStore`** (`data-access/live.store.ts`, fourni par la page avec `TrackRoundStore`) relit `GET /api/live` toutes les 2 s, une relecture à la fois (la suivante part 2 s après la réponse), et tout de suite au retour sur la page. **Le serveur seul fait avancer le train** : les chronos de l'appareil décomptent des durées reçues (`performance.now()`), jamais une heure.
- **Une relecture partie avant une action** (monter, répondre, descendre) est ignorée à son arrivée (`epoch`) : elle ferait reculer l'écran.
- **Il faut un clic pour jouer** (`joined`) : « Monter » déverrouille le son pour tout le trajet. Après un rechargement, le serveur a gardé le trajet mais l'écran repasse par « Reprendre », et le morceau en cours reprend avec son plancher d'écoute (piège 35).
- **La manche part une fois par arrêt** (`startedStop`) ; le résultat vient toujours de l'état du serveur (`reveal`) et s'affiche d'où que la manche en soit : réponse envoyée, envoi en échec, temps écoulé, extrait illisible. À la fin du temps (`timeUp`), le composant envoie la saisie telle quelle ; le serveur l'accepte encore 2 s.
- **Écrans** (`screen`) : à quai et en attente du départ (le même, seul le bas change), manche puis résultat, fin de trajet. Sous le résultat : « On attend encore N joueurs » (un nombre), puis le compte à rebours, puis le morceau suivant arrive seul. « Voir le résultat » n'existe qu'au cinquième morceau. La barre du bas disparaît une fois à bord (`setImmersive`).
- **Cyan = le temps** : l'anneau (`LiveClockComponent`) est toujours cyan ; les segments du trajet et le score sont ambre (le joueur).
- **Bouton de l'accueil** (`LiveHomeEntryComponent`, `provideLive()`) : brut pendant le test ; il apporte son propre client d'API et ne demande `GET /api/live/access` que pour un testeur.

Tests : `live.store.spec.ts`, `live.api.spec.ts`, `live-state.spec.ts`, `live.page.spec.ts`, `live-home-entry.component.spec.ts`, E2E `live.spec.ts` (l'hôte de test ouvre le mode par `live-settings`).
