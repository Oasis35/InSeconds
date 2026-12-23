import { SheriffConfig } from '@softarc/sheriff-core';

/**
 * Frontières du front, vérifiées en CI par `npm run lint:arch`.
 *
 * - `core` : transverse (session, erreurs, langue, version, santé) ; peut utiliser `ui`.
 * - `ui` : kit visuel de la DA, n'importe rien d'autre de l'app.
 * - `api` : clients NSwag, importés seulement par la couche `data-access`.
 * - `environment` : `src/environments` (adresse de l'API, nom de l'environnement).
 * - Un domaine (`daily`, `account`…) a quatre couches : `domain`, `data-access`, `feature`, `ui`.
 * - `gameplay` (la manche) ne connaît aucun mode ; `daily` (le seul mode) n'importe aucun autre domaine de jeu ; `social` (les groupes) et `home` (l'accueil) ne connaissent aucun mode.
 * - `domain/` n'importe rien d'Angular : vérifié à part par `scripts/check-pure-domain.mjs`
 *   (Sheriff ne contrôle que les imports internes).
 *
 * Un module a le droit d'en importer un autre si **chacun** de ses tags autorise au moins un tag
 * de la cible.
 */
const DOMAINS = ['gameplay', 'daily', 'social', 'account', 'admin', 'home', 'contribution', 'playlists', 'live'] as const;
const LAYERS = ['domain', 'data-access', 'feature', 'ui'] as const;

const domainModules = Object.fromEntries(
  DOMAINS.flatMap(domain =>
    LAYERS.map(layer => [`src/app/${domain}/${layer}`, [`domain:${domain}`, `layer:${layer}`]]),
  ),
);

/** Ce que chaque domaine peut importer, en plus de lui-même, de `core`, `ui` et `api`. */
const DOMAIN_DEPENDENCIES: Record<(typeof DOMAINS)[number], string[]> = {
  gameplay: [],
  // Daily a besoin d'une identité (le guest se crée avant la première partie) : il lit `SessionLoader` du domaine account.
  // Il monte aussi la page d'accueil du domaine `home` (`HomePage`) et lui fournit la carte du jour (`HOME_CHALLENGE`).
  daily: ['domain:gameplay', 'domain:account', 'domain:home'],
  // Les groupes entre amis : aucun mode, aucun autre domaine (le logo vient de `ui/brand`).
  social: [],
  // Les blind tests sur playlist : la tuile et la création ne lisent que `core` ; le jeu par le lien réutilise la manche (`gameplay`) et lit
  // `SessionLoader` du domaine account (le joueur invité se crée avant la première partie).
  playlists: ['domain:gameplay', 'domain:account'],
  // Le live (un train où tous jouent le même morceau en même temps) réutilise la manche.
  live: ['domain:gameplay'],
  account: [],
  // Les contributeurs proposent des morceaux (`/contribuer`) ; la garde de la route attend l'identité, lue par `SessionLoader` du domaine account.
  contribution: ['domain:account'],
  // L'accueil (`/`) : l'en-tête, l'emplacement de la carte du défi (`HOME_CHALLENGE`, fournie par le domaine du défi) et celui des cartes des modes
  // (`HOME_MODE_ENTRIES`, de `core/shell`). Il ne connaît aucun mode.
  home: [],
  // L'admin réutilise l'histogramme « en combien de temps les autres ont trouvé » de la manche (avec les chiffres au-dessus des barres).
  admin: ['domain:account', 'domain:gameplay'],
};

export const config: SheriffConfig = {
  version: 1,
  enableBarrelLess: true,
  modules: {
    'src/app/core': ['core'],
    'src/app/ui': ['ui'],
    'src/app/api': ['api'],
    'src/environments': ['environment'],
    ...domainModules,
  },
  depRules: {
    // app.ts, app.config.ts, app.routes.ts : composent tout, chargent les pages des domaines.
    root: ['core', 'ui', 'layer:feature', 'environment'],
    core: ['core', 'ui', 'environment'],
    ui: ['ui'],
    api: ['api', 'environment'],
    environment: [],
    ...Object.fromEntries(
      DOMAINS.map(domain => [`domain:${domain}`, [`domain:${domain}`, ...DOMAIN_DEPENDENCIES[domain], 'core', 'ui', 'api', 'environment']]),
    ),
    'layer:domain': ['layer:domain'],
    'layer:data-access': ['layer:domain', 'layer:data-access', 'api', 'core', 'environment'],
    'layer:feature': ['layer:feature', 'layer:data-access', 'layer:ui', 'layer:domain', 'core', 'ui'],
    'layer:ui': ['layer:ui', 'layer:domain', 'ui'],
  },
};
