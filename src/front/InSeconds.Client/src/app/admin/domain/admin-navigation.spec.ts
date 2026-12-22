import { isTranslated } from './testing/translations';
import { ADMIN_DOMAINS, DEFAULT_TAB, LEGACY_TAB_NAMES, adminPageOf, sectionCount, sectionOfPage } from './admin-navigation';
import { ADMIN_ROUTES } from '../feature/admin.routes';

/** Les chemins des pages de l'admin : les enfants de la coque qui chargent une page (les redirections ne comptent pas). */
const pagePaths = (ADMIN_ROUTES[0].children ?? []).filter(route => route.loadComponent !== undefined).map(route => route.path ?? '');
const sections = ADMIN_DOMAINS.flatMap(domain => domain.sections);

describe('navigation de l\'admin', () => {
  it('trois domaines : Pilotage, Contenu, Communauté', () => {
    expect(ADMIN_DOMAINS.map(d => d.id)).toEqual(['pilotage', 'contenu', 'communaute']);
    expect(ADMIN_DOMAINS.map(d => d.sections.map(s => s.path))).toEqual([
      ['dashboard', 'jeu', 'systeme', 'reglages'], ['a-valider', 'catalogue', 'themes', 'sources', 'playlists', 'remplacements'], ['joueurs', 'audience', 'groupes'],
    ]);
  });

  it('chaque page a un chemin unique, et chaque chemin qui l\'allume est une page de l\'admin', () => {
    const paths = sections.map(s => s.path);
    expect(new Set(paths).size).toBe(paths.length);
    for (const section of sections) {
      expect(pagePaths, section.path).toContain(section.path);
    }
  });

  it('chaque page de l\'admin est dans la navigation (les Sources, par l\'outil de Contenu)', () => {
    for (const path of pagePaths) expect(sectionOfPage(path), path).not.toBeNull();
  });

  it('l\'entrée de chaque domaine est l\'une de ses pages ; la page d\'arrivée est la première du premier domaine', () => {
    for (const domain of ADMIN_DOMAINS) expect(domain.sections.map(s => s.path), domain.id).toContain(domain.landing);
    expect(ADMIN_DOMAINS[0].sections[0].path).toBe(DEFAULT_TAB);
  });

  it('les libellés sont traduits en français et en anglais', () => {
    for (const key of [...ADMIN_DOMAINS.map(d => d.label), ...sections.map(s => s.label)]) {
      expect(isTranslated(key), key).toEqual({ fr: true, en: true });
    }
  });

  it('les anciennes adresses ?tab= qui ont gardé leur nom mènent à une page existante', () => {
    const paths = sections.map(s => s.path);
    for (const name of LEGACY_TAB_NAMES) expect(paths, name).toContain(name);
  });

  it('Sources, Playlists et Remplacements sont des pages de Contenu comme les autres', () => {
    expect(ADMIN_DOMAINS[1].sections.map(s => s.path)).toEqual(['a-valider', 'catalogue', 'themes', 'sources', 'playlists', 'remplacements']);
    expect(sectionOfPage('sources')?.domain.id).toBe('contenu');
    expect(sectionOfPage('remplacements')?.domain.id).toBe('contenu');
  });

  it('lit la page d\'une adresse, avec ou sans paramètres', () => {
    expect(adminPageOf('/admin/joueurs?x=1#y')).toBe('joueurs');
    expect(adminPageOf('/admin')).toBe('');
    expect(sectionOfPage('themes')?.section?.path).toBe('themes');
    expect(sectionOfPage('sources')?.domain.id).toBe('contenu');
    expect(sectionOfPage('sources')?.section.path).toBe('sources');
    expect(sectionOfPage('inconnue')).toBeNull();
  });

  it('l\'effectif : rien avant la lecture, les candidats seulement s\'il en reste', () => {
    const candidates = sections.find(s => s.path === 'a-valider')!;
    expect(sectionCount(candidates, { candidates: null })).toBeNull();
    expect(sectionCount(candidates, { candidates: 0 })).toBeNull();
    expect(sectionCount(candidates, { candidates: 4 })).toBe(4);
    expect(sectionCount(sections.find(s => s.path === 'joueurs')!, { candidates: 4 })).toBeNull();
  });
});
