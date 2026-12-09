---
paths:
  - "src/back/InSeconds.Api/Modules/Gameplay/**"
  - "src/back/tests/**/Gameplay/**"
---
# Module Gameplay

La mécanique d'un morceau, partagée par les modes : **de la logique pure, sans table, route, réglage ni accès aux données**. Point d'entrée `GameplayModule.AddGameplay()` (singletons : `IAnswerMatcher`, `ISeededShuffle`). Ne dépend au plus que de `Catalogue/Contracts` et ne connaît aucun mode ; les noyaux ne le voient pas (`Gameplay_NeDependQueDeCatalogueContracts_EtResteSansAccesAuxDonneesNiAuWeb`, `LesModulesDesNoyaux_NeDependentPasDeGameplay`, `CatalogueEtGameplay_NeConnaissentAucunMode`). **Tout ce qu'un mode utilise est dans `Contracts/`** ; `Domain/` ne contient que des implémentations.

- **`TrackRound`** (objet valeur immuable) : ce que la manche garde, **ni le morceau ni les points**. Le mode range l'écoute dans sa session et reconstitue la manche (`Resume`). L'identité du morceau et le verrou du morceau en cours sont l'affaire du mode (piège 35).
- **Plancher d'écoute** (piège 35) : `Listen` garde le maximum, jamais réduit ; `Answer` refuse un palier annoncé sous le plancher (`AnswerResult.BelowFloor`). Un morceau sans extrait (jamais écouté) n'a pas de plancher.
- **`DurationScale`** (`Contracts/Scoring.cs`) : le barème de départ (paliers et points) : valeur par défaut des réglages du Daily.
- **`IRoundRules` et `RoundRuleChecks`** (`Contracts/RoundRules.cs`) : les règles de manche que les modes partagent (paliers, barème, pourcentage de la seconde tentative, stock et seuils des indices) et leur mécanique pure (`HintLevelAt`, `CanOfferRetry`, `CanTakeHint`, `IsAllowedDuration`). **Le Daily implémente `IRoundRules`** (`DailyRules`, enregistré dans `DailyModule`) : les valeurs restent les réglages `Daily:*` (aucune clé ne bouge), lus à chaud ; un autre mode (Playlists) les lit par ce contrat sans connaître le Daily et suit donc ses réglages. Tests : `RoundRuleChecksTests`.
- **`RoundOutcome`** : artiste et titre corrigés séparément ; le titre est juste s'il égale `Title` ou l'un des titres alternatifs (`TrackNames`) ; **aucun point** (le barème est au mode).
- **`TrackHints`** (`Contracts/Hints.cs`, fonction pure statique, sans état ni interface : comme `TrackRound`) : le contenu d'un indice par niveau (1 décennie, 2 initiales de l'artiste, 3 initiales du titre, 4 les trois ; **les niveaux ne se cumulent pas**, sauf le dernier ; année inconnue : le niveau 1 retombe sur les initiales de l'artiste ; jamais la longueur des mots). **Le choix du niveau, les seuils d'écoute et le stock sont au mode** (Daily : `DailyRules.HintLevelAt`, `DailySession.TakeHint`) : Gameplay ne connaît ni réglage ni session. Tests : `TrackHintsTests`.
- **`FuzzyAnswerMatcher`** : casse, accents, parenthèses, ponctuation et mots vides ignorés, puis Levenshtein borné à min(2, longueur de la **référence** ÷ 3) (allonger la saisie ne gonfle pas la tolérance). Saisie de plus de `MaxInputLength` (600) refusée sans être lue (coût quadratique), distance non calculée si l'écart de longueur dépasse déjà le seuil.
- **`FisherYatesShuffle`** : ordre **stable** pour une graine et une liste, testé contre un ordre épinglé : changer l'algorithme changerait les morceaux d'une date déjà annoncée. `Random(graine)` est voulu (la graine du Daily est publique). La liste reçue n'est pas modifiée.
