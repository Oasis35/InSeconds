[🇬🇧 Read in English](README.md)

# InSeconds 🎵

**▶ Joue maintenant : [https://inseconds.cc](https://inseconds.cc)**

[![CI](https://github.com/Oasis35/InSeconds/actions/workflows/ci.yml/badge.svg)](https://github.com/Oasis35/InSeconds/actions/workflows/ci.yml)

> Le blind test musical du jour. Cinq morceaux, les mêmes pour tout le monde. Moins tu écoutes, plus tu marques.

![InSeconds : accueil, écoute, réponse et résultat](docs/screenshot-fr.jpg)

## Le jeu

- La lecture démarre sur **0,5 s**. Tu écoutes plus, palier par palier, jusqu'à 10 s, puis tu devines l'artiste et le titre. Aucun malus à prolonger : seul le dernier palier écouté compte.
- L'artiste et le titre sont notés séparément : un seul des deux vaut la moitié.
- Pas tout à fait juste ? Tu as **un dernier essai**, pour moins de points.
- **Deux indices** pour tout le défi (décennie, pays, initiales), à placer où tu veux.
- Un nouveau défi chaque jour à minuit UTC. Tous les scores sont calculés par le serveur.

| Écouté | 0,5 s | 1 s | 1,5 s | 2 s | 3 s | 5 s | 10 s |
|---|---|---|---|---|---|---|---|
| Points | 1000 | 850 | 700 | 550 | 400 | 250 | 100 |

## Entre amis et compte

- On joue en invité, sans inscription. Le compte est optionnel (lien magique, sans mot de passe) et garde ton historique et ta série quotidienne d'un appareil à l'autre, avec des gels de série.
- Les groupes entre amis (avec un compte) : un classement privé du défi du jour, aujourd'hui et sur la semaine, rejoint par un lien d'invitation.
- Ta propre playlist en blind test (avec un compte), jouée par tous ceux qui ont le lien.
- L'historique garde les jours passés, tes réponses et ton « profil d'oreille ». Le partage de ton score, en texte ou en image pour une story, ne dévoile pas les morceaux.
- En français et en anglais, installable sur ton téléphone (PWA). Avec un compte, tu peux télécharger ou supprimer tes données depuis ton profil. Ce que tu tapes en réponse n'est jamais stocké.

## Sous le capot

| Couche | Tech |
|--------|------|
| Back | Monolithe modulaire .NET 11, Wolverine, EF Core, FluentValidation, Hangfire |
| Base de données | PostgreSQL 17, un schéma par module |
| Front | Angular 22 (zoneless, signals), NgRx SignalStore, Tailwind CSS v4, audio HTML, PWA |
| Données musicales | Deezer (morceaux et extraits de 30 s), MusicBrainz, YouTube (admin), playlists Spotify et Apple Music |
| Tests | xUnit v3, Testcontainers, NetArchTest, Vitest, Sheriff, Playwright |
| Hébergement | Docker sur un VPS OVH derrière Caddy et Cloudflare, GitHub Actions, OpenTelemetry vers Grafana Cloud |

```mermaid
flowchart LR
    front["Application Angular"] --> api_modules
    subgraph api_modules["API InSeconds"]
        modes["Modes : Daily, Playlists, Live"] --> core["Noyau : Players, Catalogue, Social, Notifications"]
        modes --> gameplay["Partagé : Gameplay"]
    end
    api_modules --> db[("PostgreSQL")]
    api_modules --> ext["Deezer, MusicBrainz, YouTube"]
```

Trois choix qui structurent le code : le serveur calcule tous les scores, aucun audio n'est stocké, et un module n'en utilise un autre que par ses contrats (vérifié en CI). Le jeu en direct est dans le code mais encore réservé aux testeurs.

## Développé avec des agents de code

Je conçois et développe InSeconds seul, avec Claude Code. Je décide de ce qui se construit, je valide sur le staging et je mets en production. Le dépôt contient le cadre dans lequel les agents travaillent :

- [des règles par module ou domaine](.claude/rules), chargées seulement quand l'agent touche au code concerné ;
- [des hooks](.claude/hooks) qui bloquent un commit sur une branche protégée ou un code mal formaté ;
- [quatre relecteurs spécialisés](.claude/agents) : bugs et tests, architecture, design, données personnelles ;
- [une CI](docs/exploitation/ci.md) qui refuse une frontière de module franchie ou une doc qui cite un test, un fichier ou un lien disparu.

## Lancer en local

Il faut Docker, le SDK .NET 11 et Node.js 24 (24.15 ou plus).

```bash
cp .env.example .env   # uniquement la première fois, puis renseigner DB_PASSWORD
docker compose up -d database

cd src/back
ConnectionStrings__DefaultConnection="Host=localhost;Port=5432;Database=inseconds;Username=inseconds;Password=<DB_PASSWORD>" \
  dotnet run --project InSeconds.Api.Testing
```

Dans un second terminal :

```bash
cd src/front/InSeconds.Client
npm ci        # uniquement la première fois
npm start
```

Ouvre `http://localhost:5176`. `InSeconds.Api.Testing` est l'API avec un faux Deezer, un faux envoi d'email et des routes de test ; `InSeconds.Api` est l'API réelle. Les migrations sont appliquées au démarrage. L'API sert aussi `/health`, `/health/ready` et le tableau de bord des tâches `/jobs` (admin) sur le port 5175.

## Tests et livraison

```bash
(cd src/back && dotnet test --solution InSeconds.slnx)        # Docker requis

cd src/front/InSeconds.Client
npx ng test --watch=false && npm run lint:arch
E2E_DB_CONNECTION="Host=localhost;Port=5432;Database=inseconds_e2e;Username=inseconds;Password=<DB_PASSWORD>" npm run e2e
```

Les PR visent `env/staging`, déployée sur le staging une fois le check **« CI OK »** passé ; `env/staging` est ensuite mergée dans `main` (merge commit), qui déploie la prod. Voir la [CI](docs/exploitation/ci.md) et le [déploiement](docs/exploitation/deploiement.md).

## Documentation et contribution

- [Contribuer](CONTRIBUTING.md) et [politique de sécurité](SECURITY.md)
- [Sommaire de la doc](docs/README.md), [règles du jeu](docs/regles-du-jeu.md), [décisions d'architecture](docs/architecture/decisions.md)
- [`CLAUDE.md`](CLAUDE.md), [`src/back/CLAUDE.md`](src/back/CLAUDE.md), [`src/front/CLAUDE.md`](src/front/CLAUDE.md) : règles du code, structure et commandes

## Licence

[PolyForm Noncommercial 1.0.0](LICENSE) : libre d'utilisation, de modification et de distribution pour tout usage non commercial. Un usage commercial demande un accord séparé avec l'auteur.

## Contact

Clément, développeur : [LinkedIn](https://www.linkedin.com/in/crageau) · <contact@inseconds.cc>
