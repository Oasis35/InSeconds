import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { ADMIN_DOMAINS } from '../../domain/admin-navigation';
import { AdminBottomNavComponent } from './admin-bottom-nav/admin-bottom-nav.component';
import { AdminRailComponent } from './admin-rail/admin-rail.component';
import { AdminSegmentsComponent } from './admin-segments/admin-segments.component';

function render<T>(component: new () => T, inputs: Record<string, unknown>) {
  TestBed.configureTestingModule({ providers: [provideRouter([]), provideTranslateService()] });
  const fixture = TestBed.createComponent(component);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  fixture.detectChanges();
  const links = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('a'));
  return { fixture, element: fixture.nativeElement as HTMLElement, links, hrefs: links.map(a => a.getAttribute('href')), lit: links.filter(a => a.getAttribute('aria-current') === 'page').map(a => a.getAttribute('href')) };
}

describe('barre du bas de l\'admin', () => {
  it('quatre domaines, celui qui est ouvert allumé', () => {
    const { hrefs, lit } = render(AdminBottomNavComponent, { active: 'contenu' });

    expect(hrefs).toEqual(['/admin/dashboard', '/admin/historique', '/admin/catalogue', '/admin/joueurs']);
    expect(lit).toEqual(['/admin/catalogue']);
  });

  it('aucun domaine allumé hors de la navigation', () => {
    expect(render(AdminBottomNavComponent, { active: null }).lit).toEqual([]);
  });
});

describe('contrôle segmenté de l\'admin', () => {
  const contenu = ADMIN_DOMAINS[2];

  it('les pages du domaine, la page ouverte allumée', () => {
    const { hrefs, lit } = render(AdminSegmentsComponent, { domain: contenu, page: 'themes', counts: { candidates: null } });

    expect(hrefs).toEqual(['/admin/a-valider', '/admin/catalogue', '/admin/themes', '/admin/sources', '/admin/remplacements']);
    expect(lit).toEqual(['/admin/themes']);
  });

  it('le nombre de candidats à traiter s\'affiche quand il est connu et non nul', () => {
    const text = (candidates: number | null) => render(AdminSegmentsComponent, { domain: contenu, counts: { candidates } }).links[0].textContent;

    expect(text(12)).toContain('12');
    TestBed.resetTestingModule();
    expect(text(0)).not.toMatch(/\d/);
    TestBed.resetTestingModule();
    expect(text(null)).not.toMatch(/\d/);
  });
});

describe('point d\'attention des Sources dans le contrôle segmenté', () => {
  const contenu = ADMIN_DOMAINS[2];
  const counts = { candidates: null };

  it('Sources est un segment comme les autres, allumé quand il est ouvert', () => {
    const { hrefs, lit } = render(AdminSegmentsComponent, { domain: contenu, page: 'sources', counts });

    expect(hrefs).toContain('/admin/sources');
    expect(lit).toEqual(['/admin/sources']);
  });

  it('le point n\'apparaît que sur la page qui demande un coup d\'œil', () => {
    const { element } = render(AdminSegmentsComponent, { domain: contenu, counts, attention: ['sources'] });

    expect(element.querySelector('[data-testid="segment-sources"] [data-testid="section-alert"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="segment-themes"] [data-testid="section-alert"]')).toBeNull();
  });
});

describe('rail de l\'admin', () => {
  it('le logo puis les pages des quatre domaines, la page ouverte allumée', () => {
    const { hrefs, lit } = render(AdminRailComponent, { activeDomain: 'communaute', page: 'groupes', counts: { candidates: null } });

    expect(hrefs).toEqual(['/', '/admin/dashboard', '/admin/systeme', '/admin/reglages', '/admin/historique', '/admin/playlists', '/admin/live', '/admin/a-valider', '/admin/catalogue', '/admin/themes', '/admin/sources', '/admin/remplacements', '/admin/joueurs', '/admin/audience', '/admin/groupes']);
    expect(lit).toEqual(['/admin/groupes']);
  });

  it('la loupe de recherche est sur la même ligne que le logo et demande la recherche au clic', () => {
    const { element, fixture } = render(AdminRailComponent, { counts: { candidates: null } });
    let requested = 0;
    fixture.componentInstance.searchRequested.subscribe(() => requested++);
    const search = element.querySelector<HTMLButtonElement>('[data-testid="search-open"]')!;

    expect(search.parentElement).toBe(element.querySelector('a[href="/"]')!.parentElement);
    expect(search.getAttribute('aria-label')).toBe('admin.search.open');
    search.click();
    expect(requested).toBe(1);
  });

  it('l\'entrée Système porte la pastille de l\'état : verte, ou rouge avec le nombre d\'alertes ; rien tant que l\'état n\'est pas lu', () => {
    const status = (systemAlerts: number | null) => {
      const { links } = render(AdminRailComponent, { counts: { candidates: null }, systemAlerts });
      const found = links.find(a => a.getAttribute('href') === '/admin/systeme')?.querySelector<HTMLElement>('[data-testid="rail-system-status"]') ?? null;
      return found ? { color: found.style.color, text: found.textContent ?? '' } : null;
    };

    expect(status(null)).toBeNull();
    TestBed.resetTestingModule();
    const calm = status(0);
    TestBed.resetTestingModule();
    const alarmed = status(3);

    expect(calm?.color).toBe('var(--color-success)');
    expect(calm?.text).not.toMatch(/\d/);
    expect(alarmed?.color).toBe('var(--text-error)');
    expect(alarmed?.text).toContain('3');
    expect(calm?.text).toContain('admin.system.statusOk');
    expect(alarmed?.text).toContain('admin.system.statusAlerts');
  });
});
