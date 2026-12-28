/** D'où vient l'effectif affiché à côté du libellé d'une page (`AdminCounts`). */
export type SectionCount = 'candidates';

/** Une page de l'admin : son chemin sous `/admin` et son libellé. */
export interface AdminSection {
  readonly path: string;
  readonly label: string;
  /** L'effectif montré à côté du libellé dès qu'il est connu (pas avant : rien ne se charge avant l'ouverture de la page). */
  readonly counted?: SectionCount;
  /** Pas d'effectif à zéro (« À valider » ne dit rien quand le sas est vide). */
  readonly hideZero?: boolean;
  /** Le mode de jeu dont c'est la page, sous le nom que lui donne l'API. */
  readonly mode?: string;
}

/** Les quatre domaines de l'admin. */
export type AdminDomainId = 'pilotage' | 'jeux' | 'contenu' | 'communaute';

/** Un domaine : une entrée de la barre du bas (téléphone) ou un titre du rail (PC), et ses pages. */
export interface AdminDomain {
  readonly id: AdminDomainId;
  readonly label: string;
  /** La page où mène l'entrée du domaine. */
  readonly landing: string;
  readonly sections: readonly AdminSection[];
}

/** Les domaines de l'admin et leurs pages, dans leur ordre d'affichage. */
export const ADMIN_DOMAINS: readonly AdminDomain[] = [
  {
    id: 'pilotage', label: 'admin.nav.pilotage', landing: 'dashboard',
    sections: [
      { path: 'dashboard', label: 'admin.nav.day' },
      { path: 'systeme', label: 'admin.nav.system' },
      { path: 'reglages', label: 'admin.nav.settings' },
    ],
  },
  {
    // Une page par mode de jeu ; l'historique du Défi du jour garde son adresse.
    id: 'jeux', label: 'admin.nav.jeux', landing: 'historique',
    sections: [
      { path: 'historique', label: 'admin.nav.daily', mode: 'daily' },
      { path: 'playlists', label: 'admin.nav.playlists', mode: 'playlists' },
      { path: 'live', label: 'admin.nav.live', mode: 'live' },
    ],
  },
  {
    id: 'contenu', label: 'admin.nav.contenu', landing: 'catalogue',
    sections: [
      { path: 'a-valider', label: 'admin.nav.candidates', counted: 'candidates', hideZero: true },
      { path: 'catalogue', label: 'admin.nav.pool' },
      { path: 'themes', label: 'admin.nav.themes' },
      { path: 'sources', label: 'admin.nav.sources' },
      { path: 'remplacements', label: 'admin.nav.substitutions' },
    ],
  },
  {
    id: 'communaute', label: 'admin.nav.communaute', landing: 'joueurs',
    sections: [
      { path: 'joueurs', label: 'admin.nav.players' },
      { path: 'audience', label: 'admin.nav.audience' },
      { path: 'groupes', label: 'admin.nav.groups' },
    ],
  },
];

/** Les pages des modes de jeu, dans l'ordre du menu Jeux. */
export const MODE_SECTIONS: readonly (AdminSection & { readonly mode: string })[] =
  ADMIN_DOMAINS.flatMap(d => d.sections).flatMap(s => (s.mode === undefined ? [] : [{ ...s, mode: s.mode }]));

/** La page d'arrivée sur `/admin`. */
export const DEFAULT_TAB = 'dashboard';

/** Les valeurs des anciennes adresses `?tab=` qui ont gardé leur nom (le pool s'appelle `catalogue`). */
export const LEGACY_TAB_NAMES: ReadonlySet<string> = new Set(['dashboard', 'joueurs']);

/** La page d'une adresse de l'admin (`/admin/joueurs?x=1` : `joueurs`) ; chaîne vide pour `/admin` seul. */
export function adminPageOf(url: string): string {
  return url.split(/[?#]/)[0].split('/')[2] ?? '';
}

/** Le domaine qu'un chemin allume, et sa page ; `null` si le chemin n'allume rien. */
export function sectionOfPage(page: string): { domain: AdminDomain; section: AdminSection } | null {
  for (const domain of ADMIN_DOMAINS) {
    const section = domain.sections.find(s => s.path === page);
    if (section) return { domain, section };
  }
  return null;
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
