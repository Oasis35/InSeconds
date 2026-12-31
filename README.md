[🇫🇷 Lire en français](README.fr.md)

# InSeconds 🎵

**▶ Play now: [https://inseconds.cc](https://inseconds.cc)**

[![CI](https://github.com/Oasis35/InSeconds/actions/workflows/ci.yml/badge.svg)](https://github.com/Oasis35/InSeconds/actions/workflows/ci.yml)

> A daily music blind test. Five tracks, the same for everyone. The less you listen, the more you score.

![InSeconds: home, listening, answer and result screens](docs/screenshot-en.jpg)

## The game

- Playback starts with **0.5 s**. Listen more, step by step, up to 10 s, then guess the artist and the title. No penalty for extending: only the last step listened counts.
- Artist and title are scored separately: only one right is worth half.
- Not quite right? You get **one last try**, for fewer points.
- **Two hints** for the whole challenge (decade, country, initials), to use where you want.
- A new challenge every day at midnight UTC. All scoring happens on the server.

| Listened | 0.5 s | 1 s | 1.5 s | 2 s | 3 s | 5 s | 10 s |
|---|---|---|---|---|---|---|---|
| Points | 1000 | 850 | 700 | 550 | 400 | 250 | 100 |

## Friends and account

- Play as a guest, no sign-up. An account is optional (passwordless magic link) and keeps your history and daily streak across devices, with streak freezes.
- Friend groups (with an account): a private ranking on the daily challenge, today and this week, joined by invite link.
- Your own playlist as a blind test (with an account), played by anyone who has the link.
- Past days, your answers and your "ear profile" are in the history. Share your score, as text or as a story picture, without spoiling the tracks.
- French and English, installable on your phone (PWA). With an account, you can download or delete your data from your profile. What you type as an answer is never stored.

## Under the hood

| Layer | Tech |
|-------|------|
| Backend | .NET 11 modular monolith, Wolverine, EF Core, FluentValidation, Hangfire |
| Database | PostgreSQL 17, one schema per module |
| Frontend | Angular 22 (zoneless, signals), NgRx SignalStore, Tailwind CSS v4, HTML audio, PWA |
| Music data | Deezer (tracks and 30 s previews), MusicBrainz, YouTube (admin), Spotify and Apple Music playlists |
| Tests | xUnit v3, Testcontainers, NetArchTest, Vitest, Sheriff, Playwright |
| Hosting | Docker on an OVH VPS behind Caddy and Cloudflare, GitHub Actions, OpenTelemetry to Grafana Cloud |

```mermaid
flowchart LR
    front["Angular app"] --> api_modules
    subgraph api_modules["InSeconds API"]
        modes["Modes: Daily, Playlists, Live"] --> core["Core: Players, Catalogue, Social, Notifications"]
        modes --> gameplay["Shared: Gameplay"]
    end
    api_modules --> db[("PostgreSQL")]
    api_modules --> ext["Deezer, MusicBrainz, YouTube"]
```

Three choices that shape the code: the server computes every score, no audio is ever stored, and a module only uses another through its contracts (checked in CI). Live play is in the code but still restricted to testers.

## Built with coding agents

I design and build InSeconds on my own, with Claude Code. I decide what gets built, check it on staging and ship it to production. The repository holds the framework the agents work in (written in French):

- [rules for each module or domain](.claude/rules), loaded only when the agent touches the code they cover;
- [hooks](.claude/hooks) that block a commit on a protected branch or badly formatted code;
- [four specialised reviewers](.claude/agents): bugs and tests, architecture, design, personal data;
- [a CI](docs/exploitation/ci.md) that rejects a crossed module boundary or docs that cite a test, file or link that no longer exists.

## Run it locally

You need Docker, the .NET 11 SDK and Node.js 24 (24.15 or later).

```bash
cp .env.example .env   # first time only, then fill in DB_PASSWORD
docker compose up -d database

cd src/back
ConnectionStrings__DefaultConnection="Host=localhost;Port=5432;Database=inseconds;Username=inseconds;Password=<DB_PASSWORD>" \
  dotnet run --project InSeconds.Api.Testing
```

In a second terminal:

```bash
cd src/front/InSeconds.Client
npm ci        # first time only
npm start
```

Open `http://localhost:5176`. `InSeconds.Api.Testing` is the API with a fake Deezer, a fake email sender and test routes; `InSeconds.Api` is the real one. Migrations run at startup. The API also serves `/health`, `/health/ready` and the job dashboard `/jobs` (admin) on port 5175.

## Tests and delivery

```bash
(cd src/back && dotnet test --solution InSeconds.slnx)        # Docker required

cd src/front/InSeconds.Client
npx ng test --watch=false && npm run lint:arch
E2E_DB_CONNECTION="Host=localhost;Port=5432;Database=inseconds_e2e;Username=inseconds;Password=<DB_PASSWORD>" npm run e2e
```

Pull requests target `env/staging`, deployed to the staging site once the **"CI OK"** check passes; `env/staging` is then merged into `main` (merge commit), which deploys production. See [CI](docs/exploitation/ci.md) and [deployment](docs/exploitation/deploiement.md).

## Documentation and contributing

The detailed docs are in French.

- [Contributing](CONTRIBUTING.md) and [security policy](SECURITY.md)
- [Documentation index](docs/README.md), [game rules](docs/regles-du-jeu.md), [architecture decisions](docs/architecture/decisions.md)
- [`CLAUDE.md`](CLAUDE.md), [`src/back/CLAUDE.md`](src/back/CLAUDE.md), [`src/front/CLAUDE.md`](src/front/CLAUDE.md): code rules, structure and commands

## License

[PolyForm Noncommercial 1.0.0](LICENSE): free to use, modify and distribute for any noncommercial purpose. Commercial use requires a separate agreement with the author.

## Contact

Clément, developer: [LinkedIn](https://www.linkedin.com/in/crageau) · <contact@inseconds.cc>
