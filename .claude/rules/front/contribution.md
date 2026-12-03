---
paths:
  - "src/front/InSeconds.Client/src/app/contribution/**"
  - "src/front/InSeconds.Client/src/app/core/shell/header-contribute-slot/**"
---
# Domaine contribution

Les comptes qui ont le droit `catalogue.contribute` (octroyé par l'admin, piège 52) proposent des morceaux au sas « À valider ». Côté API : `ContribSearchEndpoint` et `ProposeTrackEndpoint` (`api/catalogue/contrib/…`, piège 54).

- **Domaine `contribution`** (couches `domain`, `data-access`, `feature`, `ui`) : ne dépend que d'`account` (la garde attend `SessionLoader`). Route `/contribuer` (`CONTRIBUTION_ROUTES`, `provideContributionApi()` : client Catalogue, jamais à la racine), gardée par `contributorGuard` (`session.has('catalogue.contribute')`, sinon retour à l'accueil ; le serveur vérifie aussi).
- **Bouton « Contribuer »** : `core` ne connaît aucun domaine, donc `HEADER_CONTRIBUTE` (`core/shell/header-contribute-slot`) est rempli par `provideContribution()` ; `<app-account-link>` l'affiche à côté d'« Admin », et le composant n'est **téléchargé que pour un compte qui a le droit**. Sous 360 px, une note ♪ remplace le mot (nom accessible inchangé). Pas de pastille tant qu'il n'y a rien à voter.
- **Écran « Proposer »** (`ProposerPage`, `ProposerStore`) : recherche à 300 ms de la dernière frappe (2 à 100 caractères, comme l'API ; une réponse périmée est ignorée), résultats **sans pochette** (piège 47), ▶ par ligne par `AudioPreviewPlayer` (un seul son à la fois), « Proposer » qui devient « Reçu » : **« Reçu » est la seule réponse**, l'écran ne dit jamais si le morceau était déjà au pool (piège 54). Pas de message « propositions restantes » : l'API ne limite plus un contributeur, et dire un plafond contredirait le piège 54. Une panne de Deezer se dit (503, `catalogue.deezer_unavailable`) avec « Réessayer » ; un refus de proposition (429…) se dit sur sa ligne, qui reste proposable.
- **Adresse d'extrait** : signée, valable 15 minutes (piège 14). `ProposerStore.previewUrlOf` garde celle de la recherche pendant 10 minutes, puis relance la recherche et retrouve le morceau par son identifiant, sans toucher à la liste si Deezer échoue (l'extrait ne se joue simplement pas).
- **Rien du texte cherché dans la télémétrie** (piège 36) : le front n'envoie la requête qu'à l'API.

Tests : `contribution.api.spec.ts`, `proposer.store.spec.ts`, `proposer.page.spec.ts`, `contribution.guards.spec.ts`, `contribute-link.component.spec.ts`, `header-contribute-slot.component.spec.ts`, E2E `contribution.spec.ts` (l'interrupteur `Catalogue:Contributions:Enabled` est ouvert dans `appsettings.Testing.json` de l'hôte de test).

- **Côté admin** (sas, fiche d'un joueur, écran Sources, compteur de Joueurs) : `admin.md`, qui lit `GET …/contributors/{playerId}` et `…/contributions/settings` du back.
