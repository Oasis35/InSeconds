# Décisions d'architecture et de produit

Les choix déjà faits, avec leur raison, pour ne pas les rediscuter ni les réimplémenter par erreur. Une nouvelle décision s'ajoute ici, avec sa raison ; l'histoire du projet est dans [`historique/`](../historique/README.md).

## Produit

- **Pas de classement public du défi du jour** : ses statistiques restent anonymes (médiane, égaliseur, histogrammes, rien sous 5 joueurs). Raison : on joue en invité, sans rien exposer à des inconnus.
- **Les groupes entre amis sont ouverts à tout compte** (19/11/2026, #643) : leur classement est celui du Défi du jour (« Cette semaine », 7 jours glissants, et « Aujourd'hui », fermé tant que le joueur n'a pas fini son défi), le même pour tous. Un compte crée un groupe de 15 joueurs au plus et invite par un lien ; le classement entre les pseudos des membres n'est visible que des membres (un non-membre reçoit un 404, jamais un pseudo). Un classement entre amis donne une raison de revenir sans exposer personne à des inconnus ; le groupe se quitte ou se supprime à volonté, et l'effacement d'un compte retire le joueur de ses groupes.
- **Pas de classement général** (retrait de la Survie, 12/2026) : il n'existait que par le niveau de la Survie, avec des alias musicaux ; sans mode qui le nourrit, il disparaît avec lui. Les pseudos ne sont donc jamais visibles hors d'un groupe, sauf au Live (en test, 27/12/2026) : tous ceux qui y jouent se voient, et la fin d'une partie montre les trois meilleures du jour (ou des 7 derniers jours) à partir de 5 joueurs, sans page de classement à consulter.
- **Pas de mode entraînement** (20/11/2026) : un défi passé ne se rejoue pas. La page d'un jour montre ses réponses et ses stats d'office, même à qui ne l'a pas joué, sans rien cacher derrière un bouton (ce serait un entraînement déguisé). L'historique mise sur la relecture : calendrier, « À réécouter », profil d'oreille.
- **Pas de mot de passe** : lien magique uniquement, et le jeu reste 100 % jouable en invité ; un compte optionnel garde série et historique entre appareils. La logique « trouver le compte par l'email, sinon le créer sur l'invité du navigateur » (`AccountSignIn`) est indépendante du moyen de vérification : un futur Google OAuth n'aura qu'à l'appeler.
- **Droits RGPD en libre-service** : copie des données et suppression du compte depuis le profil (identité prouvée par la connexion, rien par email ni par Brevo), même code que la purge des comptes inactifs et que les commandes de secours. Un compte supprimé l'est pour de bon (pas de suppression logique). Durées de conservation dans la tâche de purge existante plutôt qu'une tâche de plus. Détail : [`conformite/rgpd.md`](../conformite/rgpd.md).
- **Usage de Deezer strictement non commercial** : ni publicité, ni revenu, ni partenaire, aucun audio ni image stockés. Détail : [`conformite/conditions-api-deezer.md`](../conformite/conditions-api-deezer.md).

## Back

- **Monolithe modulaire, pas de microservices** : une API, une base, des modules (Players, Catalogue, Social, Notifications, Gameplay, Daily, Playlists, Live) séparés par leurs contrats, vérifiés par les tests d'architecture ; un mode de jeu ne voit jamais un autre mode. Détail : [`contrats-entre-modules.md`](contrats-entre-modules.md).
- **Un noyau ne connaît aucun mode** : Players, Catalogue, Social et Notifications déclarent dans leurs propres `Contracts` ce qu'ils attendent des modes (`IPlayerDataContributor`, `ITrackUsage`, `IMemberScoreSource`, `INotificationSource`…), et chaque mode l'implémente. Aucun noyau ne voit un mode, sans exception : le gel offert à la création d'un compte passe par `Players.Contracts.IAccountCreationHook`, que Daily implémente.
- **Social est un noyau, nourri par contrat** : les groupes et leurs classements ne connaissent aucun mode ; les scores du jour, de la semaine et d'un jour passé arrivent par `IMemberScoreSource` (le Défi du jour), et un nouveau mode s'y ajoute sans toucher à Social. **Un classement par mode, jamais une moyenne des modes** (19/11/2026, #643). Un mode ne voit de Social que ces contrats.
- **Wolverine** pour les endpoints (Wolverine.Http), les transactions automatiques et l'outbox PostgreSQL ; codegen statique. **Pas de RabbitMQ** : l'outbox suffit.
- **PostgreSQL définitif**, un schéma par module, noms en **snake_case**.
- **Un store par module** nommé par l'intention (`IDailyStore`…), **pas de repository générique**.
- **Hangfire** pour les tâches planifiées : stockage PostgreSQL, tableau de bord `/jobs` réservé aux admins, cron dans la configuration, déclenche des commandes Wolverine. TickerQ écarté (trop jeune).
- **Authentification par le cookie standard d'ASP.NET Core**, avec validation de l'appareil en base, plutôt qu'un schéma maison.
- **Clés Data Protection chiffrées par un certificat**, certificat hors de la base et sauvegardé à part.
- **Stats d'un jour terminé figées** (la veille, dès la clôture à minuit UTC), recalculables à la main depuis l'admin ; seul le jour même est calculé en direct.
- **Forme d'onde calculée par l'API et stockée en base** : la forme (2 Ko de chiffres par morceau, pas d'audio) est calculée par une étape de `catalogue-refresh` et, pour un ajout manuel, par un message Wolverine différé de 15 min, sous un seul verrou ; le navigateur ne calcule qu'en repli. Un job horaire et un second job nocturne écartés (pièces en plus, mêmes appels Deezer). Zone grise des conditions assumée ([conformité Deezer](../conformite/conditions-api-deezer.md)).
- **Live : tout en mémoire, direct par SignalR** (26/12/2026) : le mode en test tient dans la mémoire de l'unique instance de l'API (pas de Redis ; en base, seulement ce qui survit à la partie : les réponses 90 jours, le record, et des totaux sans joueur par morceau et par jour, écrites par une file en mémoire et non par l'outbox : le train ne touche jamais la base sous son verrou, et perdre un résultat est acceptable). Avec `Live:PushEnabled`, le serveur mène le train et pousse à chaque joueur son état par un WebSocket SignalR ; les actions restent des `POST` et la relecture de l'état reste le repli et le signe de présence. SignalR choisi plutôt que les SSE pour les salons à venir, la reconnexion et le signal de vie fournis.
- **Blind test maison ouvrable à tous les comptes, Spotify compris** (26/12/2026) : interrupteur à chaud `Playlists:OpenToAll`, fermé à la livraison, à ouvrir à la main ; promotion prévue en janvier, sans mettre Spotify en avant (le risque ci-dessous est assumé).
- **Playlists Spotify lues par la page d'intégration publique** (10/12/2026) : l'API officielle ne rend plus le contenu des playlists d'autrui ; seule la page `open.spotify.com/embed/playlist/<id>` donne titres et artistes (100 au plus), sans compte. On n'en tire que l'artiste et le titre de chaque morceau (cherchés ensuite chez Deezer) et l'adresse de l'image de la playlist (serveur `i.scdn.co` ou `*.spotifycdn.com`, ouverts dans la CSP : le navigateur du joueur s'y connecte, jamais d'image stockée) ; audio et pochettes de morceaux restent ceux de Deezer. Risque connu : ce n'est pas une API, Spotify peut changer la page ou la bloquer, et ses conditions développeur interdisent les jeux ; d'où une page illisible traitée en panne, jamais en « introuvable ».
- **Playlists Apple Music lues par la page publique, derrière un interrupteur** (30/12/2026) : même choix que pour Spotify (l'API officielle demande un compte développeur payant). La page `music.apple.com/fr/playlist/<id>` donne titres et artistes sans compte, **300 au plus**, plafond gardé tel quel. Risque accepté : ce n'est pas une API, et les conditions du site d'Apple interdisent la lecture automatique. D'où `Catalogue:AppleMusic:Enabled`, à chaud et fermé à la livraison, qui arrête toute lecture chez Apple sans toucher aux défis existants, et une conversion toujours en file.
- **Autocomplétion Deezer par l'API** (`GET /api/catalogue/search`) : l'API Deezer refuse les appels CORS du navigateur.
- **Index local de l'autocomplétion** (12/12/2026, piège 57) : les morceaux renvoyés par Deezer sont gardés en base (`catalogue.answer_suggestions`) et lus avant Deezer, pour survivre aux déploiements et aux quotas. Choisi plutôt qu'un cache permanent des saisies, car une saisie est un texte de joueur (piège 36). Purge par la durée puis par le plafond.
- **Sauvegarde de la base hors de l'API** (timer systemd du VPS) : elle doit tourner même quand l'application est en panne. Surveillance des tâches et de la sauvegarde par healthchecks.io plutôt que par une alerte Grafana.

## Exploitation

- **Livraison en deux temps** : PR vers `env/staging`, validée sur `dev.inseconds.cc`, puis PR `env/staging` → `main` en **merge commit** (jamais squash : il crée des conflits au merge suivant). Un correctif urgent peut viser `main`, qui est ensuite remergée dans `env/staging`.
- **`/jobs` sans Cloudflare Access**, en prod comme au staging : la policy Admin de l'API suffit (401 anonyme, 403 joueur). Au staging, Access ne protège que le front (`dev.inseconds.cc`), jamais `api-dev` (les appels du front ne suivent pas la redirection de connexion).
- **Page de rebond GitHub Pages retirée** (`oasis35.github.io/InSeconds`) : ne pas la recréer, le domaine `inseconds.cc` suffit.
- **Grafana Cloud pour la prod seulement** : le staging n'envoie aucune télémétrie ; trois tableaux (Exploitation, Un joueur, Activité) dans [`deploy/grafana/`](../../deploy/grafana/README.md).
- **Emails par Brevo** (expéditeur `compte@inseconds.cc`, suivi des clics désactivé), Resend abandonné.

## Front

- **NgRx SignalStore** ; NgRx Store classique écarté.
- **Domaines calqués sur les modules du back**, frontières vérifiées par Sheriff.
- **Son sur un simple élément audio HTML** : Howler.js essayé puis retiré après la recette sur iPhone.
- **Chart.js pour les graphiques de l'admin** (décidé le 02/12/2026) : la seule bibliothèque de graphiques, importée par le seul `ui/charts/chart.ts` (comme GSAP par `ui/motion`, vérifié par `check-library-facades.mjs`), selon le principe des bibliothèques éprouvées plutôt que du code maison pour ce qui est générique. Écartés : Material UI et AG Grid (deux langages visuels, des données petites, mobile first). TanStack Table reporté : l'admin n'a qu'un seul tableau complexe, le pool.
- **GSAP pour les animations des écrans de jeu** : version épinglée, importé par la seule façade `ui/motion/motion.ts`, coupé en mouvement réduit ; les animations simples restent en CSS.

## Principes

- **Bibliothèques éprouvées plutôt que du code maison** (NgRx SignalStore, CDK Dialog, Hangfire…), même si l'architecture doit s'y adapter. Exception assumée : le son.
- **Une information à un seul endroit** dans la doc : une copie parallèle finit toujours par dériver du code.
- **Mobile first** : toute proposition d'écran se pense d'abord pour un téléphone.

## Idées écartées

Proposées puis refusées : ne pas les reproposer sans un fait nouveau.

- **Lien de défi avec le score d'un ami** (25/11/2026) : l'invité a déjà le partage en émojis ; pour aller plus loin il faut un compte.
- **Mode « Découverte » sans score** : jugé scolaire, comme une visite de musée.
- **Connexion d'un compte Spotify ou Deezer** (17/12/2026) : trop peu d'utilisateurs, et les quotas des deux services sont fermés.
- **Centre de notifications avec de la publicité** : le jeu est sans publicité (mentions légales).
- **Comptage des partages** : non retenu.

## Retrait de la Survie

Le mode Survie (module `Runs`, schéma `runs`) a été retiré en entier (12/2026) : code, tables, colonnes, réglages, docs. Il n'était ouvert qu'aux testeurs ; le droit `players.tester` reste pour réserver un mode en test. Ce qui n'existait que pour lui a disparu avec lui (classement général, alias musicaux, pseudo d'invité, niveau et disques). L'histoire du mode est dans [`historique/`](../historique/README.md). Un nouveau mode se branche sur ce qui est resté : `Gameplay`, `Catalogue`, `Social` (`IMemberScoreSource`) et les emplacements de l'accueil (`HOME_MODE_ENTRIES`).
