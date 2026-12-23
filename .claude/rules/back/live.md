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
- **Les autres joueurs** (`LiveTrain.OthersAt`, `stop.others`) : pseudo, trouvé ou non, palier écouté, seulement **une fois son propre résultat connu** (savoir qu'un autre a trouvé est un indice, piège 31) ; ni score, ni saisie, ni classement (ordre alphabétique). Un absent sans réponse n'y est pas ; un joueur reparti pour un trajet y reste jusqu'au morceau suivant, un joueur descendu disparaît. Le pseudo est lu à la montée (`IPlayerDirectory`, avant le verrou) et vit en mémoire avec le trajet.
- **Temps moyens** du trajet (`AverageAnswer`, `AverageWait`) : du départ à la réponse (tout le temps donné sans réponse), puis de la réponse à la fin du morceau pour tous, compte à rebours non compris. Montrés au joueur seulement, ni journal ni métrique.
- **Plancher d'écoute** (piège 35) : `TrackRound` de Gameplay, comme les autres modes. Le barème est celui des réglages du Daily (`IRoundRules`).

- **Une demande** (`LiveEndpoints`) : `LiveGate` vérifie le mode ouvert puis le droit testeur, et agit sur le train dans `LoadAsync`, vérification et changement **sous le même verrou** (`LiveStation`, seul train de l'API) ; `Validate` traduit le refus, `Post` rend l'état (`LiveStateReader`). Jamais d'appel à la base ou à Deezer sous le verrou. Routes hors transaction : `GET /api/live` (toutes les 2 s, c'est aussi le signe de présence), `POST /api/live/board`, `/listening`, `/answers`, `/leave`, et `GET /api/live/access` (toujours 200, sans présence : pour le bouton de l'accueil).
- **L'état ne donne que des durées** (« dans 3 s »), jamais une heure : l'horloge d'un téléphone peut être décalée. Rien n'identifie le morceau avant la réponse de ce joueur ou la fin de son temps (piège 31) ; l'extrait n'est donné qu'au départ, et seulement à qui le joue.
- **Le morceau suivant** se prépare pendant le compte à rebours, **à part de la demande du joueur** (`LiveDispatcher`, une préparation à la fois, 15 s au plus) : ni un résultat ni une réponse n'attendent Deezer. Le tirage (`LiveDraw`) : au hasard dans le pool, jamais celui d'un défi en cours (`ITrackPoolUsage`), ni un morceau mis de côté (`LiveTrain.SetAside` : déjà parti, ou sans extrait chez Deezer) tant que le pool n'a pas fait le tour ; trois essais, puis le train attend. Une panne de Deezer ne dit rien du morceau (piège 16).
- **Oubli** : sans aucune demande pendant dix minutes (tous partis, mode fermé), un réveil de `LiveStation` fait avancer le train, qui oublie ses joueurs. C'est ce qui tient lieu d'effacement : un compte supprimé disparaît du train en dix minutes au plus (`docs/conformite/rgpd.md`).
- Limite d'appels `live-play` (400 en 5 min par joueur) ; journaux 1700 à 1703, aucun joueur dans le message. Avant une ouverture au public : échantillonner les traces de `GET /api/live` (une toutes les 2 s par joueur).

Tests : `LiveTrainTests`, `LiveOptionsTests`, `LiveTests` (`Piege31_…`, `Piege35_…`), `LiveOpenApiTests`.
