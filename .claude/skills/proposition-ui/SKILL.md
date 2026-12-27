---
name: proposition-ui
description: Proposer un écran ou un changement d'interface d'InSeconds (options et captures mobiles d'abord, rien de codé sans un « go » explicite). À utiliser dès que Clément demande une idée, une maquette ou une refonte d'écran.
---

# Proposer une interface

1. **Mobile first** : penser et capturer d'abord pour 320 px, 375 px et Pixel 9a (412 x 923).
2. **Lire la direction artistique avant de maquetter** : `.claude/rules/front/direction-artistique.md` fait foi (une couleur = un sens, verre et néon seulement aux endroits qu'elle liste, ce qui fait « généré par IA »).
3. **Propositions d'abord** : 2 ou 3 options avec une recommandation, rendues sur le vrai site (CSS injecté par Playwright) plutôt que dessinées. Poser les captures hors du dépôt, dans le dossier partagé du projet s'il y en a un, sinon dans un dossier temporaire (`propositions/<sujet>-<date>/`), les joindre à la réponse, pochettes masquées (piège 47).
4. **Itérer** : Clément corrige au fil de l'eau ; quand il dit « on discute », répondre par écrit sans refaire de maquettes.
5. **Ne rien coder** tant que Clément n'a pas donné un « go » explicite. Choisir une option n'est pas un go.
6. Au go : suivre le skill `pr-staging`, en petites PR si le chantier est large, puis `gardien-da` sur les écrans touchés.
