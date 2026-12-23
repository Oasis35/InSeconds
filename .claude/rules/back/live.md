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
- **Attendu** = joue ce morceau, n'a pas répondu, a donné signe de vie depuis moins de `Live:AbsenceSeconds`. Un absent garde son trajet `ForgottenAfter` (10 min, au-delà il est oublié, son identifiant compris) et reprend au morceau suivant ; les morceaux partis sans lui ne comptent pas dans ses cinq.
- **Un morceau préparé ne se garde pas** : au bout de `PreparedTrackLifetime` (2 min) ou passé minuit UTC, il est jeté et un autre est demandé (adresse signée, piège 14 ; nouveau Défi du jour, piège 31). Après une veille générale, le premier revenu a de nouveau son compte à rebours. Accepté : un morceau déjà parti à minuit peut être dans le défi qui vient de naître.
- **Qui monte en cours de morceau attend le suivant**, jamais un morceau entamé.
- **Plancher d'écoute** (piège 35) : `TrackRound` de Gameplay, comme les autres modes. Le barème est celui des réglages du Daily (`IRoundRules`).

Tests : `LiveTrainTests`, `LiveOptionsTests`.
