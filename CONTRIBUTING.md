# Contribuer

InSeconds est un projet personnel, sous licence non commerciale (voir [`LICENSE`](LICENSE)). Les contributions sont les bienvenues, dans un cadre court.

## Avant de coder

1. **Ouvre une issue d'abord**, avec le [modèle de brief](.github/ISSUE_TEMPLATE/brief.md). Une nouveauté ou un écran attend l'accord du mainteneur avant tout code ; un correctif de bug peut être proposé directement.
2. Lis les décisions déjà prises dans [`docs/architecture/decisions.md`](docs/architecture/decisions.md) pour ne pas rediscuter l'une d'elles, et le [`CLAUDE.md`](CLAUDE.md) pour les règles du code (modules, tests, pièges).

## Proposer une PR

- Branche `feat/<sujet>` depuis `env/staging`, PR vers `env/staging` (jamais directement vers `main`). Une PR ne fait que son brief.
- Mets les tests et la doc à jour ; remplis le modèle de PR. Le check « CI OK » doit être vert.
- Commandes de build, de test et ports : [`src/back/CLAUDE.md`](src/back/CLAUDE.md) et [`src/front/CLAUDE.md`](src/front/CLAUDE.md).

## Hors du code

- **Faille de sécurité** : jamais en issue publique, voir [`SECURITY.md`](SECURITY.md).
- **Morceaux à ajouter au jeu** : pas de PR, le droit « Contribuer » du jeu sert à les proposer.

---

# Contributing (English)

InSeconds is a personal project under a non-commercial license (see [`LICENSE`](LICENSE)). Please **open an issue first** (brief template); new features and screens need the maintainer's go before any code, bug fixes can be proposed directly. Branch from `env/staging`, open the PR against `env/staging`, keep it to its brief, update tests and docs, and make "CI OK" green. Rules and commands: [`CLAUDE.md`](CLAUDE.md). Security issues: [`SECURITY.md`](SECURITY.md), never a public issue.
