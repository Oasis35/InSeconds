---
paths:
  - "src/back/InSeconds.Api/Modules/Live/**"
  - "src/back/tests/**/Live/**"
---
# Module Live

Un mode de jeu en test (droit testeur, `Live:Enabled` fermé par défaut, ouvert au staging) : **le train**. Tous ceux qui sont à bord entendent le même morceau en même temps, chacun joue pour son propre record sur `LiveTrain.StopsPerTrip` (5) morceaux. Ni opposition, ni classement, ni seconde tentative, ni indice.

- **Tout est en mémoire** : ni table, ni schéma, ni port de persistance. Une seule instance de l'API tourne ; un redéploiement fait repartir le train et perd les trajets en cours (voulu). Donc rien à effacer ni à exporter (piège 48) : si une table arrive un jour avec un `player_id`, elle y entre.
- **`LiveTrain`** (`Domain/`) porte toutes les règles, sans horloge (l'heure est un paramètre) ni verrou (l'appelant le tient). **Aucune tâche de fond** : il avance quand un téléphone demande l'état (`Advance`). Sans joueur présent, il s'arrête (`Parked`) et n'appelle plus Deezer.
- **Un morceau** dure `Live:TrackSeconds` au plus (figé à son départ), se ferme dès que plus personne n'est attendu, et le suivant part après `Live:PauseSeconds`. Une réponse est acceptée jusqu'à `AnswerGrace` (2 s) après la fin : le téléphone envoie la saisie telle quelle à la dernière seconde.
- **Attendu** = joue ce morceau, n'a pas répondu, a donné signe de vie depuis moins de `Live:AbsenceSeconds`. Un absent garde son trajet `ForgottenAfter` (10 min) et reprend au morceau suivant ; les morceaux partis sans lui ne comptent pas dans ses cinq.
- **Qui monte en cours de morceau attend le suivant**, jamais un morceau entamé.
- **Plancher d'écoute** (piège 35) : `TrackRound` de Gameplay, comme les autres modes. Le barème est celui des réglages du Daily (`IRoundRules`).

- **Une demande** (`LiveEndpoints`) : `LiveGate` vérifie le mode ouvert puis le droit testeur, et agit sur le train dans `LoadAsync`, vérification et changement **sous le même verrou** (`LiveStation`, seul train de l'API) ; `Validate` traduit le refus, `Post` rend l'état (`LiveStateReader`). Jamais d'appel à la base ou à Deezer sous le verrou. Routes hors transaction : `GET /api/live` (toutes les 2 s, c'est aussi le signe de présence), `POST /api/live/board`, `/listening`, `/answers`, `/leave`, et `GET /api/live/access` (toujours 200, sans présence : pour le bouton de l'accueil).
- **L'état ne donne que des durées** (« dans 3 s »), jamais une heure : l'horloge d'un téléphone peut être décalée. Rien n'identifie le morceau avant la réponse de ce joueur ou la fin de son temps (piège 31) ; l'extrait n'est donné qu'au départ, et seulement à qui le joue.
- **Le morceau suivant** se prépare pendant le compte à rebours (`LiveDispatcher`, une seule demande à la fois) : au hasard dans le pool, jamais un déjà parti depuis le démarrage de l'API ni celui d'un défi en cours (`ITrackPoolUsage`), trois essais si Deezer n'a pas d'extrait, puis le train attend. Une panne de Deezer ne change rien au morceau (piège 16).
- Limite d'appels `live-play` (400 en 5 min par joueur) ; journaux 1700 et 1701, sans joueur.

Tests : `LiveTrainTests`, `LiveOptionsTests`, `LiveTests` (`Piege31_…`, `Piege35_…`), `LiveOpenApiTests`.
