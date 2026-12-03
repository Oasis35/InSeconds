/** D'où vient l'effectif affiché à côté du libellé d'une page (`AdminCounts`). */
export type SectionCount = 'players' | 'candidates';

/** Une page de l'admin : son chemin sous `/admin` et son libellé. */
export interface AdminSection {
  readonly path: string;
  readonly label: string;
  /** L'effectif montré à côté du libellé dès qu'il est connu (pas avant : rien ne se charge avant l'ouverture de la page). */
  readonly counted?: SectionCount;
  /** Pas d'effectif à zéro (« À valider » ne dit rien quand le sas est vide). */
  readonly hideZero?: boolean;
}

/** Les trois domaines de l'admin. */
export type AdminDomainId = 'pilotage' | 'contenu' | 'communaute';

/** Une page d'outil d'un domaine : hors de ses segments, atteinte par un bouton icône à droite de la barre (les Sources du sas, dans Contenu). */
export interface AdminTool {
  readonly path: string;
  readonly label: string;
}

/** Un domaine : une entrée de la barre du bas (téléphone) ou un titre du rail (PC), et ses pages. */
export interface AdminDomain {
  readonly id: AdminDomainId;
  readonly label: string;
  /** La page où mène l'entrée du domaine. */
  readonly landing: string;
  readonly sections: readonly AdminSection[];
  /** L'outil du domaine, s'il en a un : une page qui n'est pas un segment. */
  readonly tool?: AdminTool;
}

/** Les domaines de l'admin et leurs pages, dans leur ordre d'affichage. */
export const ADMIN_DOMAINS: readonly AdminDomain[] = [
  {
    id: 'pilotage', label: 'admin.nav.pilotage', landing: 'dashboard',
    sections: [
      { path: 'dashboard', label: 'admin.nav.day' },
      { path: 'audience', label: 'admin.nav.audience' },
      { path: 'jeu', label: 'admin.nav.game' },
      { path: 'systeme', label: 'admin.nav.system' },
    ],
  },
  {
    id: 'contenu', label: 'admin.nav.contenu', landing: 'catalogue',
    tool: { path: 'sources', label: 'admin.nav.sources' },
    sections: [
      { path: 'a-valider', label: 'admin.nav.candidates', counted: 'candidates', hideZero: true },
      { path: 'catalogue', label: 'admin.nav.pool' },
      { path: 'themes', label: 'admin.nav.themes' },
    ],
  },
  {
    id: 'communaute', label: 'admin.nav.communaute', landing: 'joueurs',
    sections: [
      { path: 'joueurs', label: 'admin.nav.players', counted: 'players' },
      { path: 'groupes', label: 'admin.nav.groups' },
    ],
  },
];

/** La page d'arrivée sur `/admin`. */
export const DEFAULT_TAB = 'dashboard';

/** Les valeurs des anciennes adresses `?tab=` qui ont gardé leur nom (le pool s'appelle `catalogue`). */
export const LEGACY_TAB_NAMES: ReadonlySet<string> = new Set(['dashboard', 'joueurs']);

/** La page d'une adresse de l'admin (`/admin/joueurs?x=1` : `joueurs`) ; chaîne vide pour `/admin` seul. */
export function adminPageOf(url: string): string {
  return url.split(/[?#]/)[0].split('/')[2] ?? '';
}

/**
 * Le domaine qu'un chemin allume, et sa page ; `section` est `null` pour l'outil d'un domaine (les Sources : le bouton est allumé, aucun
 * segment). `null` si le chemin n'allume rien.
 */
export function sectionOfPage(page: string): { domain: AdminDomain; section: AdminSection | null } | null {
  for (const domain of ADMIN_DOMAINS) {
    const section = domain.sections.find(s => s.path === page);
    if (section) return { domain, section };
    if (domain.tool?.path === page) return { domain, section: null };
  }
  return null;
}

/** La page où revient l'outil d'un domaine : celle d'où l'on est venu (`?depuis=`) si c'est un segment du domaine, sinon son premier segment. */
export function toolReturnPage(domain: AdminDomain, from: string | null | undefined): AdminSection {
  return domain.sections.find(s => s.path === from) ?? domain.sections[0];
}

/** Les effectifs connus des pages qui en montrent un ; `null` tant que la page n'a pas chargé ses données. */
export type AdminSectionCounts = Readonly<Record<SectionCount, number | null>>;

/** L'effectif à montrer à côté du libellé d'une page : rien avant qu'il soit connu, rien non plus à zéro candidat à traiter. */
export function sectionCount(section: AdminSection, counts: AdminSectionCounts): number | null {
  if (!section.counted) return null;
  const count = counts[section.counted];
  if (count === null) return null;
  return section.hideZero && count <= 0 ? null : count;
}
