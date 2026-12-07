# Politique de sécurité

## Signaler une vulnérabilité

Merci de **ne pas ouvrir d'issue publique** pour une faille de sécurité.

Utilise le signalement privé de GitHub : onglet **Security** du dépôt, puis **Report a vulnerability**
(<https://github.com/Oasis35/InSeconds/security/advisories/new>). Le message reste visible du seul mainteneur.
À défaut, écris à **contact@inseconds.cc** (sans détail public avant la réponse).

Indique ce que tu as observé, comment le reproduire et l'impact que tu imagines. Tu auras un accusé de réception
sous quelques jours ; le correctif suit selon la gravité, et tu seras prévenu à sa publication.

## Périmètre

- Prod : `https://inseconds.cc` et son API `https://api.inseconds.cc`.
- Staging : `https://dev.inseconds.cc` (protégé par Cloudflare Access, qui peut être levé un temps ; l'hôte répond aussi `X-Robots-Tag: noindex`).
- Le code de ce dépôt.

Hors périmètre : les attaques par déni de service, le test de charge, l'ingénierie sociale, et les services tiers
(Deezer, Cloudflare, GitHub, Brevo), à signaler à leurs éditeurs.

## Versions suivies

Seule la version déployée en prod (branche `main`) reçoit des correctifs.

---

# Security policy

Please **do not open a public issue** for a security vulnerability. Use GitHub's private reporting
(Security tab, **Report a vulnerability**): <https://github.com/Oasis35/InSeconds/security/advisories/new>,
or email **contact@inseconds.cc**.
Include what you saw, how to reproduce it and its likely impact. Scope: `inseconds.cc`, `api.inseconds.cc`,
`dev.inseconds.cc` and this repository; denial of service, load testing, social engineering and third-party
services are out of scope. Only the version deployed from `main` is supported.
